-- Migration 135: Email notification infrastructure
-- Adds email collection + opt-out flags for parents and teachers,
-- and a school-level on/off toggle.

-- ── 1. parent_users ───────────────────────────────────────────────────────────
-- email column already exists (nullable) since migration 002.
ALTER TABLE parent_users
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT true;

-- ── 2. users (teachers / staff) ───────────────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT true;

-- ── 3. school_settings ────────────────────────────────────────────────────────
ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS school_email TEXT;  -- e.g. info@silveroakjuniors.in overridden per school

-- ── 4. email_notification_log — rate-limit tracking + audit ──────────────────
CREATE TABLE IF NOT EXISTS email_notification_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL,                   -- parent_user.id or user.id
  recipient_type TEXT NOT NULL CHECK (recipient_type IN ('parent','teacher','staff')),
  email       TEXT NOT NULL,
  event_type  TEXT NOT NULL,                    -- 'attendance','completion','homework','announcement', etc.
  reference_id UUID,                            -- e.g. homework_id, plan_id
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_log_recipient ON email_notification_log(recipient_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_log_school_event ON email_notification_log(school_id, event_type, sent_at DESC);
