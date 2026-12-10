-- FINDIT AI PostgreSQL Relational Schema
-- Mirrors the SQLite runtime schema for production PostgreSQL deployments

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  phone TEXT DEFAULT '',
  avatar_url TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  preferred_notification_method TEXT NOT NULL DEFAULT 'in_app' CHECK (preferred_notification_method IN ('in_app', 'email', 'sms', 'whatsapp')),
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  sms_notifications BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_notifications BOOLEAN NOT NULL DEFAULT FALSE,
  google_id TEXT,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  deletion_requested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lost_items (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  date_lost TEXT NOT NULL,
  time_lost TEXT DEFAULT '',
  lost_timestamp BIGINT NOT NULL,
  last_known_location TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  approx_latitude DOUBLE PRECISION,
  approx_longitude DOUBLE PRECISION,
  brand_model TEXT DEFAULT '',
  colour TEXT NOT NULL,
  distinguishing_marks TEXT DEFAULT '',
  identifying_characteristics TEXT DEFAULT '',
  confidential_details TEXT DEFAULT '',
  reward_info TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reported',
  ai_extracted_features TEXT DEFAULT '{}',
  ai_embedding TEXT DEFAULT '[]',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_removed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS found_items (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  date_found TEXT NOT NULL,
  time_found TEXT DEFAULT '',
  found_timestamp BIGINT NOT NULL,
  location_found TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  approx_latitude DOUBLE PRECISION,
  approx_longitude DOUBLE PRECISION,
  colour TEXT NOT NULL,
  brand_model TEXT DEFAULT '',
  visible_characteristics TEXT DEFAULT '',
  possession_status TEXT NOT NULL DEFAULT 'With Finder',
  preferred_handover_location TEXT NOT NULL,
  confidential_notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reported',
  ai_extracted_features TEXT DEFAULT '{}',
  ai_embedding TEXT DEFAULT '[]',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_removed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS item_images (
  id SERIAL PRIMARY KEY,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_matches (
  id SERIAL PRIMARY KEY,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(lost_item_id, found_item_id)
);

CREATE TABLE IF NOT EXISTS verification_sessions (
  id SERIAL PRIMARY KEY,
  match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  claimant_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Verification Pending',
  attempts_used INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  current_question_index INTEGER NOT NULL DEFAULT 0,
  requires_admin_review BOOLEAN NOT NULL DEFAULT FALSE,
  admin_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_questions (
  id SERIAL PRIMARY KEY,
  match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  question_order INTEGER NOT NULL,
  question_text TEXT NOT NULL,
  expected_source TEXT NOT NULL,
  expected_reference TEXT NOT NULL,
  is_high_value_check BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_responses (
  id SERIAL PRIMARY KEY,
  match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
  claimant_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer_text TEXT NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  ai_evaluation_score REAL NOT NULL DEFAULT 0,
  ai_evaluation_reasoning TEXT NOT NULL,
  outcome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  delivery_status TEXT NOT NULL DEFAULT 'delivered',
  related_entity_type TEXT DEFAULT '',
  related_entity_id INTEGER,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversations (
  id SERIAL PRIMARY KEY,
  match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  finder_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_consent BOOLEAN NOT NULL DEFAULT FALSE,
  finder_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  blocked_by_user_id INTEGER,
  ai_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL DEFAULT 'user',
  content TEXT NOT NULL,
  is_flagged_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
  suspicious_reason TEXT DEFAULT '',
  ai_moderation_status TEXT NOT NULL DEFAULT 'clean',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recovery_requests (
  id SERIAL PRIMARY KEY,
  match_id INTEGER UNIQUE NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  requester_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current_stage INTEGER NOT NULL DEFAULT 1,
  stage_label TEXT NOT NULL DEFAULT 'Item Reported',
  suggested_handover_location TEXT DEFAULT '',
  scheduled_datetime TEXT DEFAULT '',
  owner_confirmed_handover BOOLEAN NOT NULL DEFAULT FALSE,
  finder_confirmed_handover BOOLEAN NOT NULL DEFAULT FALSE,
  owner_feedback TEXT DEFAULT '',
  finder_feedback TEXT DEFAULT '',
  has_dispute BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recovery_history (
  id SERIAL PRIMARY KEY,
  recovery_id INTEGER NOT NULL REFERENCES recovery_requests(id) ON DELETE CASCADE,
  match_id INTEGER NOT NULL REFERENCES ai_matches(id) ON DELETE CASCADE,
  stage_number INTEGER NOT NULL,
  stage_label TEXT NOT NULL,
  actor_user_id INTEGER,
  actor_type TEXT NOT NULL DEFAULT 'system',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reports_disputes (
  id SERIAL PRIMARY KEY,
  reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  admin_resolution TEXT DEFAULT '',
  resolved_by_admin_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_agent_logs (
  id SERIAL PRIMARY KEY,
  workflow_name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  summary TEXT NOT NULL,
  details_json TEXT DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
