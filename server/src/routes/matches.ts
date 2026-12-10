import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAuth } from '../auth.js';
import {
  advanceRecoveryStage,
  ensureRecoveryRecord,
  initiateOwnershipVerification,
  submitVerificationAnswer,
} from '../ai/agentWorkflows.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

function getImages(itemType: 'lost' | 'found', itemId: number) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, file_path, original_name, ai_vision_summary, ai_tags, ai_dominant_colors
       FROM item_images WHERE item_type = ? AND item_id = ?`
    )
    .all(itemType, itemId);
}

function hydrateMatch(row: Record<string, unknown>, viewerUserId: number, viewerRole: string) {
  const db = getDb();
  const lost = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(Number(row.lost_item_id)) as Record<string, unknown>;
  const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(Number(row.found_item_id)) as Record<string, unknown>;
  const verification = db
    .prepare('SELECT * FROM verification_sessions WHERE match_id = ?')
    .get(Number(row.id)) as Record<string, unknown> | undefined;
  const recovery = db
    .prepare('SELECT * FROM recovery_requests WHERE match_id = ?')
    .get(Number(row.id)) as Record<string, unknown> | undefined;
  const conversation = db
    .prepare('SELECT id, owner_consent, finder_consent, status FROM conversations WHERE match_id = ?')
    .get(Number(row.id)) as Record<string, unknown> | undefined;

  const isOwner = Number(lost.user_id) === viewerUserId;
  const isFinder = Number(found.user_id) === viewerUserId;
  const isAdmin = viewerRole === 'admin';
  const isVerified = verification?.status === 'Verification Passed';

  const safeParse = <T,>(raw: unknown, fallback: T): T => {
    if (typeof raw !== 'string') return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };

  return {
    id: row.id,
    lost_item_id: row.lost_item_id,
    found_item_id: row.found_item_id,
    overall_score: row.overall_score,
    confidence_label: row.confidence_label,
    image_score: row.image_score,
    description_score: row.description_score,
    location_score: row.location_score,
    timestamp_score: row.timestamp_score,
    category_score: row.category_score,
    weights: safeParse(row.weights_json, {}),
    ai_explanation: row.ai_explanation,
    matching_highlights: safeParse<string[]>(row.matching_highlights_json, []),
    status: row.status,
    owner_decision: row.owner_decision,
    finder_decision: row.finder_decision,
    feedback_note: row.feedback_note,
    created_at: row.created_at,
    updated_at: row.updated_at,
    viewer_role_in_match: isOwner ? 'owner' : isFinder ? 'finder' : isAdmin ? 'admin' : 'viewer',
    verification_status: verification?.status || 'Not Started',
    recovery_stage: recovery?.current_stage || null,
    recovery_stage_label: recovery?.stage_label || null,
    conversation_id: conversation?.id || null,
    lost_item: {
      id: lost.id,
      item_name: lost.item_name,
      category: lost.category,
      description: lost.description,
      date_lost: lost.date_lost,
      time_lost: lost.time_lost,
      area: lost.area,
      city: lost.city,
      approx_latitude: lost.approx_latitude,
      approx_longitude: lost.approx_longitude,
      brand_model: lost.brand_model,
      colour: lost.colour,
      identifying_characteristics: lost.identifying_characteristics,
      reward_info: lost.reward_info,
      status: lost.status,
      is_demo: Boolean(lost.is_demo),
      // Only show private location/marks to owner or admin
      ...(isOwner || isAdmin
        ? {
            last_known_location: lost.last_known_location,
            distinguishing_marks: lost.distinguishing_marks,
          }
        : {}),
      images: getImages('lost', Number(lost.id)),
    },
    found_item: {
      id: found.id,
      item_name: found.item_name,
      category: found.category,
      description: found.description,
      date_found: found.date_found,
      time_found: found.time_found,
      area: found.area,
      city: found.city,
      approx_latitude: found.approx_latitude,
      approx_longitude: found.approx_longitude,
      brand_model: found.brand_model,
      colour: found.colour,
      visible_characteristics: found.visible_characteristics,
      possession_status: found.possession_status,
      // Show preferred handover only when verified or to finder/admin
      preferred_handover_location: isFinder || isAdmin || isVerified ? found.preferred_handover_location : 'Disclosed after verification',
      status: found.status,
      is_demo: Boolean(found.is_demo),
      ...(isFinder || isAdmin ? { location_found: found.location_found } : {}),
      images: getImages('found', Number(found.id)),
    },
  };
}

function getAuthorizedMatch(matchId: number, userId: number, userRole: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, l.user_id AS owner_user_id, f.user_id AS finder_user_id
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = ?`
    )
    .get(matchId) as (Record<string, unknown> & { owner_user_id: number; finder_user_id: number }) | undefined;

  if (!row) return { error: 404 as const, row: null };
  if (userRole !== 'admin' && row.owner_user_id !== userId && row.finder_user_id !== userId) {
    return { error: 403 as const, row: null };
  }
  return { error: null, row };
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const isAdmin = req.user!.role === 'admin';

  const rows = isAdmin
    ? (db
        .prepare(
          `SELECT m.* FROM ai_matches m
           JOIN lost_items l ON l.id = m.lost_item_id
           JOIN found_items f ON f.id = m.found_item_id
           WHERE l.is_removed = 0 AND f.is_removed = 0
           ORDER BY m.overall_score DESC, m.updated_at DESC`
        )
        .all() as Array<Record<string, unknown>>)
    : (db
        .prepare(
          `SELECT m.* FROM ai_matches m
           JOIN lost_items l ON l.id = m.lost_item_id
           JOIN found_items f ON f.id = m.found_item_id
           WHERE l.is_removed = 0 AND f.is_removed = 0
             AND (l.user_id = ? OR f.user_id = ?)
           ORDER BY m.overall_score DESC, m.updated_at DESC`
        )
        .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>);

  const matches = rows.map((r) => hydrateMatch(r, req.user!.id, req.user!.role));
  res.json({ matches });
});

