require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query(`SELECT column_name FROM information_schema.columns WHERE table_name='parent_users' ORDER BY column_name`);
  console.log(r.rows.map(x => x.column_name).join(', '));
  // Also show a few parents
  const p = await c.query(`SELECT name, mobile, is_active FROM parent_users WHERE school_id=(SELECT id FROM schools WHERE subdomain='soj') LIMIT 8`);
  console.table(p.rows);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
