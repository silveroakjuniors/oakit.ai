-- Migration 129: Allow role_id to be NULL for platform-level users
-- super_admin and franchise_admin users have no school and therefore no role_id.
-- The existing super-admin franchise admin creation (routes/super-admin/franchises.ts)
-- already inserts with role_id = NULL — this migration makes the schema consistent.

ALTER TABLE users ALTER COLUMN role_id DROP NOT NULL;
