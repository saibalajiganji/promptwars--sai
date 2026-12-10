import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, hashPassword, requireAuth, signJwt, verifyPassword } from '../auth.js';
import { imageUpload } from '../middleware/upload.js';

const router = Router();

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  phone: z.string().trim().max(30).optional().default(''),
  preferred_notification_method: z.enum(['in_app', 'email', 'sms', 'whatsapp']).optional().default('in_app'),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

function sanitizeUser(row: Record<string, unknown>) {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone || '',
    avatar_url: row.avatar_url || '',
    role: row.role,
    preferred_notification_method: row.preferred_notification_method || 'in_app',
    email_notifications: Boolean(row.email_notifications),
    sms_notifications: Boolean(row.sms_notifications),
    whatsapp_notifications: Boolean(row.whatsapp_notifications),
    created_at: row.created_at,
  };
}

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const db = getDb();
  const { full_name, email, password, phone, preferred_notification_method } = parsed.data;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare(
      `INSERT INTO users (full_name, email, password_hash, phone, role, preferred_notification_method)
       VALUES (?, ?, ?, ?, 'user', ?)`
    )
    .run(full_name, email, passwordHash, phone, preferred_notification_method);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<
    string,
    unknown
  >;

  const token = signJwt({
    id: Number(user.id),
    email: String(user.email),
    role: user.role as 'user' | 'admin',
    full_name: String(user.full_name),
  });

  res.status(201).json({ token, user: sanitizeUser(user) });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(parsed.data.email) as
    | Record<string, unknown>
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, String(user.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  if (user.is_suspended) {
    res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    return;
  }

  const token = signJwt({
    id: Number(user.id),
    email: String(user.email),
    role: user.role as 'user' | 'admin',
    full_name: String(user.full_name),
  });

  res.json({ token, user: sanitizeUser(user) });
});

