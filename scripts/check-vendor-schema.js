const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });
(async () => {
  const r = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS def
     FROM pg_constraint
     WHERE conname = 'franchise_vendors_category_check'`
  );
  console.log('category CHECK:', r.rows[0]?.def);

  const cols = await pool.query(
    `SELECT column_name, data_type, column_default
     FROM information_schema.columns
     WHERE table_name = 'franchise_vendors'
     ORDER BY ordinal_position`
  );
  console.log('\nCOLUMNS:');
  cols.rows.forEach(c => console.log(` ${c.column_name} (${c.data_type})`));
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
