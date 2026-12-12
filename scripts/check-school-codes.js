require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query(`SELECT name, subdomain, school_code, status FROM schools`);
  console.table(r.rows);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
