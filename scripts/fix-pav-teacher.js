// Fix teacher account(s) with an email in the mobile field and no password.
// Sets mobile + password on the broken account in whichever school it lives.
// Usage: node scripts/fix-pav-teacher.js <school_code> <mobile> <password>
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const [schoolCode, mobile, password] = process.argv.slice(2);

if (!schoolCode || !mobile || !password) {
  console.error('Usage: node scripts/fix-pav-teacher.js <school_code> <mobile> <password>');
  process.exit(1);
}
if (!/^\d{10}$/.test(mobile)) { console.error('Mobile must be 10 digits'); process.exit(1); }
if (password.length < 6) { console.error('Password must be at least 6 characters'); process.exit(1); }

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const school = await c.query(`SELECT id, name, subdomain FROM schools WHERE subdomain = $1`, [schoolCode]);
  if (school.rows.length === 0) { console.error(`School "${schoolCode}" not found`); process.exit(1); }
  const schoolId = school.rows[0].id;
  console.log(`School: ${school.rows[0].name} (${schoolCode})`);

  // Mobile clash check in this school
  const clash = await c.query(
    `SELECT name FROM users WHERE school_id = $1 AND mobile = $2`, [schoolId, mobile]);
  if (clash.rows.length > 0) {
    console.error(`Mobile ${mobile} already used by ${clash.rows[0].name} in this school.`);
    process.exit(1);
  }

  // Broken accounts: email in mobile field, or no password
  const broken = await c.query(
    `SELECT id, name, mobile, password_hash IS NOT NULL AS has_password
     FROM users
     WHERE school_id = $1
       AND (mobile LIKE '%@%' OR password_hash IS NULL)`,
    [schoolId]
  );

  if (broken.rows.length === 0) {
    console.log('No broken accounts in this school. Existing users all have passwords and valid mobiles.');
    await c.end(); return;
  }

  console.log('Broken accounts:', JSON.stringify(broken.rows, null, 2));

  const hash = await bcrypt.hash(password, 12);
  for (const row of broken.rows) {
    await c.query(
      `UPDATE users SET mobile = $1, password_hash = $2, force_password_reset = false
       WHERE id = $3`,
      [mobile, hash, row.id]
    );
    console.log(`Fixed "${row.name}": mobile=${mobile}, password set.`);
    console.log(`LOGIN: school=${schoolCode}, mobile=${mobile}, password=${password}`);
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
