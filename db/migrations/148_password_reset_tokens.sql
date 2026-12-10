-- Migration 148: Email-based password reset tokens
-- Adds a secure single-use token + expiry to every user table that supports
-- forgot-password via email link. The token is a 64-char hex string (32 random bytes).
-- Expiry is set to 1 hour from generation.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS pw_reset_token       TEXT,
  ADD COLUMN IF NOT EXISTS pw_reset_expires_at  TIMESTAMPTZ;

ALTER TABLE parent_users
  ADD COLUMN IF NOT EXISTS pw_reset_token       TEXT,
  ADD COLUMN IF NOT EXISTS pw_reset_expires_at  TIMESTAMPTZ;

ALTER TABLE franchise_vendors
  ADD COLUMN IF NOT EXISTS pw_reset_token       TEXT,
  ADD COLUMN IF NOT EXISTS pw_reset_expires_at  TIMESTAMPTZ;

ALTER TABLE franchise_partners
  ADD COLUMN IF NOT EXISTS pw_reset_token       TEXT,
  ADD COLUMN IF NOT EXISTS pw_reset_expires_at  TIMESTAMPTZ;

ALTER TABLE franchise_prospects
  ADD COLUMN IF NOT EXISTS pw_reset_token       TEXT,
  ADD COLUMN IF NOT EXISTS pw_reset_expires_at  TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_pw_reset_token        ON users(pw_reset_token)        WHERE pw_reset_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_parent_pw_reset_token       ON parent_users(pw_reset_token) WHERE pw_reset_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vendor_pw_reset_token       ON franchise_vendors(pw_reset_token) WHERE pw_reset_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_partner_pw_reset_token      ON franchise_partners(pw_reset_token) WHERE pw_reset_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prospect_pw_reset_token     ON franchise_prospects(pw_reset_token) WHERE pw_reset_token IS NOT NULL;
