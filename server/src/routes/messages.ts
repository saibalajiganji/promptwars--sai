import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAuth } from '../auth.js';
import {
  generateSuggestedResponses,
  moderateMessageContent,
  summarizeConversationMessages,
} from '../ai/nlp.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

function getUserDisplayName(userId: number, isVerified: boolean, isSelf: boolean): string {
  if (isSelf) return 'You';
  const db = getDb();
  const u = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId) as { full_name: string } | undefined;
  if (!u) return 'Participant';
  if (isVerified) return u.full_name;
  const first = u.full_name.split(' ')[0];
  return `${first} (Protected Identity)`;
}

router.get('/conversations', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, l.item_name AS lost_item_name, f.item_name AS found_item_name,
              m.overall_score, m.confidence_label,
              COALESCE(v.status, 'Not Started') AS verification_status,
              COALESCE(r.current_stage, 3) AS recovery_stage
       FROM conversations c
       JOIN ai_matches m ON m.id = c.match_id
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       LEFT JOIN verification_sessions v ON v.match_id = c.match_id
       LEFT JOIN recovery_requests r ON r.match_id = c.match_id
       WHERE c.owner_user_id = ? OR c.finder_user_id = ?
       ORDER BY c.updated_at DESC`
    )
    .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>;

  const enriched = rows.map((c) => {
    const isVerified = c.verification_status === 'Verification Passed';
    const isOwner = Number(c.owner_user_id) === req.user!.id;
    const otherId = isOwner ? Number(c.finder_user_id) : Number(c.owner_user_id);
    return {
      ...c,
      owner_consent: Boolean(c.owner_consent),
      finder_consent: Boolean(c.finder_consent),
      my_role: isOwner ? 'owner' : 'finder',
      other_party_label: getUserDisplayName(otherId, isVerified, otherId === req.user!.id),
    };
  });

  res.json({ conversations: enriched });
});

router.post('/conversations/ensure', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({ matchId: z.number().int().positive() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid matchId is required' });
    return;
  }

  const db = getDb();
  const match = db
    .prepare(
      `SELECT m.id, l.user_id AS owner_user_id, f.user_id AS finder_user_id, f.preferred_handover_location
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = ?`
    )
    .get(parsed.data.matchId) as
    | { id: number; owner_user_id: number; finder_user_id: number; preferred_handover_location: string }
    | undefined;

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  if (
    req.user!.role !== 'admin' &&
    match.owner_user_id !== req.user!.id &&
    match.finder_user_id !== req.user!.id
  ) {
    res.status(403).json({ error: 'Not authorized for this match' });
    return;
  }

  const verification = db
    .prepare('SELECT status FROM verification_sessions WHERE match_id = ?')
    .get(match.id) as { status: string } | undefined;

  if (!verification || verification.status !== 'Verification Passed') {
    res.status(403).json({
      error:
        'Ownership verification must be passed before opening direct communication so private details remain protected.',
    });
    return;
  }

  let conv = db.prepare('SELECT * FROM conversations WHERE match_id = ?').get(match.id) as
    | Record<string, unknown>
    | undefined;

  if (!conv) {
    const isOwner = req.user!.id === match.owner_user_id;
    const isFinder = req.user!.id === match.finder_user_id;
    const ins = db
      .prepare(
        `INSERT INTO conversations (match_id, owner_user_id, finder_user_id, owner_consent, finder_consent, ai_summary)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        match.id,
        match.owner_user_id,
        match.finder_user_id,
        isOwner ? 1 : 0,
        isFinder ? 1 : 0,
        'AI Communication Assistant initialized secure channel. Both parties must consent before messaging.'
      );

    const convId = Number(ins.lastInsertRowid);
    db.prepare(
      `INSERT INTO messages (conversation_id, sender_user_id, sender_role, content)
       VALUES (?, NULL, 'ai_agent', ?)`
    ).run(
      convId,
      `Ownership verified! FINDIT AI recommends meeting at a well-lit public location such as "${match.preferred_handover_location}" during daytime. Never share banking details or private passwords.`
    );

    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as Record<string, unknown>;
  }

  res.json({ conversation: conv });
});

router.post('/conversations/:id/consent', requireAuth, (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const db = getDb();
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
    | { id: number; owner_user_id: number; finder_user_id: number }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  if (conv.owner_user_id === req.user!.id) {
    db.prepare(`UPDATE conversations SET owner_consent = 1, updated_at = datetime('now') WHERE id = ?`).run(convId);
  }
  if (conv.finder_user_id === req.user!.id) {
    db.prepare(`UPDATE conversations SET finder_consent = 1, updated_at = datetime('now') WHERE id = ?`).run(convId);
  }

  const updated = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  res.json({ conversation: updated });
});

