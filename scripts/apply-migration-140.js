const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });

(async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS franchise_project_meetings (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id      UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
      franchise_id    UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
      meeting_date    DATE NOT NULL,
      title           TEXT NOT NULL,
      attendees       TEXT,
      summary         TEXT NOT NULL,
      decisions       TEXT,
      next_steps      TEXT,
      recorded_by     UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_fp_meetings_project ON franchise_project_meetings(project_id, meeting_date DESC);

    CREATE TABLE IF NOT EXISTS franchise_project_actions (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id      UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
      meeting_id      UUID REFERENCES franchise_project_meetings(id) ON DELETE SET NULL,
      franchise_id    UUID NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
      title           TEXT NOT NULL,
      description     TEXT,
      assigned_to     TEXT NOT NULL DEFAULT 'franchisor'
        CHECK (assigned_to IN ('franchisor', 'vendor')),
      priority        TEXT NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high')),
      due_date        DATE,
      status          TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
      completed_at    TIMESTAMPTZ,
      created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_fp_actions_project ON franchise_project_actions(project_id, status);
    CREATE INDEX IF NOT EXISTS idx_fp_actions_meeting  ON franchise_project_actions(meeting_id);
  `);
  console.log('Tables created: franchise_project_meetings, franchise_project_actions');

  // Extend document category check
  await pool.query(`
    ALTER TABLE franchise_project_documents
      DROP CONSTRAINT IF EXISTS franchise_project_documents_category_check;
    ALTER TABLE franchise_project_documents
      ADD CONSTRAINT franchise_project_documents_category_check
      CHECK (category IN ('creative','agreement','license','receipt','invoice','contract',
                          'proposal','photo','deliverable','meeting_note','other'));
  `);
  console.log('Documents category constraint extended');

  // Add vendor tracking columns
  await pool.query(`
    ALTER TABLE franchise_project_documents
      ADD COLUMN IF NOT EXISTS uploaded_by_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;
    ALTER TABLE franchise_project_activity
      ADD COLUMN IF NOT EXISTS actor_vendor_id UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL;
  `);
  console.log('Vendor FK columns added to documents and activity');

  await pool.end();
  console.log('Migration 140 complete');
})().catch(e => { console.error(e.message); process.exit(1); });
