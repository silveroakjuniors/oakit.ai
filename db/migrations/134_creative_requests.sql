-- Migration 134: Creative requests from franchisee to franchisor

CREATE TABLE IF NOT EXISTS franchise_creative_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  franchise_id    UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  partner_id      UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,

  -- What they want
  creative_type   TEXT NOT NULL CHECK (creative_type IN (
    'board_design',
    'flyer_design',
    'brochure_design',
    'admission_open_flyer',
    'launching_soon_flyer',
    'opening_invitation',
    'welcome_letter_parents',
    'social_media_post',
    'banner_design',
    'custom'
  )),
  custom_type_label TEXT,          -- filled when creative_type = 'custom'
  title           TEXT NOT NULL,   -- e.g. "Admission Open Flyer - A4"

  -- Specifications (sizes, quantities, notes)
  specifications  JSONB NOT NULL DEFAULT '{}',
  -- example: { "size": "A4", "quantity": 500, "orientation": "landscape",
  --            "language": "English+Kannada", "school_name": "SOJ Whitefield" }

  notes           TEXT,
  reference_links TEXT[],          -- any reference images / links

  -- Status tracking
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','acknowledged','in_progress','review','delivered','revision_needed','closed')),
  requested_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,

  -- Franchisor response
  franchisor_notes TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creative_requests_project  ON franchise_creative_requests(project_id);
CREATE INDEX IF NOT EXISTS idx_creative_requests_franchise ON franchise_creative_requests(franchise_id);

-- Documents uploaded for a creative request (the delivered creatives)
ALTER TABLE franchise_project_documents
  ADD COLUMN IF NOT EXISTS creative_request_id UUID REFERENCES franchise_creative_requests(id) ON DELETE SET NULL;

-- Activity log covers creative requests via entity_type = 'creative_request'
