const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });
(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '../db/migrations/153_transport_fees.sql'), 'utf8');
  await pool.query(sql);
  console.log('Migration 153 applied: transport fee plans and charges');
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
