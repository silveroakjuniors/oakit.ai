-- Migration 149: Academic year on enquiries
-- Adds academic_year to enquiries so a prospect enquiring in Nov/Dec
-- can be linked to the upcoming academic year (e.g. 2026-27 for admission in June 2027).
-- This field is set at enquiry time and carried through to the student record on conversion.

ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS academic_year TEXT;          -- e.g. "2026-27"

COMMENT ON COLUMN enquiries.academic_year IS
  'The academic year the enquiry is targeting, e.g. "2026-27". '
  'NULL = current year (legacy records). '
  'Set by the admin at the time of recording the enquiry.';
