-- Migration 143: Vendor engagement agreements (Initial Agreement + Digital Signoff)

CREATE TABLE IF NOT EXISTS franchise_vendor_agreements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id       UUID NOT NULL REFERENCES franchise_vendors(id) ON DELETE CASCADE,
  project_id      UUID REFERENCES franchise_projects(id) ON DELETE SET NULL,
  franchise_id    UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,

  -- Document uploaded by vendor
  file_name       TEXT,
  file_path       TEXT,          -- local path or drive ID
  mime_type       TEXT,
  file_size_bytes BIGINT,
  uploaded_by_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL,
  uploaded_at     TIMESTAMPTZ,

  -- Digital sign-off by franchisor
  signed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  signed_at       TIMESTAMPTZ,
  signed_by_name  TEXT,         -- denormalized

  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vendor_agreements_vendor ON franchise_vendor_agreements(vendor_id);
