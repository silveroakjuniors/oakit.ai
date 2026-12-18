const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
(async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS circulars (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      created_by UUID REFERENCES users(id),
      title TEXT NOT NULL,
      body_html TEXT NOT NULL,
      audience_classes UUID[] NOT NULL DEFAULT '{}',
      audience_teachers UUID[] NOT NULL DEFAULT '{}',
      also_email BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS circular_reads (
      circular_id UUID NOT NULL REFERENCES circulars(id) ON DELETE CASCADE,
      user_id UUID NOT NULL,
      read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (circular_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_circulars_school ON circulars(school_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_circular_reads_user ON circular_reads(user_id);
  `);
  console.log('Migration 139 applied: circulars + circular_reads tables created');
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
