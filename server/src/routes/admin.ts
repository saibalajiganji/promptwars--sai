import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAdmin, requireAuth } from '../auth.js';
import { advanceRecoveryStage, reEvaluateAllMatches } from '../ai/agentWorkflows.js';
import { createNotification } from '../services/notifications.js';
import { getCampusConfig } from './public.js';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', (_req, res) => {
  const db = getDb();

  const totalUsers = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
  const totalLost = (db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE is_removed = 0').get() as { c: number }).c;
  const totalFound = (db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE is_removed = 0').get() as { c: number }).c;
  const totalMatches = (db.prepare('SELECT COUNT(*) AS c FROM ai_matches').get() as { c: number }).c;
  const totalRecoveries = (
    db.prepare('SELECT COUNT(*) AS c FROM recovery_requests WHERE current_stage >= 8').get() as { c: number }
  ).c;
  const pendingVerifications = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM verification_sessions
         WHERE status IN ('Verification Pending', 'Additional Verification Required', 'Admin Review Required')`
      )
      .get() as { c: number }
  ).c;
  const openDisputes = (
    db.prepare(`SELECT COUNT(*) AS c FROM reports_disputes WHERE status IN ('open', 'investigating')`).get() as {
      c: number;
    }
  ).c;
  const flaggedMessages = (
    db.prepare(`SELECT COUNT(*) AS c FROM messages WHERE is_flagged_suspicious = 1`).get() as { c: number }
  ).c;

  const recoveryPercentage = totalMatches > 0 ? Math.round((totalRecoveries / totalMatches) * 100) : 0;

  const categoryBreakdown = db
    .prepare(
      `SELECT category, COUNT(*) AS count FROM lost_items
       WHERE is_removed = 0 GROUP BY category ORDER BY count DESC LIMIT 8`
    )
    .all();

  const areaHotspots = db
    .prepare(
      `SELECT area, city, COUNT(*) AS count FROM (
         SELECT area, city FROM lost_items WHERE is_removed = 0
         UNION ALL
         SELECT area, city FROM found_items WHERE is_removed = 0
       ) GROUP BY area, city ORDER BY count DESC LIMIT 8`
    )
    .all();

  const monthlyTrends = db
    .prepare(
      `SELECT substr(created_at, 1, 7) AS month,
              COUNT(*) AS total_cases,
              SUM(CASE WHEN current_stage >= 8 THEN 1 ELSE 0 END) AS recovered_cases
       FROM recovery_requests
       GROUP BY substr(created_at, 1, 7)
       ORDER BY month ASC LIMIT 12`
    )
    .all();

  res.json({
    kpis: {
      totalUsers,
      totalLost,
      totalFound,
      totalMatches,
      totalRecoveries,
      recoveryPercentage,
      pendingVerifications,
      suspiciousActivities: openDisputes + flaggedMessages,
    },
    categoryBreakdown,
    areaHotspots,
    monthlyTrends,
  });
});

router.get('/items', (req, res) => {
  const { q = '', type = 'all' } = req.query as { q?: string; type?: string };
  const db = getDb();
  const qLower = q.trim().toLowerCase();

  const items: Array<Record<string, unknown>> = [];
  if (type === 'all' || type === 'lost') {
    const rows = db
      .prepare(
        `SELECT l.*, u.full_name AS reporter_name, u.email AS reporter_email
         FROM lost_items l JOIN users u ON u.id = l.user_id
         WHERE l.is_removed = 0 ORDER BY l.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      if (qLower && !`${r.item_name} ${r.category} ${r.area} ${r.reporter_name}`.toLowerCase().includes(qLower)) {
        continue;
      }
      items.push({ ...r, type: 'lost' });
    }
  }
  if (type === 'all' || type === 'found') {
    const rows = db
      .prepare(
        `SELECT f.*, u.full_name AS reporter_name, u.email AS reporter_email
         FROM found_items f JOIN users u ON u.id = f.user_id
         WHERE f.is_removed = 0 ORDER BY f.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      if (qLower && !`${r.item_name} ${r.category} ${r.area} ${r.reporter_name}`.toLowerCase().includes(qLower)) {
        continue;
      }
      items.push({ ...r, type: 'found' });
    }
  }

  res.json({ items });
});

router.delete('/items/:type/:id', (req, res) => {
  const { type, id } = req.params;
  const table = type === 'lost' ? 'lost_items' : type === 'found' ? 'found_items' : null;
  if (!table) {
    res.status(400).json({ error: 'Invalid item type' });
    return;
  }
  const db = getDb();
  db.prepare(`UPDATE ${table} SET is_removed = 1, status = 'removed_by_admin', updated_at = datetime('now') WHERE id = ?`).run(
    Number(id)
  );
  res.json({ message: 'Listing removed by administrator' });
});

router.get('/users', (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT id, full_name, email, phone, role, preferred_notification_method, is_suspended, deletion_requested_at, created_at
       FROM users ORDER BY created_at DESC`
    )
    .all();
  res.json({ users });
});

