-- Migration 139: Circulars — school notices targeted at classes/teachers
-- Admin/principal compose a circular, target class sections (and optionally
-- teachers), publish to parent + teacher portals, optionally also email it.

CREATE TABLE IF NOT EXISTS circulars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id),
  title TEXT NOT NULL,
  body_html TEXT NOT NULL,
  audience_classes UUID[] NOT NULL DEFAULT '{}',   -- section ids
  audience_teachers UUID[] NOT NULL DEFAULT '{}',  -- teacher user ids (empty = all teachers)
  also_email BOOLEAN NOT NULL DEFAULT false,        -- was also emailed to parents
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Read tracking (which parent/teacher opened it)
CREATE TABLE IF NOT EXISTS circular_reads (
  circular_id UUID NOT NULL REFERENCES circulars(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (circular_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_circulars_school ON circulars(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_circular_reads_user ON circular_reads(user_id);
