-- Migration 144: Franchise Prospect Portal
-- Stores leads captured from the public QR code landing page.
-- Lifecycle: lead_captured to invited to portal_accessed to interested to eoi_signed to converted

CREATE TABLE IF NOT EXISTS franchise_prospects (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id            UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  name                    TEXT NOT NULL,
  phone                   TEXT NOT NULL,
  email                   TEXT NOT NULL,
  city                    TEXT,
  message                 TEXT,
  status                  TEXT NOT NULL DEFAULT 'lead_captured'
                          CHECK (status IN (
                            'lead_captured','invited','portal_accessed',
                            'interested','eoi_signed','converted','deactivated'
                          )),
  invite_token            TEXT UNIQUE,
  invite_sent_at          TIMESTAMPTZ,
  invite_accepted_at      TIMESTAMPTZ,
  password_hash           TEXT,
  last_login_at           TIMESTAMPTZ,
  eoi_signed_at           TIMESTAMPTZ,
  eoi_amount              NUMERIC(12,2),
  eoi_notes               TEXT,
  converted_to_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  is_active               BOOLEAN NOT NULL DEFAULT true,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(franchise_id, email)
);

CREATE INDEX IF NOT EXISTS idx_franchise_prospects_franchise ON franchise_prospects(franchise_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_franchise_prospects_token     ON franchise_prospects(invite_token) WHERE invite_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_franchise_prospects_status    ON franchise_prospects(franchise_id, status);

CREATE TABLE IF NOT EXISTS franchise_prospect_activity (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id UUID NOT NULL REFERENCES franchise_prospects(id) ON DELETE CASCADE,
  action      TEXT NOT NULL,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fp_prospect_activity ON franchise_prospect_activity(prospect_id, created_at DESC);