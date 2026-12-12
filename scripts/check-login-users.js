require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  console.log('── franchise_partners ──');
  const p = await c.query(`SELECT name, email, official_email, is_active, invite_accepted_at IS NOT NULL AS accepted FROM franchise_partners ORDER BY created_at DESC`);
  console.table(p.rows.map(r => ({...r, accepted: r.accepted})));

  console.log('── platform users (franchise_admin/super_admin) ──');
  const u = await c.query(`SELECT name, email, role, is_active, LEFT(password_hash, 10) AS hash FROM users WHERE school_id IS NULL ORDER BY created_at DESC`);
  console.table(u.rows);

  console.log('── school staff (sojs, sample) ──');
  const s = await c.query(`
    SELECT u.name, u.email, u.mobile, u.is_active, r.name AS role
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE u.school_id = (SELECT id FROM schools WHERE subdomain='sojs')
    LIMIT 10`);
  console.table(s.rows);

  console.log('── schools ──');
  const sc = await c.query(`SELECT name, subdomain, status, franchise_id FROM schools`);
  console.table(sc.rows);

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