router.get('/:id', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.id);
  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error === 404) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (auth.error === 403 || !auth.row) {
    res.status(403).json({ error: 'Not authorized to view this match' });
    return;
  }

  res.json({ match: hydrateMatch(auth.row, req.user!.id, req.user!.role) });
});

router.post('/:id/decision', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.id);
  const schema = z.object({
    decision: z.enum(['accepted', 'rejected']),
    feedback_note: z.string().trim().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be accepted or rejected' });
    return;
  }

  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Unable to update match decision' });
    return;
  }

  const db = getDb();
  const isOwner = auth.row.owner_user_id === req.user!.id;
  const isFinder = auth.row.finder_user_id === req.user!.id;

  const col = isOwner ? 'owner_decision' : isFinder ? 'finder_decision' : null;
  if (!col && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Not a participant in this match' });
    return;
  }

  if (col) {
    db.prepare(`UPDATE ai_matches SET ${col} = ?, feedback_note = ?, updated_at = datetime('now') WHERE id = ?`).run(
      parsed.data.decision,
      parsed.data.feedback_note,
      matchId
    );
  }

  const updated = db.prepare('SELECT * FROM ai_matches WHERE id = ?').get(matchId) as Record<string, unknown>;
  let nextStatus = String(updated.status);

  if (parsed.data.decision === 'rejected') {
    nextStatus = 'rejected';
    db.prepare(`UPDATE ai_matches SET status = 'rejected', updated_at = datetime('now') WHERE id = ?`).run(matchId);
  } else {
    if (updated.owner_decision === 'accepted' && updated.finder_decision === 'accepted') {
      nextStatus = 'accepted';
    } else if (isOwner) {
      nextStatus = 'accepted_by_owner';
    } else if (isFinder) {
      nextStatus = 'accepted_by_finder';
    }
    db.prepare(`UPDATE ai_matches SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, matchId);
    ensureRecoveryRecord(matchId, req.user!.id);
    if (isOwner) {
      advanceRecoveryStage(
        matchId,
        3,
        'Potential Match Found',
        req.user!.id,
        'user',
        'Lost item owner accepted match candidate and can proceed to ownership verification.'
      );
    }

    const otherUserId = isOwner ? auth.row.finder_user_id : auth.row.owner_user_id;
    if (otherUserId !== req.user!.id) {
      createNotification({
        userId: otherUserId,
        type: 'recovery_accepted',
        title: `Match #${matchId} Accepted`,
        message: 'The other party accepted the AI match candidate. Proceed with verification and safe recovery coordination.',
        relatedEntityType: 'ai_match',
        relatedEntityId: matchId,
      });
    }
  }

  res.json({ match: hydrateMatch(updated, req.user!.id, req.user!.role) });
});

router.post('/:id/verification/start', requireAuth, (req: AuthedRequest, res) => {
  const matchId = Number(req.params.id);
  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized for this match' });
    return;
  }

  // Only owner/claimant (or admin) initiates verification
  if (req.user!.role !== 'admin' && auth.row.owner_user_id !== req.user!.id) {
    // Allow finder to view existing session state safely without seeing answers
    const db = getDb();
    const session = db.prepare('SELECT * FROM verification_sessions WHERE match_id = ?').get(matchId);
    const questions = db
      .prepare('SELECT id, match_id, question_order, question_text, is_high_value_check FROM verification_questions WHERE match_id = ?')
      .all(matchId);
    res.json({ session: session || null, questions, responses: [], readOnlyFinderView: true });
    return;
  }

  const state = initiateOwnershipVerification(matchId, req.user!.id);
  res.json(state);
});

router.post('/:id/verification/answer', requireAuth, async (req: AuthedRequest, res) => {
  const matchId = Number(req.params.id);
  const schema = z.object({ answer: z.string().trim().min(2, 'Please provide an answer').max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Answer is required' });
    return;
  }

  const auth = getAuthorizedMatch(matchId, req.user!.id, req.user!.role);
  if (auth.error || !auth.row) {
    res.status(auth.error || 404).json({ error: 'Not authorized for this match' });
    return;
  }

  if (req.user!.role !== 'admin' && auth.row.owner_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only the lost-item claimant can submit ownership verification answers.' });
    return;
  }

  try {
    const result = await submitVerificationAnswer(matchId, req.user!.id, parsed.data.answer);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Verification error' });
  }
});

export default router;
