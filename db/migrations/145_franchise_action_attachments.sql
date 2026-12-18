-- Migration 145: Attachments on vendor project action items
--
-- Franchise admins can attach documents to an action item BEFORE marking it
-- complete. The attachments are emailed to the vendor with the completion
-- email and stored against the action for future reference.

-- Link documents to a project action item
ALTER TABLE franchise_project_documents
  ADD COLUMN IF NOT EXISTS action_id UUID REFERENCES franchise_project_actions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_fp_docs_action ON franchise_project_documents(action_id);

-- Extend category to include action attachments
ALTER TABLE franchise_project_documents
  DROP CONSTRAINT IF EXISTS franchise_project_documents_category_check;
ALTER TABLE franchise_project_documents
  ADD CONSTRAINT franchise_project_documents_category_check
  CHECK (category IN ('creative','agreement','license','receipt','invoice','contract',
                      'proposal','photo','deliverable','meeting_note','action_attachment','other'));
