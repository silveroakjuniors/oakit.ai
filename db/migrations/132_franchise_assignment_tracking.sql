-- Migration 132: Task assignment tracking, franchise comments, and the
-- expanded onboarding scope (bank, UPI, registrations, social, Oakit onboarding)

-- ── 1. Assignment + lifecycle timestamps on checklist items ──────────────────
ALTER TABLE franchise_checklist_items
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS franchise_comment TEXT,
  ADD COLUMN IF NOT EXISTS franchise_commented_at TIMESTAMPTZ;

-- Backfill: items are assigned the moment the project is instantiated
UPDATE franchise_checklist_items
SET assigned_at = COALESCE(assigned_at, created_at)
WHERE assigned_at IS NULL;

-- Items already in progress get a started_at
UPDATE franchise_checklist_items
SET started_at = updated_at
WHERE status = 'in_progress' AND started_at IS NULL;

-- ── 2. New template items — franchisor responsibilities ─────────────────────
INSERT INTO franchise_checklist_templates (category, sort_category, title, description, owner, is_required, signoff_required, sort_order) VALUES
('07 - Branding & Materials', 7, 'Toys and equipment supplied', 'Franchisor supplies the approved toys, learning equipment and play materials package', 'franchisor', true, false, 1),
('07 - Branding & Materials', 7, 'Branding materials delivered', 'Signage, boards, uniforms, brochures and branded collateral as per brand manual', 'franchisor', true, false, 2),
('08 - Digital & Social Setup', 8, 'School mail id created (@silveroakjuniors.in)', 'Official franchise email created using the silveroakjuniors.in domain. Disabled if the school exits.', 'franchisor', true, true, 1),
('08 - Digital & Social Setup', 8, 'Instagram page setup', 'Instagram business page created and linked, owned by the franchisor mail id', 'franchisor', true, false, 2),
('08 - Digital & Social Setup', 8, 'Google Business page setup', 'Google Business Profile created with correct category, hours and contact', 'franchisor', true, false, 3),
('08 - Digital & Social Setup', 8, 'Google Maps location added', 'School location pinned on Google Maps with verified address', 'franchisor', true, false, 4),
('08 - Digital & Social Setup', 8, 'Social media accounts configured on Oakit', 'All franchise social accounts connected to the Oakit social media publisher', 'franchisor', true, false, 5),
('09 - Operational Readiness', 9, 'School onboarded to Oakit app', 'School created on Oakit, classes/sections/staff accounts set, curriculum mapped', 'franchisor', true, false, 1),
('09 - Operational Readiness', 9, 'WhatsApp API number configured', 'WhatsApp Business API integration activated for parent messaging', 'franchisor', true, false, 2);

-- ── 3. New template items — franchisee responsibilities ──────────────────────
INSERT INTO franchise_checklist_templates (category, sort_category, title, description, owner, is_required, signoff_required, input_required, input_label, sort_order) VALUES
('10 - Banking & Comms (Franchisee)', 10, 'Bank account opened', 'School operational bank account opened by the franchisee', 'franchisee', true, true, true, 'Bank name, branch and account holder name', 1),
('10 - Banking & Comms (Franchisee)', 10, 'UPI setup completed', 'UPI/QR setup linked to the school account for fee collection', 'franchisee', true, false, true, 'UPI ID / VPA registered', 2),
('10 - Banking & Comms (Franchisee)', 10, 'School registration with local body', 'Trade licence / municipal / education department registration completed by franchisee', 'franchisee', true, true, true, 'Registration number and issuing authority', 3),
('10 - Banking & Comms (Franchisee)', 10, 'School comms mobile number procured', 'One mobile number dedicated to school communications (API use only, not personal chats)', 'franchisee', true, false, true, 'Mobile number and operator', 4),
('10 - Banking & Comms (Franchisee)', 10, 'WhatsApp API mobile number procured', 'Second mobile number for WhatsApp Business API integration (API use only)', 'franchisee', true, false, true, 'Mobile number and operator', 5);

-- ── 4. Instantiate the new items in existing projects ─────────────────────────
INSERT INTO franchise_checklist_items
  (project_id, template_item_id, category, title, description, owner, is_required,
   signoff_required, input_required, input_label, sort_order, assigned_at)
SELECT fp.id, t.id, t.category, t.title, t.description, t.owner, t.is_required,
       t.signoff_required, t.input_required, t.input_label, t.sort_order, now()
FROM franchise_projects fp
CROSS JOIN franchise_checklist_templates t
WHERE t.category IN ('07 - Branding & Materials', '08 - Digital & Social Setup',
                      '09 - Operational Readiness', '10 - Banking & Comms (Franchisee)')
  AND fp.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM franchise_checklist_items fci
    WHERE fci.project_id = fp.id AND fci.template_item_id = t.id
  );

-- ── 5. Backfill assigned_at for those new items too ──────────────────────────
UPDATE franchise_checklist_items
SET assigned_at = COALESCE(assigned_at, now())
WHERE assigned_at IS NULL;
