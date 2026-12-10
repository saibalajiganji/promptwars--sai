import { Router } from 'express';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAuth } from '../auth.js';
import { DEFAULT_CAMPUS_CONFIG } from '../constants.js';

const router = Router();

export function getCampusConfig() {
  const db = getDb();
  const row = db
    .prepare(`SELECT value_json FROM platform_settings WHERE key = 'campus_config'`)
    .get() as { value_json: string } | undefined;
  if (row) {
    try {
      return { ...DEFAULT_CAMPUS_CONFIG, ...JSON.parse(row.value_json) };
    } catch {
      return DEFAULT_CAMPUS_CONFIG;
    }
  }
  return DEFAULT_CAMPUS_CONFIG;
}

router.get('/public/campus', (_req, res) => {
  res.json({ campus: getCampusConfig() });
});

function getThumb(itemType: 'lost' | 'found', itemId: number): string | null {
  const db = getDb();
  const row = db
    .prepare('SELECT file_path FROM item_images WHERE item_type = ? AND item_id = ? LIMIT 1')
    .get(itemType, itemId) as { file_path: string } | undefined;
  return row?.file_path || null;
}

router.get('/public/stats', (_req, res) => {
  const db = getDb();

  const totalLost = (
    db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE is_removed = 0').get() as { c: number }
  ).c;
  const totalFound = (
    db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE is_removed = 0').get() as { c: number }
  ).c;
  const totalMatches = (db.prepare('SELECT COUNT(*) AS c FROM ai_matches').get() as { c: number }).c;
  const totalRecoveries = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM recovery_requests WHERE current_stage >= 8`)
      .get() as { c: number }
  ).c;
  const totalUsers = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;

  const recentLost = (
    db
      .prepare(
        `SELECT id, item_name, category, area, city, date_lost AS date, colour, status, is_demo, created_at
         FROM lost_items WHERE is_removed = 0 ORDER BY created_at DESC LIMIT 4`
      )
      .all() as Array<Record<string, unknown>>
  ).map((r): Record<string, unknown> => ({ ...r, type: 'lost', is_demo: Boolean(r.is_demo), thumbnail: getThumb('lost', Number(r.id)) }));

  const recentFound = (
    db
      .prepare(
        `SELECT id, item_name, category, area, city, date_found AS date, colour, status, is_demo, created_at
         FROM found_items WHERE is_removed = 0 ORDER BY created_at DESC LIMIT 4`
      )
      .all() as Array<Record<string, unknown>>
  ).map((r): Record<string, unknown> => ({ ...r, type: 'found', is_demo: Boolean(r.is_demo), thumbnail: getThumb('found', Number(r.id)) }));

  const recentReports: Array<Record<string, unknown>> = [...recentLost, ...recentFound]
    .sort((a, b) => String(b['created_at']).localeCompare(String(a['created_at'])))
    .slice(0, 6);

  const successStories = (
    db
      .prepare(
        `SELECT r.id, r.match_id, r.suggested_handover_location, r.owner_feedback, r.finder_feedback, r.updated_at,
                l.item_name, l.category, l.city, l.area, l.is_demo, m.overall_score
         FROM recovery_requests r
         JOIN ai_matches m ON m.id = r.match_id
         JOIN lost_items l ON l.id = m.lost_item_id
         WHERE r.current_stage >= 8
         ORDER BY r.updated_at DESC LIMIT 4`
      )
      .all() as Array<Record<string, unknown>>
  ).map((s) => ({ ...s, is_demo: Boolean(s.is_demo) }));

  res.json({
    campus: getCampusConfig(),
    stats: {
      totalLost,
      totalFound,
      totalMatches,
      totalRecoveries,
      totalUsers,
      recoveryRate: totalMatches > 0 ? Math.round((totalRecoveries / totalMatches) * 100) : 0,
    },
    recentReports,
    successStories,
  });
});

router.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const uid = req.user!.id;

  const lostReported = (
    db.prepare('SELECT COUNT(*) AS c FROM lost_items WHERE user_id = ? AND is_removed = 0').get(uid) as { c: number }
  ).c;
  const foundReported = (
    db.prepare('SELECT COUNT(*) AS c FROM found_items WHERE user_id = ? AND is_removed = 0').get(uid) as { c: number }
  ).c;

  const matchesDiscovered = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM ai_matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE l.is_removed = 0 AND f.is_removed = 0 AND (l.user_id = ? OR f.user_id = ?)`
      )
      .get(uid, uid) as { c: number }
  ).c;

  const successfulRecoveries = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM recovery_requests r
         JOIN ai_matches m ON m.id = r.match_id
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE r.current_stage >= 8 AND (l.user_id = ? OR f.user_id = ?)`
      )
      .get(uid, uid) as { c: number }
  ).c;

  const pendingVerifications = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM verification_sessions v
         JOIN ai_matches m ON m.id = v.match_id
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE v.status IN ('Verification Pending', 'Additional Verification Required', 'Admin Review Required')
           AND (l.user_id = ? OR f.user_id = ?)`
      )
      .get(uid, uid) as { c: number }
  ).c;

  const matchRecommendations = (
    db
      .prepare(
        `SELECT m.id, m.overall_score, m.confidence_label, m.status, m.ai_explanation,
                l.id AS lost_id, l.item_name AS lost_name, l.category, l.area AS lost_area,
                f.id AS found_id, f.item_name AS found_name, f.area AS found_area, f.city AS found_city
         FROM ai_matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE l.is_removed = 0 AND f.is_removed = 0 AND (l.user_id = ? OR f.user_id = ?)
         ORDER BY m.overall_score DESC LIMIT 5`
      )
      .all(uid, uid) as Array<Record<string, unknown>>
  ).map((m) => ({
    ...m,
    lost_thumbnail: getThumb('lost', Number(m.lost_id)),
    found_thumbnail: getThumb('found', Number(m.found_id)),
  }));

  const recentNotifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6')
    .all(uid);

  const myLost = (
    db
      .prepare(
        `SELECT id, item_name, category, area, city, date_lost AS date, status, is_demo, created_at
         FROM lost_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 5`
      )
      .all(uid) as Array<Record<string, unknown>>
  ).map((r): Record<string, unknown> => ({ ...r, type: 'lost', is_demo: Boolean(r.is_demo), thumbnail: getThumb('lost', Number(r.id)) }));

  const myFound = (
    db
      .prepare(
        `SELECT id, item_name, category, area, city, date_found AS date, status, is_demo, created_at
         FROM found_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 5`
      )
      .all(uid) as Array<Record<string, unknown>>
  ).map((r): Record<string, unknown> => ({ ...r, type: 'found', is_demo: Boolean(r.is_demo), thumbnail: getThumb('found', Number(r.id)) }));

  const recentReports: Array<Record<string, unknown>> = [...myLost, ...myFound]
    .sort((a, b) => String(b['created_at']).localeCompare(String(a['created_at'])))
    .slice(0, 6);

  const recentActivities = db
    .prepare(
      `SELECT h.id, h.match_id, h.stage_number, h.stage_label, h.notes, h.created_at, l.item_name
       FROM recovery_history h
       JOIN ai_matches m ON m.id = h.match_id
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE l.user_id = ? OR f.user_id = ?
       ORDER BY h.created_at DESC LIMIT 8`
    )
    .all(uid, uid);

  res.json({
    campus: getCampusConfig(),
    stats: {
      lostReported,
      foundReported,
      matchesDiscovered,
      successfulRecoveries,
      pendingVerifications,
    },
    matchRecommendations,
    recentNotifications,
    recentReports,
    recentActivities,
  });
});

export default router;
