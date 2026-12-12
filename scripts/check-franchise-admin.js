require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Franchises
  const f = await c.query(`SELECT id, name FROM franchises ORDER BY created_at`);
  console.log('Franchises:', JSON.stringify(f.rows));

  // franchise_admin users
  const u = await c.query(
    `SELECT id, name, email, mobile, is_active, franchise_id
     FROM users WHERE role = 'franchise_admin'`);
  console.log('franchise_admin users:', JSON.stringify(u.rows, null, 2));

  // Schools linked to franchise
  const s = await c.query(
    `SELECT name, subdomain, franchise_id FROM schools ORDER BY name`);
  console.log('Schools:', JSON.stringify(s.rows, null, 2));

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