router.post('/users/:id/toggle-suspend', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user!.id) {
    res.status(400).json({ error: 'You cannot suspend your own administrator account' });
    return;
  }
  const db = getDb();
  const user = db.prepare('SELECT id, is_suspended FROM users WHERE id = ?').get(targetId) as
    | { id: number; is_suspended: number }
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const next = user.is_suspended ? 0 : 1;
  db.prepare(`UPDATE users SET is_suspended = ?, updated_at = datetime('now') WHERE id = ?`).run(next, targetId);
  res.json({ is_suspended: Boolean(next) });
});

router.get('/verifications', (_req, res) => {
  const db = getDb();
  const sessions = db
    .prepare(
      `SELECT v.*, m.overall_score, l.item_name AS lost_item_name, l.category,
              u.full_name AS claimant_name, u.email AS claimant_email
       FROM verification_sessions v
       JOIN ai_matches m ON m.id = v.match_id
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN users u ON u.id = v.claimant_user_id
       ORDER BY v.requires_admin_review DESC, v.updated_at DESC`
    )
    .all();
  res.json({ verifications: sessions });
});

router.post('/verifications/:matchId/resolve', (req: AuthedRequest, res) => {
  const matchId = Number(req.params.matchId);
  const schema = z.object({
    decision: z.enum(['approve', 'reject']),
    admin_notes: z.string().trim().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid admin verification decision' });
    return;
  }

  const db = getDb();
  const nextStatus = parsed.data.decision === 'approve' ? 'Verification Passed' : 'Verification Failed';
  db.prepare(
    `UPDATE verification_sessions
     SET status = ?, requires_admin_review = 0, admin_notes = ?, updated_at = datetime('now')
     WHERE match_id = ?`
  ).run(nextStatus, parsed.data.admin_notes, matchId);

  const match = db
    .prepare(
      `SELECT m.id, l.user_id AS owner_user_id, l.item_name, f.user_id AS finder_user_id
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = ?`
    )
    .get(matchId) as
    | { id: number; owner_user_id: number; item_name: string; finder_user_id: number }
    | undefined;

  if (match) {
    db.prepare(`UPDATE ai_matches SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      parsed.data.decision === 'approve' ? 'verified' : 'rejected',
      matchId
    );
    if (parsed.data.decision === 'approve') {
      advanceRecoveryStage(
        matchId,
        5,
        'Ownership Verified',
        req.user!.id,
        'admin',
        `Administrator approved ownership verification. ${parsed.data.admin_notes}`.trim()
      );
    }
    createNotification({
      userId: match.owner_user_id,
      type: 'verification_completed',
      title: `Admin Verification Decision: ${nextStatus}`,
      message:
        parsed.data.decision === 'approve'
          ? `Administrator approved your verification for "${match.item_name}". You may now schedule handover.`
          : `Administrator could not verify ownership for "${match.item_name}".`,
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
  }

  res.json({ status: nextStatus });
});

router.get('/disputes', (_req, res) => {
  const db = getDb();
  const disputes = db
    .prepare(
      `SELECT d.*, u.full_name AS reporter_name, u.email AS reporter_email
       FROM reports_disputes d
       JOIN users u ON u.id = d.reporter_user_id
       ORDER BY d.created_at DESC`
    )
    .all();

  const flaggedMessages = db
    .prepare(
      `SELECT m.*, u.full_name AS sender_name, c.match_id
       FROM messages m
       LEFT JOIN users u ON u.id = m.sender_user_id
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.is_flagged_suspicious = 1
       ORDER BY m.created_at DESC`
    )
    .all();

  res.json({ disputes, flaggedMessages });
});

router.post('/disputes/:id/resolve', (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum(['investigating', 'resolved', 'dismissed']),
    admin_resolution: z.string().trim().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dispute resolution payload' });
    return;
  }

  const db = getDb();
  db.prepare(
    `UPDATE reports_disputes
     SET status = ?, admin_resolution = ?, resolved_by_admin_id = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.status, parsed.data.admin_resolution, req.user!.id, Number(req.params.id));

  res.json({ message: 'Dispute updated' });
});

router.get('/ai-activity', (_req, res) => {
  const db = getDb();
  const logs = db.prepare('SELECT * FROM ai_agent_logs ORDER BY created_at DESC LIMIT 40').all();
  const weightsRow = db
    .prepare(`SELECT value_json FROM platform_settings WHERE key = 'matching_weights'`)
    .get() as { value_json: string } | undefined;

  res.json({
    logs,
    weights: weightsRow ? JSON.parse(weightsRow.value_json) : { image: 0.3, description: 0.3, location: 0.2, timestamp: 0.1, category: 0.1 },
  });
});

router.put('/settings/weights', (req, res) => {
  const schema = z.object({
    image: z.number().min(0).max(1),
    description: z.number().min(0).max(1),
    location: z.number().min(0).max(1),
    timestamp: z.number().min(0).max(1),
    category: z.number().min(0).max(1),
    reEvaluate: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Weights must be numbers between 0 and 1' });
    return;
  }

  const { image, description, location, timestamp, category, reEvaluate } = parsed.data;
  const total = image + description + location + timestamp + category;
  if (total <= 0) {
    res.status(400).json({ error: 'Total weight must be greater than 0' });
    return;
  }

  const normalized = {
    image: Number((image / total).toFixed(2)),
    description: Number((description / total).toFixed(2)),
    location: Number((location / total).toFixed(2)),
    timestamp: Number((timestamp / total).toFixed(2)),
    category: Number((category / total).toFixed(2)),
  };

  const db = getDb();
  db.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_at)
     VALUES ('matching_weights', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
  ).run(JSON.stringify(normalized));

  const reEvalResult = reEvaluate ? reEvaluateAllMatches() : null;
  res.json({ weights: normalized, reEvaluation: reEvalResult });
});

router.get('/settings/campus', (_req, res) => {
  res.json({ campus: getCampusConfig() });
});

router.put('/settings/campus', (req, res) => {
  const schema = z.object({
    campusName: z.string().trim().min(2).max(120),
    shortName: z.string().trim().min(2).max(40),
    centerLat: z.number().min(-90).max(90),
    centerLng: z.number().min(-180).max(180),
    geofenceRadiusKm: z.number().min(0.5).max(15),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campus configuration' });
    return;
  }

  const current = getCampusConfig();
  const updated = { ...current, ...parsed.data };
  const db = getDb();
  db.prepare(
    `INSERT INTO platform_settings (key, value_json, updated_at)
     VALUES ('campus_config', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
  ).run(JSON.stringify(updated));

  res.json({ campus: updated });
});

export default router;
