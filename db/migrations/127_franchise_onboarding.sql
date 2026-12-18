-- Migration 127: Franchise Onboarding & Project Management
CREATE TABLE IF NOT EXISTS franchise_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT NOT NULL, mobile TEXT,
  company_name TEXT, city TEXT, password_hash TEXT,
  invite_token TEXT UNIQUE, invite_sent_at TIMESTAMPTZ, invite_accepted_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT false, notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(franchise_id, email)
);
CREATE INDEX IF NOT EXISTS idx_franchise_partners_franchise ON franchise_partners(franchise_id);
CREATE INDEX IF NOT EXISTS idx_franchise_partners_token ON franchise_partners(invite_token) WHERE invite_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS franchise_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  franchise_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  linked_school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
  name TEXT NOT NULL, description TEXT, city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','on_hold','completed','cancelled')),
  priority TEXT NOT NULL DEFAULT 'high' CHECK (priority IN ('low','medium','high','critical')),
  start_date DATE, expected_launch_date DATE, actual_launch_date DATE,
  budget NUMERIC(14,2), notes TEXT, drive_folder_id TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_franchise_projects_franchise ON franchise_projects(franchise_id);
CREATE INDEX IF NOT EXISTS idx_franchise_projects_partner ON franchise_projects(franchise_partner_id);

CREATE TABLE IF NOT EXISTS franchise_checklist_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id UUID REFERENCES franchises(id) ON DELETE CASCADE,
  category TEXT NOT NULL, sort_category INT NOT NULL DEFAULT 0,
  title TEXT NOT NULL, description TEXT,
  owner TEXT NOT NULL DEFAULT 'franchisee' CHECK (owner IN ('franchisor','franchisee','both')),
  is_required BOOLEAN NOT NULL DEFAULT true, sort_order INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS franchise_checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  template_item_id UUID REFERENCES franchise_checklist_templates(id) ON DELETE SET NULL,
  category TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
  owner TEXT NOT NULL DEFAULT 'franchisee' CHECK (owner IN ('franchisor','franchisee','both')),
  is_required BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','blocked','not_applicable')),
  assigned_to_partner BOOLEAN NOT NULL DEFAULT false,
  due_date DATE, completed_at TIMESTAMPTZ,
  completed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_by_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  notes TEXT, sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_checklist_items_project ON franchise_checklist_items(project_id);
CREATE INDEX IF NOT EXISTS idx_checklist_items_partner ON franchise_checklist_items(project_id, assigned_to_partner);

CREATE TABLE IF NOT EXISTS franchise_project_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  checklist_item_id UUID REFERENCES franchise_checklist_items(id) ON DELETE SET NULL,
  drive_file_id TEXT, drive_folder_id TEXT,
  file_name TEXT NOT NULL, mime_type TEXT, file_size_bytes BIGINT,
  category TEXT DEFAULT 'other' CHECK (category IN ('creative','agreement','license','receipt','other')),
  version INT NOT NULL DEFAULT 1, is_latest BOOLEAN NOT NULL DEFAULT true,
  parent_doc_id UUID REFERENCES franchise_project_documents(id) ON DELETE SET NULL,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  notes TEXT, deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fp_docs_project ON franchise_project_documents(project_id);

CREATE TABLE IF NOT EXISTS franchise_project_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  checklist_item_id UUID REFERENCES franchise_checklist_items(id) ON DELETE SET NULL,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  body TEXT NOT NULL, is_internal BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fp_comments_project ON franchise_project_comments(project_id);

CREATE TABLE IF NOT EXISTS franchise_payment_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, trigger_event TEXT,
  amount NUMERIC(14,2), percentage NUMERIC(5,2),
  invoice_date DATE, due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','invoiced','paid','overdue','disputed')),
  payment_date DATE, drive_file_id TEXT, notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS franchise_project_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_partner_id UUID REFERENCES franchise_partners(id) ON DELETE SET NULL,
  action TEXT NOT NULL, entity_type TEXT, entity_id UUID, details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fp_activity_project ON franchise_project_activity(project_id, created_at DESC);