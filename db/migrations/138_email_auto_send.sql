-- Migration 138: Add email_auto_send toggle to school_settings
-- Controls whether emails fire automatically on attendance/completion (default OFF = manual only)

ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS email_auto_send BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN school_settings.email_auto_send IS
  'When true, absence digest and daily summary emails fire automatically on teacher actions. When false, admin must trigger sends manually from the Email Notifications page.';