router.post('/google', async (req, res) => {
  const { idToken, email: fallbackEmail, name: fallbackName } = req.body as {
    idToken?: string;
    email?: string;
    name?: string;
  };

  let verifiedEmail = '';
  let verifiedName = '';
  let googleId = '';

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (clientId && idToken) {
    try {
      const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!resp.ok) {
        res.status(401).json({ error: 'Invalid Google identity token' });
        return;
      }
      const info = (await resp.json()) as { aud?: string; email?: string; name?: string; sub?: string };
      if (info.aud !== clientId || !info.email) {
        res.status(401).json({ error: 'Google token audience mismatch' });
        return;
      }
      verifiedEmail = info.email.toLowerCase();
      verifiedName = info.name || verifiedEmail.split('@')[0];
      googleId = info.sub || '';
    } catch {
      res.status(502).json({ error: 'Unable to verify Google token' });
      return;
    }
  } else if (!clientId && fallbackEmail) {
    // Clearly labeled local development Google Auth simulation when GOOGLE_CLIENT_ID is not configured
    verifiedEmail = fallbackEmail.trim().toLowerCase();
    verifiedName = (fallbackName || verifiedEmail.split('@')[0]).trim();
    googleId = `dev-google-${verifiedEmail}`;
  } else {
    res.status(400).json({ error: 'Google authentication requires GOOGLE_CLIENT_ID configuration or token.' });
    return;
  }

  const db = getDb();
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(verifiedEmail) as Record<string, unknown> | undefined;

  if (!user) {
    const randomPw = hashPassword(crypto.randomBytes(24).toString('hex'));
    const ins = db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, role, google_id)
         VALUES (?, ?, ?, 'user', ?)`
      )
      .run(verifiedName, verifiedEmail, randomPw, googleId);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
  }

  if (user.is_suspended) {
    res.status(403).json({ error: 'This account has been suspended.' });
    return;
  }

  const token = signJwt({
    id: Number(user.id),
    email: String(user.email),
    role: user.role as 'user' | 'admin',
    full_name: String(user.full_name),
  });

  res.json({ token, user: sanitizeUser(user) });
});

router.post('/forgot-password', (req, res) => {
  const emailSchema = z.object({ email: z.string().trim().email().toLowerCase() });
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address' });
    return;
  }

  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(parsed.data.email) as { id: number } | undefined;

  if (!user) {
    // Always return generic success message to prevent email enumeration
    res.json({ message: 'If an account exists for that email, password reset instructions have been issued.' });
    return;
  }

  const rawToken = crypto.randomBytes(20).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    user.id,
    tokenHash,
    expiresAt
  );

  res.json({
    message: 'Password reset instructions generated. Valid for 30 minutes.',
    ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
  });
});

router.post('/reset-password', (req, res) => {
  const schema = z.object({
    token: z.string().min(10),
    newPassword: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid reset token and new password (min 6 chars) are required' });
    return;
  }

  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
  const resetRow = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM password_resets
       WHERE token_hash = ? ORDER BY created_at DESC LIMIT 1`
    )
    .get(tokenHash) as { id: number; user_id: number; expires_at: string; used_at: string | null } | undefined;

  if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    newHash,
    resetRow.user_id
  );
  db.prepare(`UPDATE password_resets SET used_at = datetime('now') WHERE id = ?`).run(resetRow.id);

  res.json({ message: 'Password updated successfully. You may now sign in.' });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;

  const lostHistory = db
    .prepare(
      `SELECT id, item_name, category, city, area, date_lost, status, is_demo, created_at
       FROM lost_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC`
    )
    .all(req.user!.id);

  const foundHistory = db
    .prepare(
      `SELECT id, item_name, category, city, area, date_found, status, is_demo, created_at
       FROM found_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC`
    )
    .all(req.user!.id);

  const recoveryHistory = db
    .prepare(
      `SELECT r.id, r.match_id, r.current_stage, r.stage_label, r.updated_at, l.item_name
       FROM recovery_requests r
       JOIN ai_matches m ON m.id = r.match_id
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE l.user_id = ? OR f.user_id = ?
       ORDER BY r.updated_at DESC`
    )
    .all(req.user!.id, req.user!.id);

  res.json({
    user: sanitizeUser(user),
    reportHistory: { lost: lostHistory, found: foundHistory },
    recoveryHistory,
  });
});

router.put('/profile', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    full_name: z.string().trim().min(2).max(100),
    phone: z.string().trim().max(30).optional().default(''),
    preferred_notification_method: z.enum(['in_app', 'email', 'sms', 'whatsapp']),
    email_notifications: z.boolean().optional(),
    sms_notifications: z.boolean().optional(),
    whatsapp_notifications: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    return;
  }

  const db = getDb();
  const d = parsed.data;
  db.prepare(
    `UPDATE users
     SET full_name = ?, phone = ?, preferred_notification_method = ?,
         email_notifications = COALESCE(?, email_notifications),
         sms_notifications = COALESCE(?, sms_notifications),
         whatsapp_notifications = COALESCE(?, whatsapp_notifications),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.full_name,
    d.phone,
    d.preferred_notification_method,
    d.email_notifications !== undefined ? (d.email_notifications ? 1 : 0) : null,
    d.sms_notifications !== undefined ? (d.sms_notifications ? 1 : 0) : null,
    d.whatsapp_notifications !== undefined ? (d.whatsapp_notifications ? 1 : 0) : null,
    req.user!.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
  res.json({ user: sanitizeUser(updated) });
});

router.post('/avatar', requireAuth, imageUpload.single('avatar'), (req: AuthedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please upload a valid image file' });
    return;
  }
  const avatarUrl = `/uploads/${req.file.filename}`;
  const db = getDb();
  db.prepare(`UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?`).run(
    avatarUrl,
    req.user!.id
  );
  res.json({ avatar_url: avatarUrl });
});

router.post('/request-deletion', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE users SET deletion_requested_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
    req.user!.id
  );
  res.json({
    message:
      'Account deletion request recorded. Active personal data will be purged while safety & dispute audit records are retained per policy.',
  });
});

export default router;
