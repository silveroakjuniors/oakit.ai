-- Migration 130: Franchise vendors table + official_email on partners
-- official_email: the @silveroakjuniors.in address assigned to each franchisee
-- franchise_vendors: external service providers (uniform, furniture, tech, etc.)

-- ── 1. Add official_email to franchise_partners ───────────────────────────────
-- This is the @silveroakjuniors.in email assigned by the franchisor.
-- All automated emails go to official_email, not personal email.
ALTER TABLE franchise_partners
  ADD COLUMN IF NOT EXISTS official_email TEXT,
  ADD COLUMN IF NOT EXISTS partner_type   TEXT NOT NULL DEFAULT 'franchisee'
    CHECK (partner_type IN ('franchisee', 'vendor', 'consultant', 'other'));

-- ── 2. Franchise vendors table ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS franchise_vendors (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id    UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,                -- contact person name
  company_name    TEXT NOT NULL,                -- vendor company
  email           TEXT NOT NULL,                -- vendor's own email (external)
  mobile          TEXT,
  category        TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN (
      'uniform', 'furniture', 'stationery', 'technology', 'construction',
      'marketing', 'legal', 'accounting', 'training', 'food', 'transport', 'other'
    )),
  password_hash   TEXT,
  invite_token    TEXT UNIQUE,
  invite_sent_at  TIMESTAMPTZ,
  invite_accepted_at TIMESTAMPTZ,
  is_active       BOOLEAN NOT NULL DEFAULT false,
  notes           TEXT,
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(franchise_id, email)
);

CREATE INDEX IF NOT EXISTS idx_franchise_vendors_franchise ON franchise_vendors(franchise_id);
CREATE INDEX IF NOT EXISTS idx_franchise_vendors_token     ON franchise_vendors(invite_token) WHERE invite_token IS NOT NULL;

-- ── 3. Allow vendors to be linked to projects ─────────────────────────────────
-- A project can have one primary partner (franchisee) OR a vendor as the external contact
ALTER TABLE franchise_projects
  ADD COLUMN IF NOT EXISTS franchise_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_franchise_projects_vendor ON franchise_projects(franchise_vendor_id);

-- ── 4. Checklist items can be assigned to either a partner or a vendor ─────────
ALTER TABLE franchise_checklist_items
  ADD COLUMN IF NOT EXISTS assigned_to_vendor BOOLEAN NOT NULL DEFAULT false;

-- ── 5. Documents can be uploaded by a vendor ──────────────────────────────────
ALTER TABLE franchise_project_documents
  ADD COLUMN IF NOT EXISTS uploaded_by_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;

-- ── 6. Comments can come from a vendor ────────────────────────────────────────
ALTER TABLE franchise_project_comments
  ADD COLUMN IF NOT EXISTS author_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;

-- ── 7. Activity log tracks vendor actions ─────────────────────────────────────
ALTER TABLE franchise_project_activity
  ADD COLUMN IF NOT EXISTS actor_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;
