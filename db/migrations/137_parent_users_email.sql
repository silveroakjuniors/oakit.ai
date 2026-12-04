-- Migration 137: Add email columns to parent_users
-- parent_users switched to mobile auth early on and dropped email.
-- Re-adding email (nullable), plus father_email/mother_email for the dual-parent flow.

ALTER TABLE parent_users
  ADD COLUMN IF NOT EXISTS email          TEXT,
  ADD COLUMN IF NOT EXISTS father_email   TEXT,
  ADD COLUMN IF NOT EXISTS mother_email   TEXT;
