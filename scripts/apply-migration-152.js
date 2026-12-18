const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });
(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '../db/migrations/152_transport_trip_start_point.sql'), 'utf8');
  await pool.query(sql);
  console.log('Migration 152 applied: transport_trips start coordinates');
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
