require('dotenv').config({ path: './apps/api-gateway/.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function main() {
  // Search in users
  const u = await pool.query("SELECT id, name, mobile, email, 'users' as tbl FROM users WHERE email = 'sushmapavan.20@gmail.com'");
  console.log('In users:', u.rows);

  // Search in parent_users
  try {
    const p = await pool.query("SELECT id, name, mobile, email, 'parent_users' as tbl FROM parent_users WHERE email = 'sushmapavan.20@gmail.com'");
    console.log('In parent_users:', p.rows);
  } catch(e) { console.log('parent_users check:', e.message); }

  // Also check what email Sushma Pavan currently has
  const sp = await pool.query("SELECT id, name, mobile, email FROM users WHERE mobile = '9008166243'");
  console.log('Sushma Pavan (9008166243):', sp.rows);

  await pool.end();
}
main().catch(e => { console.error(e.message); process.exit(1); });
