require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Find an active soj parent who has a password, with linked child
  const r = await c.query(`
    SELECT pu.name, pu.mobile, pu.email, pu.father_email, pu.mother_email,
           STRING_AGG(s.name, ', ') AS children
    FROM parent_users pu
    JOIN parent_student_links psl ON psl.parent_id = pu.id
    JOIN students s ON s.id = psl.student_id
    WHERE pu.school_id = (SELECT id FROM schools WHERE subdomain='soj')
      AND pu.is_active = true
      AND pu.password_hash IS NOT NULL
    GROUP BY pu.id, pu.name, pu.mobile, pu.email, pu.father_email, pu.mother_email
    LIMIT 15
  `);

  console.table(r.rows.map(x => ({
    name: x.name, mobile: x.mobile, children: x.children,
    has_email: !!(x.email || x.father_email || x.mother_email)
  })));

  // Test password for the first one
  const sample = r.rows[0];
  const h = await c.query(`SELECT password_hash FROM parent_users WHERE mobile=$1 AND school_id=(SELECT id FROM schools WHERE subdomain='soj')`, [sample.mobile]);
  const attempts = [sample.mobile, 'aaaaaa', '12345678', 'Dhwani@4883', 'parent123'];
  for (const pw of attempts) {
    const ok = await bcrypt.compare(pw, h.rows[0].password_hash);
    if (ok) {
      console.log(`\nLOGIN: school=soj  mobile=${sample.mobile}  password="${pw}"`);
      console.log(`Child: ${sample.children}`);
      break;
    }
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
