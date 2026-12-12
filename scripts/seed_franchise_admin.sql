-- ─────────────────────────────────────────────────────────────────────────────
-- Silver Oak Juniors — Franchise & Admin Setup
-- Run AFTER migration 129 (which makes role_id nullable).
--
-- Step 1: generate a bcrypt hash for your chosen password:
--   node db/seed_admin_hash.js YourChosenPassword
-- Step 2: paste the hash below in place of REPLACE_WITH_BCRYPT_HASH
-- Step 3: run this script in Supabase SQL editor
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Create the franchise record ───────────────────────────────────────────
INSERT INTO franchises (id, name, contact)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Silver Oak Juniors',
  '{"email": "admin@silveroakjuniors.in", "phone": "+91-9000000000"}'
)
ON CONFLICT (name) DO UPDATE SET
  id      = '00000000-0000-0000-0000-000000000001',
  contact = EXCLUDED.contact;

-- Auto-create AI wallet for the franchise
INSERT INTO franchise_ai_wallet (franchise_id)
VALUES ('00000000-0000-0000-0000-000000000001')
ON CONFLICT (franchise_id) DO NOTHING;

-- ── 2. Link existing schools to the franchise ─────────────────────────────────
-- sojs  = Silveroak Juniors (original school)
-- soj   = Silver Oak Juniors Seegehalli (second school)
-- Both are already onboarded schools — just linking them to the franchisor group.
UPDATE schools
SET franchise_id = '00000000-0000-0000-0000-000000000001'
WHERE subdomain IN ('sojs', 'soj')
  AND (franchise_id IS NULL OR franchise_id = '00000000-0000-0000-0000-000000000001');

-- ── 3. Create the franchise_admin login user ──────────────────────────────────
-- role_id is NULL — these users authenticate by role text column, not role_id
INSERT INTO users (school_id, franchise_id, role, role_id, name, email, mobile, password_hash, is_active, force_password_reset)
SELECT
  NULL,
  '00000000-0000-0000-0000-000000000001',
  'franchise_admin',
  NULL,
  'Silver Oak Juniors',
  'admin@silveroakjuniors.in',
  '9000000000',
  'REPLACE_WITH_BCRYPT_HASH',
  true,
  false
WHERE NOT EXISTS (
  SELECT 1 FROM users WHERE email = 'admin@silveroakjuniors.in'
);

-- ── How to log in ─────────────────────────────────────────────────────────────
-- URL:      https://oakit.silveroakjuniors.in/login
-- School:   leave blank (or type "platform")
-- Email:    admin@silveroakjuniors.in
-- Password: whatever you set above
-- Lands on: /franchise-admin  (Projects tab → /franchise-admin/projects)
