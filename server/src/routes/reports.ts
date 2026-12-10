import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, requireAuth } from '../auth.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

router.post('/', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    target_type: z.enum(['lost_item', 'found_item', 'user', 'match', 'message']),
    target_id: z.number().int().positive(),
    reason: z.string().trim().min(3).max(200),
    details: z.string().trim().max(1500).optional().default(''),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report payload' });
    return;
  }

  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO reports_disputes (reporter_user_id, target_type, target_id, reason, details, status)
       VALUES (?, ?, ?, ?, ?, 'open')`
    )
    .run(req.user!.id, parsed.data.target_type, parsed.data.target_id, parsed.data.reason, parsed.data.details);

  const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all() as Array<{ id: number }>;
  for (const admin of admins) {
    createNotification({
      userId: admin.id,
      type: 'admin_alert',
      title: `New Safety Report (${parsed.data.target_type})`,
      message: `${parsed.data.reason} — reported by user #${req.user!.id}`,
      relatedEntityType: parsed.data.target_type,
      relatedEntityId: parsed.data.target_id,
    });
  }

  res.status(201).json({ id: Number(ins.lastInsertRowid), message: 'Report submitted for administrator review.' });
});

export default router;
