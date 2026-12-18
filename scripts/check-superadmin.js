require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const r = await c.query(`SELECT id, name, email, mobile, role, is_active, password_hash IS NOT NULL AS has_pw FROM users WHERE role = 'super_admin'`);
  console.table(r.rows.map(x => ({ id: x.id.substring(0,8), name: x.name, email: x.email, mobile: x.mobile, role: x.role, active: x.is_active, has_pw: x.has_pw })));

  // Test common passwords
  for (const row of r.rows) {
    if (!row.has_pw) { console.log(`${row.name}: NO PASSWORD SET`); continue; }
    const h = await c.query(`SELECT password_hash FROM users WHERE id=$1`, [row.id]);
    const attempts = ['Admin@1234', 'Dhwani@4883', '9000000000', 'oakit@123', 'SuperAdmin@1', '12345678'];
    let found = false;
    for (const pw of attempts) {
      if (await bcrypt.compare(pw, h.rows[0].password_hash)) {
        console.log(`MATCH: ${row.email || row.mobile} password="${pw}"`);
        found = true; break;
      }
    }
    if (!found) console.log(`${row.name}: password not in common list — needs reset`);
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