router.get('/conversations/:id', requireAuth, (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const db = getDb();
  const conv = db
    .prepare(
      `SELECT c.*, l.item_name AS lost_item_name, f.item_name AS found_item_name, f.preferred_handover_location,
              COALESCE(v.status, 'Not Started') AS verification_status,
              COALESCE(r.current_stage, 5) AS recovery_stage
       FROM conversations c
       JOIN ai_matches m ON m.id = c.match_id
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       LEFT JOIN verification_sessions v ON v.match_id = c.match_id
       LEFT JOIN recovery_requests r ON r.match_id = c.match_id
       WHERE c.id = ?`
    )
    .get(convId) as Record<string, unknown> | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  if (
    req.user!.role !== 'admin' &&
    Number(conv.owner_user_id) !== req.user!.id &&
    Number(conv.finder_user_id) !== req.user!.id
  ) {
    res.status(403).json({ error: 'Not authorized to access this conversation' });
    return;
  }

  const messages = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(convId) as Array<Record<string, unknown>>;

  const isOwner = Number(conv.owner_user_id) === req.user!.id;
  const suggestions = generateSuggestedResponses({
    userRoleInMatch: isOwner ? 'owner' : 'finder',
    verificationStatus: String(conv.verification_status),
    stageNumber: Number(conv.recovery_stage),
    preferredHandover: String(conv.preferred_handover_location || ''),
  });

  const safeHandoverTips = [
    `Suggested public venue: ${conv.preferred_handover_location || 'Main transit security helpdesk or police station lobby'}`,
    'Meet during daylight hours in a well-lit area with CCTV or staff present.',
    'Do not share home addresses, banking details, or pay advance fees.',
    'Confirm handover in the Recovery Tracker together at the meeting.',
  ];

  res.json({
    conversation: {
      ...conv,
      owner_consent: Boolean(conv.owner_consent),
      finder_consent: Boolean(conv.finder_consent),
      my_role: isOwner ? 'owner' : 'finder',
      other_party_label: getUserDisplayName(
        isOwner ? Number(conv.finder_user_id) : Number(conv.owner_user_id),
        conv.verification_status === 'Verification Passed',
        Number(conv.owner_user_id) === Number(conv.finder_user_id)
      ),
    },
    messages,
    suggestedResponses: suggestions,
    safeHandoverTips,
  });
});

router.post('/conversations/:id/send', requireAuth, (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const schema = z.object({ content: z.string().trim().min(1).max(2000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty' });
    return;
  }

  const db = getDb();
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
    | {
        id: number;
        match_id: number;
        owner_user_id: number;
        finder_user_id: number;
        owner_consent: number;
        finder_consent: number;
        status: string;
      }
    | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const isOwner = conv.owner_user_id === req.user!.id;
  const isFinder = conv.finder_user_id === req.user!.id;
  if (!isOwner && !isFinder) {
    res.status(403).json({ error: 'Not a participant in this conversation' });
    return;
  }
  if (conv.status === 'blocked') {
    res.status(403).json({ error: 'This conversation has been blocked.' });
    return;
  }
  if ((isOwner && !conv.owner_consent) || (isFinder && !conv.finder_consent)) {
    res.status(403).json({ error: 'Please grant communication consent before sending messages.' });
    return;
  }

  const moderation = moderateMessageContent(parsed.data.content);
  const ins = db
    .prepare(
      `INSERT INTO messages (conversation_id, sender_user_id, sender_role, content, is_flagged_suspicious, suspicious_reason, ai_moderation_status)
       VALUES (?, ?, 'user', ?, ?, ?, ?)`
    )
    .run(
      convId,
      req.user!.id,
      parsed.data.content,
      moderation.isSuspicious ? 1 : 0,
      moderation.reason,
      moderation.status
    );

  const allMsgs = db
    .prepare('SELECT sender_role, content, is_flagged_suspicious FROM messages WHERE conversation_id = ?')
    .all(convId) as Array<{ sender_role: string; content: string; is_flagged_suspicious: number }>;

  const summary = summarizeConversationMessages(allMsgs);
  db.prepare(`UPDATE conversations SET ai_summary = ?, updated_at = datetime('now') WHERE id = ?`).run(
    summary,
    convId
  );

  if (moderation.isSuspicious) {
    const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all() as Array<{ id: number }>;
    for (const admin of admins) {
      createNotification({
        userId: admin.id,
        type: 'admin_alert',
        title: `Suspicious Message Flagged in Conversation #${convId}`,
        message: `AI Moderation flagged a message: ${moderation.reason}`,
        relatedEntityType: 'conversation',
        relatedEntityId: convId,
      });
    }
  }

  const recipientId = isOwner ? conv.finder_user_id : conv.owner_user_id;
  if (recipientId !== req.user!.id) {
    createNotification({
      userId: recipientId,
      type: 'new_message',
      title: 'New Secure Recovery Message',
      message: moderation.isSuspicious
        ? 'You received a message (AI Safety Notice attached).'
        : `New message: "${parsed.data.content.slice(0, 80)}"`,
      relatedEntityType: 'conversation',
      relatedEntityId: convId,
    });
  }

  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(ins.lastInsertRowid));
  res.status(201).json({ message: msg, ai_summary: summary, moderation });
});

router.post('/conversations/:id/block', requireAuth, (req: AuthedRequest, res) => {
  const convId = Number(req.params.id);
  const { reason = 'User requested block' } = req.body as { reason?: string };
  const db = getDb();
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
    | { id: number; owner_user_id: number; finder_user_id: number }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  if (conv.owner_user_id !== req.user!.id && conv.finder_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  db.prepare(`UPDATE conversations SET status = 'blocked', blocked_by_user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
    req.user!.id,
    convId
  );

  const otherId = conv.owner_user_id === req.user!.id ? conv.finder_user_id : conv.owner_user_id;
  db.prepare(
    `INSERT INTO reports_disputes (reporter_user_id, target_type, target_id, reason, details, status)
     VALUES (?, 'user', ?, 'Blocked in messaging', ?, 'open')`
  ).run(req.user!.id, otherId, reason);

  res.json({ message: 'Conversation blocked and safety report submitted.' });
});

export default router;
