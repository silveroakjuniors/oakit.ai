-- Migration 128: Default franchise onboarding checklist template (global, franchise_id IS NULL)
-- Silver Oak Juniors franchisor onboarding template — 6 workstreams

INSERT INTO franchise_checklist_templates (category, sort_category, title, description, owner, is_required, sort_order) VALUES
-- ── 01 - Strategic Blueprint ──────────────────────────────────────────────
('01 - Strategic Blueprint', 1, 'Franchise business model draft', 'Define unit economics, revenue streams and operating model for the franchise', 'franchisor', true, 1),
('01 - Strategic Blueprint', 1, 'Market opportunity analysis', 'Catchment study, competitor mapping and demand assessment for the territory', 'franchisor', true, 2),
('01 - Strategic Blueprint', 1, 'Brand positioning document', 'How Silver Oak Juniors is positioned in the target market', 'franchisor', true, 3),
('01 - Strategic Blueprint', 1, 'Expansion strategy sign-off', 'Territory plan and phased expansion roadmap approved', 'franchisor', true, 4),
-- ── 02 - Legal & Compliance ───────────────────────────────────────────────
('02 - Legal & Compliance', 2, 'Franchise agreement executed', 'Signed franchise agreement with terms, territory and duration', 'both', true, 1),
('02 - Legal & Compliance', 2, 'MOU / term sheet exchanged', 'Commercial terms agreed and initialed by both parties', 'both', true, 2),
('02 - Legal & Compliance', 2, 'Brand trademark license issued', 'Written permission to use Silver Oak Juniors brand assets', 'franchisor', true, 3),
('02 - Legal & Compliance', 2, 'Local business registration', 'Company / proprietorship registered at franchise location', 'franchisee', true, 4),
('02 - Legal & Compliance', 2, 'Education board / local compliance check', 'Preschool licensing, fire safety and municipal requirements verified', 'franchisee', true, 5),
-- ── 03 - Site & Infrastructure ─────────────────────────────────────────────
('03 - Site & Infrastructure', 3, 'Site selection approved', 'Franchisor approval of location, catchment and visibility', 'both', true, 1),
('03 - Site & Infrastructure', 3, 'Lease agreement signed', 'Property lease with acceptable tenure and lock-in', 'franchisee', true, 2),
('03 - Site & Infrastructure', 3, 'Centre layout plan approved', 'Classrooms, play area, office and safety layout signed off by franchisor', 'both', true, 3),
('03 - Site & Infrastructure', 3, 'Interior fit-out completed', 'Branding, furniture, signage and child-safe finishes as per brand manual', 'franchisee', true, 4),
('03 - Site & Infrastructure', 3, 'Safety and childproofing audit', 'Emergency exits, first aid, electrical and sharp-edge audit completed', 'franchisee', true, 5),
('03 - Site & Infrastructure', 3, 'Photographs of readiness shared', 'Interior and exterior photos shared for franchisor approval', 'franchisee', true, 6),
-- ── 04 - Staffing & Training ────────────────────────────────────────────────
('04 - Staffing & Training', 4, 'Centre head recruited', 'Centre head hired and background verified', 'franchisee', true, 1),
('04 - Staffing & Training', 4, 'Teaching staff recruited', 'Required teachers and assistants hired per approved ratio', 'franchisee', true, 2),
('04 - Staffing & Training', 4, 'Staff background verification', 'Police verification and reference checks completed for all staff', 'franchisee', true, 3),
('04 - Staffing & Training', 4, 'Oakit onboarding for centre', 'Centre registered on Oakit platform, classes and staff accounts created', 'franchisor', true, 4),
('04 - Staffing & Training', 4, 'Curriculum training completed', 'Teachers trained on Silver Oak Juniors curriculum and Oakit planner', 'franchisor', true, 5),
('04 - Staffing & Training', 4, 'Operations SOP training', 'Centre head trained on daily operations, parent communication and reporting', 'franchisor', true, 6),
-- ── 05 - Marketing & Admissions ────────────────────────────────────────────
('05 - Marketing & Admissions', 5, 'Launch marketing plan approved', 'Local campaign plan, budget and channels approved by franchisor', 'both', true, 1),
('05 - Marketing & Admissions', 5, 'Collateral received from franchisor', 'Brochures, banners, uniform samples and digital assets received', 'franchisor', true, 2),
('05 - Marketing & Admissions', 5, 'Admissions pricing finalised', 'Fee structure aligned with franchisor guidelines for the territory', 'both', true, 3),
('05 - Marketing & Admissions', 5, 'Admission enquiries started', 'Oakit enquiry pipeline live and leads being tracked', 'franchisee', true, 4),
('05 - Marketing & Admissions', 5, 'First enrolments confirmed', 'Minimum viable enrolment for launch achieved', 'franchisee', true, 5),
-- ── 06 - Launch & Operations ────────────────────────────────────────────────
('06 - Launch & Operations', 6, 'Soft launch / open day conducted', 'Trial sessions or open day for parents conducted', 'both', true, 1),
('06 - Launch & Operations', 6, 'Fee collection configured on Oakit', 'Financial module configured with fee heads and payment tracking', 'franchisor', true, 2),
('06 - Launch & Operations', 6, 'Parent orientation completed', 'First batch of parents onboarded and app access shared', 'both', true, 3),
('06 - Launch & Operations', 6, 'Grand opening conducted', 'Official launch event with franchisor support', 'both', true, 4),
('06 - Launch & Operations', 6, 'Post-launch review (30 days)', 'Operations, admissions and parent feedback reviewed with franchisor', 'both', true, 5);
