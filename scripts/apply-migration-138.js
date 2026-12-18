const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
(async () => {
  // Check if column exists
  const exists = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'school_settings' AND column_name = 'email_auto_send'`
  );
  if (exists.rows.length > 0) {
    console.log('email_auto_send column already exists:', exists.rows[0]);
  } else {
    await pool.query(`ALTER TABLE school_settings ADD COLUMN IF NOT EXISTS email_auto_send BOOLEAN NOT NULL DEFAULT false`);
    console.log('Added email_auto_send column (default false = manual mode)');
  }

  // Also verify the other email columns from migrations 135-137
  const cols = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'school_settings' AND column_name LIKE '%email%' OR table_name = 'school_settings' AND column_name LIKE '%smtp%'
     ORDER BY column_name`
  );
  console.log('\nEmail-related columns on school_settings:', cols.rows.map(r => r.column_name).join(', '));

  const pu = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'parent_users' AND column_name IN ('email','father_email','mother_email','email_notifications_enabled','email_verified')`
  );
  console.log('parent_users email columns:', pu.rows.map(r => r.column_name).join(', '));

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
