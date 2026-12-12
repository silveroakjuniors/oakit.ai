require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const r = await c.query(`
    SELECT u.name, u.mobile, u.role, u.is_active,
           u.password_hash IS NOT NULL AS has_password,
           u.force_password_reset
    FROM users u
    WHERE u.school_id = (SELECT id FROM schools WHERE subdomain='soj')
    ORDER BY u.name
  `);
  console.table(r.rows);

  // Test the stated password against every account
  for (const row of r.rows) {
    if (!row.has_password) continue;
    const h = await c.query(`SELECT password_hash FROM users WHERE mobile=$1 AND school_id=(SELECT id FROM schools WHERE subdomain='soj')`, [row.mobile]);
    const ok = await bcrypt.compare('aaaaaa', h.rows[0].password_hash);
    if (ok) console.log(`MATCH: "${row.name}" (mobile ${row.mobile}) has password "aaaaaa"`);
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
