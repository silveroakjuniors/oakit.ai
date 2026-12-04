require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const r = await c.query(`SELECT id, name, email, mobile, role, school_id, franchise_id, is_active, password_hash IS NOT NULL AS has_pw FROM users WHERE mobile = '9000000000' OR mobile LIKE '%9000000000%'`);
  console.table(r.rows.map(x => ({ id: x.id.substring(0,8), name: x.name, email: x.email, mobile: x.mobile, role: x.role, has_school: !!x.school_id, has_franchise: !!x.franchise_id, active: x.is_active, has_pw: x.has_pw })));

  for (const row of r.rows.filter(x => x.has_pw)) {
    const h = await c.query(`SELECT password_hash FROM users WHERE id=$1`, [row.id]);
    for (const pw of ['Admin@1234','Dhwani@4883','Soj@Franchise2026','9000000000','oakit123']) {
      if (await bcrypt.compare(pw, h.rows[0].password_hash)) {
        console.log(`MATCH: ${row.name} (${row.mobile}) password="${pw}"  role=${row.role}`);
        break;
      }
    }
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
