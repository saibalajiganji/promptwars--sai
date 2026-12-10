import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const defaultDbPath = path.resolve(__dirname, '../../data/findit.db');

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  const configured = process.env.DB_PATH;
  if (!configured) return defaultDbPath;
  if (configured === ':memory:') return configured;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, '../..', configured);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(dbPath = ':memory:'): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
  process.env.DB_PATH = dbPath;
  return getDb();
}

import { DEFAULT_CAMPUS_CONFIG } from '../constants.js';

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      preferred_notification_method TEXT NOT NULL DEFAULT 'in_app' CHECK (preferred_notification_method IN ('in_app', 'email', 'sms', 'whatsapp')),
      email_notifications INTEGER NOT NULL DEFAULT 1,
      sms_notifications INTEGER NOT NULL DEFAULT 0,
      whatsapp_notifications INTEGER NOT NULL DEFAULT 0,
      google_id TEXT,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      deletion_requested_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lost_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      date_lost TEXT NOT NULL,
      time_lost TEXT DEFAULT '',
      lost_timestamp INTEGER NOT NULL,
      last_known_location TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      approx_latitude REAL,
      approx_longitude REAL,
      brand_model TEXT DEFAULT '',
      colour TEXT NOT NULL,
      distinguishing_marks TEXT DEFAULT '',
      identifying_characteristics TEXT DEFAULT '',
      confidential_details TEXT DEFAULT '',
      reward_info TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'reported',
      ai_extracted_features TEXT DEFAULT '{}',
      ai_embedding TEXT DEFAULT '[]',
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_removed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS found_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      date_found TEXT NOT NULL,
      time_found TEXT DEFAULT '',
      found_timestamp INTEGER NOT NULL,
      location_found TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      approx_latitude REAL,
      approx_longitude REAL,
      colour TEXT NOT NULL,
      brand_model TEXT DEFAULT '',
      visible_characteristics TEXT DEFAULT '',
      possession_status TEXT NOT NULL DEFAULT 'With Finder',
      preferred_handover_location TEXT NOT NULL,
      confidential_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'reported',
      ai_extracted_features TEXT DEFAULT '{}',
      ai_embedding TEXT DEFAULT '[]',
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_removed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS item_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_type TEXT NOT NULL CHECK (item_type IN ('lost', 'found')),
      item_id INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      ai_vision_summary TEXT DEFAULT '',
      ai_tags TEXT DEFAULT '[]',
      ai_dominant_colors TEXT DEFAULT '[]',
      ai_embedding TEXT DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lost_item_id INTEGER NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id INTEGER NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      overall_score REAL NOT NULL,
      confidence_label TEXT NOT NULL,
      image_score REAL NOT NULL,
      description_score REAL NOT NULL,
      location_score REAL NOT NULL,
      timestamp_score REAL NOT NULL,
      category_score REAL NOT NULL,
      weights_json TEXT NOT NULL,
      ai_explanation TEXT NOT NULL,
      matching_highlights_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'discovered',
      owner_decision TEXT NOT NULL DEFAULT 'pending',
      finder_decision TEXT NOT NULL DEFAULT 'pending',
      feedback_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(lost_item_id, found_item_id)
    );

    CREATE TABLE IF NOT EXISTS verification_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      claimant_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'Verification Pending',
      attempts_used INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      current_question_index INTEGER NOT NULL DEFAULT 0,
      requires_admin_review INTEGER NOT NULL DEFAULT 0,
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS verification_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      question_order INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      expected_source TEXT NOT NULL,
      expected_reference TEXT NOT NULL,
      is_high_value_check INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS verification_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
      claimant_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      answer_text TEXT NOT NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      ai_evaluation_score REAL NOT NULL DEFAULT 0,
      ai_evaluation_reasoning TEXT NOT NULL,
      outcome TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      related_entity_type TEXT DEFAULT '',
      related_entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      finder_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_consent INTEGER NOT NULL DEFAULT 0,
      finder_consent INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      blocked_by_user_id INTEGER,
      ai_summary TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sender_role TEXT NOT NULL DEFAULT 'user',
      content TEXT NOT NULL,
      is_flagged_suspicious INTEGER NOT NULL DEFAULT 0,
      suspicious_reason TEXT DEFAULT '',
      ai_moderation_status TEXT NOT NULL DEFAULT 'clean',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recovery_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      requester_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_stage INTEGER NOT NULL DEFAULT 1,
      stage_label TEXT NOT NULL DEFAULT 'Item Reported',
      suggested_handover_location TEXT DEFAULT '',
      scheduled_datetime TEXT DEFAULT '',
      owner_confirmed_handover INTEGER NOT NULL DEFAULT 0,
      finder_confirmed_handover INTEGER NOT NULL DEFAULT 0,
      owner_feedback TEXT DEFAULT '',
      finder_feedback TEXT DEFAULT '',
      has_dispute INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recovery_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recovery_id INTEGER NOT NULL REFERENCES recovery_requests(id) ON DELETE CASCADE,
      match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
      stage_number INTEGER NOT NULL,
      stage_label TEXT NOT NULL,
      actor_user_id INTEGER,
      actor_type TEXT NOT NULL DEFAULT 'system',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports_disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      details TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      admin_resolution TEXT DEFAULT '',
      resolved_by_admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_agent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_name TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      summary TEXT NOT NULL,
      details_json TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category);
    CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category);
    CREATE INDEX IF NOT EXISTS idx_item_images_lookup ON item_images(item_type, item_id);
    CREATE INDEX IF NOT EXISTS idx_ai_matches_lost ON ai_matches(lost_item_id);
    CREATE INDEX IF NOT EXISTS idx_ai_matches_found ON ai_matches(found_item_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);
  `);

  const defaultWeights = {
    image: 0.30,
    description: 0.30,
    location: 0.20,
    timestamp: 0.10,
    category: 0.10,
  };

  db.prepare(
    `INSERT OR IGNORE INTO platform_settings (key, value_json) VALUES (?, ?)`
  ).run('matching_weights', JSON.stringify(defaultWeights));

  db.prepare(
    `INSERT OR IGNORE INTO platform_settings (key, value_json) VALUES (?, ?)`
  ).run(
    'verification_policy',
    JSON.stringify({
      maxAttempts: 5,
      passThreshold: 0.65,
      additionalCheckThreshold: 0.45,
      highValueCategories: [
        'Student ID & Access Cards',
        'Laptops & Tablets',
        'Mobile Phones',
        'Electronics & Chargers',
        'Jewellery and Accessories',
      ],
    })
  );

  db.prepare(
    `INSERT OR IGNORE INTO platform_settings (key, value_json) VALUES (?, ?)`
  ).run('campus_config', JSON.stringify(DEFAULT_CAMPUS_CONFIG));
}
