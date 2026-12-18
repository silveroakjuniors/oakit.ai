-- Migration 147: Add email to enquiries
-- Parent email is now captured at enquiry time so a confirmation email
-- can be sent immediately when the admin records the enquiry.

ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ;
