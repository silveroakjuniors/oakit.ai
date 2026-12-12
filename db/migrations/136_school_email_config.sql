-- Migration 136: Per-school notification email (SMTP) configuration
-- Each school can configure its own sending mailbox.
-- The password is AES-256 encrypted (credentialEncryption) before storage.

ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS notification_email    TEXT,          -- from address, e.g. info@silveroakjuniors.in
  ADD COLUMN IF NOT EXISTS notification_smtp_host TEXT DEFAULT 'smtp.hostinger.com',
  ADD COLUMN IF NOT EXISTS notification_smtp_port INT  DEFAULT 465,
  ADD COLUMN IF NOT EXISTS notification_smtp_secure BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS notification_smtp_user TEXT,          -- mailbox login
  ADD COLUMN IF NOT EXISTS notification_smtp_pass TEXT;          -- encrypted password
