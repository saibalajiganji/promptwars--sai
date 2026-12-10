import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAuth } from '../auth.js';
import { RECOVERY_STAGES } from '../constants.js';
import { advanceRecoveryStage, ensureRecoveryRecord } from '../ai/agentWorkflows.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

function getAuthorizedMatch(matchId: number, userId: number, role: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.id, m.lost_item_id, m.found_item_id, m.overall_score, m.status,
              l.user_id AS owner_user_id, l.item_name AS lost_item_name,
              f.user_id AS finder_user_id, f.item_name AS found_item_name, f.preferred_handover_location
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = ?`
    )
    .get(matchId) as
    | {
        id: number;
        lost_item_id: number;
        found_item_id: number;
        overall_score: number;
        status: string;
        owner_user_id: number;
        lost_item_name: string;
        finder_user_id: number;
        found_item_name: string;
        preferred_handover_location: string;
      }
    | undefined;
  if (!row) return { error: 404 as const, row: null };
  if (role !== 'admin' && row.owner_user_id !== userId && row.finder_user_id !== userId) {
    return { error: 403 as const, row: null };
  }
  return { error: null, row };
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const isAdmin = req.user!.role === 'admin';
  const rows = isAdmin
    ? db
        .prepare(
          `SELECT r.*, l.item_name AS lost_item_name, f.item_name AS found_item_name,
                  m.overall_score, l.user_id AS owner_user_id, f.user_id AS finder_user_id,
                  COALESCE(v.status, 'Not Started') AS verification_status
           FROM recovery_requests r
           JOIN ai_matches m ON m.id = r.match_id
           JOIN lost_items l ON l.id = m.lost_item_id
           JOIN found_items f ON f.id = m.found_item_id
           LEFT JOIN verification_sessions v ON v.match_id = r.match_id
           ORDER BY r.updated_at DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT r.*, l.item_name AS lost_item_name, f.item_name AS found_item_name,
                  m.overall_score, l.user_id AS owner_user_id, f.user_id AS finder_user_id,
                  COALESCE(v.status, 'Not Started') AS verification_status
           FROM recovery_requests r
           JOIN ai_matches m ON m.id = r.match_id
           JOIN lost_items l ON l.id = m.lost_item_id
           JOIN found_items f ON f.id = m.found_item_id
           LEFT JOIN verification_sessions v ON v.match_id = r.match_id
           WHERE l.user_id = ? OR f.user_id = ?
           ORDER BY r.updated_at DESC`
        )
        .all(req.user!.id, req.user!.id);

  res.json({ recoveries: rows, stages: RECOVERY_STAGES });
});

router.get('/:matchId', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Recovery record not accessible' });
    return;
  }

  ensureRecoveryRecord(matchId, req.user!.id);
  const db = getDb();
  const recovery = db.prepare('SELECT * FROM recovery_requests WHERE match_id = ?').get(matchId) as Record<
    string,
    unknown
  >;
  const history = db
    .prepare('SELECT * FROM recovery_history WHERE match_id = ? ORDER BY created_at ASC, id ASC')
    .all(matchId);
  const verification = db
    .prepare('SELECT status FROM verification_sessions WHERE match_id = ?')
    .get(matchId) as { status: string } | undefined;

  res.json({
    recovery: {
      ...recovery,
      owner_confirmed_handover: Boolean(recovery.owner_confirmed_handover),
      finder_confirmed_handover: Boolean(recovery.finder_confirmed_handover),
      has_dispute: Boolean(recovery.has_dispute),
      lost_item_name: auth.row.lost_item_name,
      found_item_name: auth.row.found_item_name,
      preferred_handover_location: auth.row.preferred_handover_location,
      verification_status: verification?.status || 'Not Started',
      viewer_role_in_match:
        auth.row.owner_user_id === req.user!.id
          ? 'owner'
          : auth.row.finder_user_id === req.user!.id
          ? 'finder'
          : 'admin',
    },
    history,
    stages: RECOVERY_STAGES,
  });
});

router.post('/:matchId/schedule', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const schema = z.object({
    suggested_handover_location: z.string().trim().min(3, 'Please suggest a public handover location').max(240),
    scheduled_datetime: z.string().trim().min(4, 'Please choose a meeting date and time').max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule details' });
    return;
  }

  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized' });
    return;
  }

  const db = getDb();
  const verification = db
    .prepare('SELECT status FROM verification_sessions WHERE match_id = ?')
    .get(matchId) as { status: string } | undefined;

  if (!verification || verification.status !== 'Verification Passed') {
    res.status(403).json({
      error: 'Ownership must be verified before scheduling an in-person handover.',
    });
    return;
  }

  ensureRecoveryRecord(matchId, req.user!.id);

  db.prepare(
    `UPDATE recovery_requests
     SET suggested_handover_location = ?, scheduled_datetime = ?, updated_at = datetime('now')
     WHERE match_id = ?`
  ).run(parsed.data.suggested_handover_location, parsed.data.scheduled_datetime, matchId);

  advanceRecoveryStage(
    matchId,
    6,
    'Recovery Requested',
    req.user!.id,
    'user',
    `Recovery requested at public venue: ${parsed.data.suggested_handover_location}.`
  );
  advanceRecoveryStage(
    matchId,
    7,
    'Handover Scheduled',
    req.user!.id,
    'user',
    `Handover meeting scheduled for ${parsed.data.scheduled_datetime} at ${parsed.data.suggested_handover_location}.`
  );

  const otherId =
    auth.row.owner_user_id === req.user!.id ? auth.row.finder_user_id : auth.row.owner_user_id;
  if (otherId !== req.user!.id) {
    createNotification({
      userId: otherId,
      type: 'recovery_updated',
      title: `Handover Scheduled for "${auth.row.lost_item_name}"`,
      message: `Meeting proposed at ${parsed.data.suggested_handover_location} on ${parsed.data.scheduled_datetime}.`,
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
  }

  res.json({ message: 'Handover scheduled successfully' });
});

router.post('/:matchId/confirm', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized' });
    return;
  }

  const db = getDb();
  const verification = db
    .prepare('SELECT status FROM verification_sessions WHERE match_id = ?')
    .get(matchId) as { status: string } | undefined;

  if (!verification || verification.status !== 'Verification Passed') {
    res.status(403).json({ error: 'Cannot confirm recovery before ownership verification passes.' });
    return;
  }

  ensureRecoveryRecord(matchId, req.user!.id);
  const isOwner = auth.row.owner_user_id === req.user!.id;
  const isFinder = auth.row.finder_user_id === req.user!.id;

  if (isOwner) {
    db.prepare(`UPDATE recovery_requests SET owner_confirmed_handover = 1, updated_at = datetime('now') WHERE match_id = ?`).run(
      matchId
    );
  }
  if (isFinder) {
    db.prepare(`UPDATE recovery_requests SET finder_confirmed_handover = 1, updated_at = datetime('now') WHERE match_id = ?`).run(
      matchId
    );
  }

  const rec = db.prepare('SELECT * FROM recovery_requests WHERE match_id = ?').get(matchId) as {
    owner_confirmed_handover: number;
    finder_confirmed_handover: number;
  };

  // Both parties must confirm unless it's the exact same user account
  const bothConfirmed =
    (rec.owner_confirmed_handover && rec.finder_confirmed_handover) ||
    (auth.row.owner_user_id === auth.row.finder_user_id && (rec.owner_confirmed_handover || rec.finder_confirmed_handover));

  if (bothConfirmed) {
    advanceRecoveryStage(
      matchId,
      8,
      'Item Recovered',
      req.user!.id,
      'user',
      'Both owner and finder confirmed successful in-person handover.'
    );
    advanceRecoveryStage(
      matchId,
      9,
      'Case Closed',
      null,
      'ai_agent',
      'Recovery completed and case archived by FINDIT AI.'
    );
    db.prepare(`UPDATE ai_matches SET status = 'recovered', updated_at = datetime('now') WHERE id = ?`).run(matchId);
    db.prepare(`UPDATE lost_items SET status = 'recovered', updated_at = datetime('now') WHERE id = ?`).run(
      auth.row.lost_item_id
    );
    db.prepare(`UPDATE found_items SET status = 'recovered', updated_at = datetime('now') WHERE id = ?`).run(
      auth.row.found_item_id
    );

    createNotification({
      userId: auth.row.owner_user_id,
      type: 'item_recovered',
      title: `Item Recovered: "${auth.row.lost_item_name}"`,
      message: 'Both parties confirmed the handover. Case is now closed! Thank you for using FINDIT AI.',
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
    if (auth.row.finder_user_id !== auth.row.owner_user_id) {
      createNotification({
        userId: auth.row.finder_user_id,
        type: 'item_recovered',
        title: `Recovery Confirmed: "${auth.row.found_item_name}"`,
        message: 'Both parties confirmed the handover. Thank you for helping return this item!',
        relatedEntityType: 'ai_match',
        relatedEntityId: matchId,
      });
    }
  } else {
    const otherId = isOwner ? auth.row.finder_user_id : auth.row.owner_user_id;
    createNotification({
      userId: otherId,
      type: 'recovery_updated',
      title: `Handover Confirmation Needed for "${auth.row.lost_item_name}"`,
      message: 'One party confirmed the handover. Please confirm once you have completed the exchange.',
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
  }

  res.json({
    bothConfirmed: Boolean(bothConfirmed),
    message: bothConfirmed
      ? 'Both parties confirmed! Item marked as successfully recovered and case closed.'
      : 'Your handover confirmation is recorded. Waiting for the other party to confirm.',
  });
});

router.post('/:matchId/feedback', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const schema = z.object({ feedback: z.string().trim().min(2).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Feedback text is required' });
    return;
  }

  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized' });
    return;
  }

  const db = getDb();
  const col = auth.row.owner_user_id === req.user!.id ? 'owner_feedback' : 'finder_feedback';
  db.prepare(`UPDATE recovery_requests SET ${col} = ?, updated_at = datetime('now') WHERE match_id = ?`).run(
    parsed.data.feedback,
    matchId
  );

  res.json({ message: 'Thank you for your recovery feedback!' });
});

router.post('/:matchId/dispute', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const schema = z.object({
    reason: z.string().trim().min(3).max(200),
    details: z.string().trim().min(5).max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide dispute reason and details' });
    return;
  }

  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized' });
    return;
  }

  const db = getDb();
  db.prepare(`UPDATE recovery_requests SET has_dispute = 1, updated_at = datetime('now') WHERE match_id = ?`).run(
    matchId
  );
  db.prepare(
    `INSERT INTO reports_disputes (reporter_user_id, target_type, target_id, reason, details, status)
     VALUES (?, 'match', ?, ?, ?, 'open')`
  ).run(req.user!.id, matchId, parsed.data.reason, parsed.data.details);

  const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all() as Array<{ id: number }>;
  for (const admin of admins) {
    createNotification({
      userId: admin.id,
      type: 'admin_alert',
      title: `Dispute Reported on Match #${matchId}`,
      message: `${parsed.data.reason}: ${parsed.data.details.slice(0, 120)}`,
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
  }

  res.status(201).json({ message: 'Dispute submitted to platform administrators for review.' });
});

export default router;
