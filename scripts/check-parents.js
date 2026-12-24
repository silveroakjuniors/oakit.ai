require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // soj parents with linked children
  const r = await c.query(`
    SELECT pu.name, pu.mobile, pu.email,
           pu.password_hash IS NOT NULL AS has_pw,
           STRING_AGG(s.name, ', ') AS children
    FROM parent_users pu
    JOIN parent_student_links psl ON psl.parent_id = pu.id
    JOIN students s ON s.id = psl.student_id
    WHERE pu.school_id = (SELECT id FROM schools WHERE subdomain='soj')
    GROUP BY pu.id, pu.name, pu.mobile, pu.email, pu.password_hash
    LIMIT 10
  `);
  console.table(r.rows);

  // Test one password
  const sample = r.rows.find(x => x.has_pw && x.mobile);
  if (sample) {
    const h = await c.query(`SELECT password_hash FROM parent_users WHERE mobile=$1 AND school_id=(SELECT id FROM schools WHERE subdomain='soj')`, [sample.mobile]);
    const attempts = [sample.mobile, 'aaaaaa', 'Dhwani@4883', '12345678'];
    for (const pw of attempts) {
      const ok = await bcrypt.compare(pw, h.rows[0].password_hash);
      if (ok) { console.log(`MATCH: mobile=${sample.mobile} password="${pw}"`); break; }
    }
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
