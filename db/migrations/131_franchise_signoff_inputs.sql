-- Migration 131: Franchise sign-off, inputs, and physical documents
-- Extends checklist items with: franchise input capture, digital sign-off,
-- franchisor approval, physical document tracking (Agreement / MOU).

-- ── 1. Franchise-level Google Drive configuration ────────────────────────────
-- The franchisor's Drive (service account JSON + root folder for projects).
ALTER TABLE franchises
  ADD COLUMN IF NOT EXISTS drive_folder_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_auth       JSONB;

-- ── 2. Checklist item extensions ───────────────────────────────────────────────
ALTER TABLE franchise_checklist_items
  ADD COLUMN IF NOT EXISTS input_required     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS input_label        TEXT,
  ADD COLUMN IF NOT EXISTS input_value        TEXT,
  ADD COLUMN IF NOT EXISTS input_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS signoff_required      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS digitally_signed_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS digitally_signed_by_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS physical_doc_required   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS physical_doc_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS franchisor_approved_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS franchisor_approved_by  UUID REFERENCES users(id) ON DELETE SET NULL;

-- Template columns (so new projects inherit the flags)
ALTER TABLE franchise_checklist_templates
  ADD COLUMN IF NOT EXISTS signoff_required    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS physical_doc_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS input_required      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS input_label         TEXT;

-- ── 3. Document types ──────────────────────────────────────────────────────────
-- document_kind distinguishes regular uploads, creatives, and physical signed docs
ALTER TABLE franchise_project_documents
  ADD COLUMN IF NOT EXISTS document_kind TEXT NOT NULL DEFAULT 'upload'
    CHECK (document_kind IN ('upload', 'creative', 'physical_signed')),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- ── 4. Flag the standard template items ────────────────────────────────────────
-- Agreement + MOU: digital sign-off then physical signed doc
UPDATE franchise_checklist_templates SET signoff_required = true, physical_doc_required = true
WHERE title ILIKE '%agreement executed%' OR title ILIKE '%MOU%term sheet%';

-- Items where the franchisee must provide an input
UPDATE franchise_checklist_templates SET input_required = true, input_label = 'Proposed site address / location details'
WHERE title ILIKE '%Site selection approved%';

UPDATE franchise_checklist_templates SET input_required = true, input_label = 'Proposed lease terms (rent, tenure, lock-in)'
WHERE title ILIKE '%Lease agreement signed%';

UPDATE franchise_checklist_templates SET input_required = true, input_label = 'Proposed fee structure for the territory'
WHERE title ILIKE '%Admissions pricing finalised%';

UPDATE franchise_checklist_templates SET input_required = true, input_label = 'Recruited staff names and roles'
WHERE title ILIKE '%Teaching staff recruited%';

UPDATE franchise_checklist_templates SET input_required = true, input_label = 'Centre head name and background'
WHERE title ILIKE '%Centre head recruited%';

-- Documents in general: franchisee uploads need sign-off where relevant
UPDATE franchise_checklist_templates SET signoff_required = true
WHERE title ILIKE '%Franchise agreement executed%'
   OR title ILIKE '%MOU / term sheet%'
   OR title ILIKE '%Lease agreement signed%'
   OR title ILIKE '%Brand trademark license%'
   OR title ILIKE '%Fee collection configured%';

-- ── 5. Apply the same flags to already-instantiated checklist items ───────────
-- (projects created before this migration)
UPDATE franchise_checklist_items fci
SET signoff_required = t.signoff_required,
    physical_doc_required = t.physical_doc_required,
    input_required = t.input_required,
    input_label = t.input_label
FROM franchise_checklist_templates t
WHERE fci.template_item_id = t.id
  AND (t.signoff_required OR t.physical_doc_required OR t.input_required);
