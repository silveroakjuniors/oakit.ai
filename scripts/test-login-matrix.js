// Test which school+mobile+password combos actually work
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // sojs school: test common password
  const sojsUsers = await c.query(`
    SELECT u.name, u.mobile, u.password_hash FROM users u
    WHERE u.school_id = (SELECT id FROM schools WHERE subdomain='sojs') AND u.is_active = true
  `);
  for (const u of sojsUsers.rows) {
    const ok = await bcrypt.compare('aaaaaa', u.password_hash);
    if (ok) console.log(`sojs: "${u.name}" (${u.mobile}) accepts "aaaaaa"`);
  }
  const sojCount = await c.query(`SELECT COUNT(*)::int AS n FROM users WHERE school_id=(SELECT id FROM schools WHERE subdomain='soj') AND is_active=true`);
  const sojsCount = await c.query(`SELECT COUNT(*)::int AS n FROM users WHERE school_id=(SELECT id FROM schools WHERE subdomain='sojs') AND is_active=true`);
  console.log(`soj active users: ${sojCount.rows[0].n}, sojs active users: ${sojsCount.rows[0].n}`);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
