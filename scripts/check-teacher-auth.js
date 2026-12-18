require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // All sojs staff with their auth state
  const r = await c.query(`
    SELECT u.name, u.mobile, u.email,
           u.password_hash IS NOT NULL AS has_password,
           u.force_password_reset, u.is_active,
           r.name AS role
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE u.school_id = (SELECT id FROM schools WHERE subdomain='sojs')
    ORDER BY u.name
  `);
  console.table(r.rows);

  // Test bcrypt compare for a few common passwords against Sush's hash
  const sush = await c.query(`
    SELECT u.name, u.password_hash FROM users u
    WHERE u.school_id = (SELECT id FROM schools WHERE subdomain='sojs')
      AND u.mobile = '9008166243' AND u.password_hash IS NOT NULL
  `);
  if (sush.rows[0]) {
    const attempts = ['Dhwani@4883', '9008166243', 'Admin@1234', 'Password@123', 'Soj@Franchise2026', '12345678'];
    for (const pw of attempts) {
      const ok = await bcrypt.compare(pw, sush.rows[0].password_hash);
      console.log(`Sush + "${pw}": ${ok ? 'MATCH' : 'no'}`);
    }
  } else {
    console.log('Sush (9008166243): NO password hash or user missing');
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
