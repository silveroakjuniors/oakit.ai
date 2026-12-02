const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });

(async () => {
  // 1. Progress comments per checklist item (from vendor or franchisor)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS franchise_item_progress (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      item_id         UUID NOT NULL REFERENCES franchise_checklist_items(id) ON DELETE CASCADE,
      project_id      UUID NOT NULL REFERENCES franchise_projects(id) ON DELETE CASCADE,
      comment         TEXT NOT NULL,
      -- Who posted
      by_user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
      by_vendor_id    UUID REFERENCES franchise_vendors(id) ON DELETE SET NULL,
      by_name         TEXT NOT NULL,          -- denormalized name for display
      by_role         TEXT NOT NULL DEFAULT 'franchisor'
        CHECK (by_role IN ('franchisor', 'vendor')),
      -- Status snapshot at time of comment
      status_snapshot TEXT,
      pct_complete    SMALLINT CHECK (pct_complete BETWEEN 0 AND 100),
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_item_progress_item    ON franchise_item_progress(item_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_item_progress_project ON franchise_item_progress(project_id, created_at DESC);
  `);
  console.log('franchise_item_progress table created');

  // 2. Add pct_complete column to checklist items for overall progress tracking
  await pool.query(`
    ALTER TABLE franchise_checklist_items
      ADD COLUMN IF NOT EXISTS pct_complete SMALLINT DEFAULT 0 CHECK (pct_complete BETWEEN 0 AND 100);
  `);
  console.log('pct_complete column added to franchise_checklist_items');

  await pool.end();
  console.log('Migration 141 complete');
})().catch(e => { console.error(e.message); process.exit(1); });
