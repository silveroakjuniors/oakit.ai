-- Migration 133: Fix school comms mobile number description
-- The comms number is for general school communications, not API-only use

UPDATE franchise_checklist_templates
SET description = 'One mobile number for general school communications, calls and SMS'
WHERE title = 'School comms mobile number procured';

-- Also update any checklist items already instantiated
UPDATE franchise_checklist_items
SET description = 'One mobile number for general school communications, calls and SMS'
WHERE title = 'School comms mobile number procured';
