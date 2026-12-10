import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { getDb } from './db/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'findit-ai-dev-secret-change-in-prod';

export interface AuthUser {
  id: number;
  email: string;
  role: 'user' | 'admin';
  full_name: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signJwt(user: AuthUser): string {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function verifyJwt(token: string): AuthUser {
  return jwt.verify(token, JWT_SECRET) as AuthUser;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyJwt(token);
    const db = getDb();
    const row = db
      .prepare('SELECT id, email, role, full_name, is_suspended FROM users WHERE id = ?')
      .get(payload.id) as { id: number; email: string; role: 'user' | 'admin'; full_name: string; is_suspended: number } | undefined;

    if (!row) {
      res.status(401).json({ error: 'Account no longer exists' });
      return;
    }
    if (row.is_suspended) {
      res.status(403).json({ error: 'Account is suspended. Please contact support.' });
      return;
    }

    req.user = {
      id: row.id,
      email: row.email,
      role: row.role,
      full_name: row.full_name,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const payload = verifyJwt(authHeader.slice(7));
      const db = getDb();
      const row = db
        .prepare('SELECT id, email, role, full_name, is_suspended FROM users WHERE id = ?')
        .get(payload.id) as { id: number; email: string; role: 'user' | 'admin'; full_name: string; is_suspended: number } | undefined;
      if (row && !row.is_suspended) {
        req.user = {
          id: row.id,
          email: row.email,
          role: row.role,
          full_name: row.full_name,
        };
      }
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}
