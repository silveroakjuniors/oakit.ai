-- Migration 146: Track last_login_at on franchise_vendors
ALTER TABLE franchise_vendors
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
