// Creates the Silver Oak Juniors franchise_admin login user and links schools
// Run: node scripts/create-franchise-admin.js
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const EMAIL = 'admin@silveroakjuniors.in';
const MOBILE = '9000000000';
const PASSWORD = process.argv[2] || 'Soj@Franchise2026';
const SCHOOL_SUBDOMAINS = ['sojs', 'soj'];

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Find or create the franchise
  let f = await c.query(`SELECT id, name FROM franchises ORDER BY created_at LIMIT 1`);
  if (f.rows.length === 0) {
    const created = await c.query(
      `INSERT INTO franchises (name) VALUES ('Silver Oak Juniors') RETURNING id, name`);
    f = created;
    console.log('Created franchise:', f.rows[0].name);
  } else {
    console.log('Using existing franchise:', f.rows[0].name, f.rows[0].id);
  }
  const franchiseId = f.rows[0].id;

  // Link schools to the franchise
  for (const sub of SCHOOL_SUBDOMAINS) {
    const r = await c.query(
      `UPDATE schools SET franchise_id = $1 WHERE subdomain = $2 AND franchise_id IS NULL RETURNING name`,
      [franchiseId, sub]);
    console.log(r.rows.length ? `Linked school: ${r.rows[0].name} (${sub})` : `School ${sub}: already linked or not found`);
  }

  // Create the franchise_admin user (idempotent)
  const hash = await bcrypt.hash(PASSWORD, 12);
  const u = await c.query(
    `INSERT INTO users (school_id, franchise_id, role, role_id, name, email, mobile, password_hash, is_active, force_password_reset)
     VALUES (NULL, $1, 'franchise_admin', NULL, 'Silver Oak Juniors', $2, $3, $4, true, false)
     ON CONFLICT (email) DO UPDATE SET
       franchise_id = EXCLUDED.franchise_id,
       role = 'franchise_admin',
       password_hash = EXCLUDED.password_hash,
       is_active = true,
       force_password_reset = false
     RETURNING id, email, role`,
    [franchiseId, EMAIL, MOBILE, hash]);

  console.log('Franchise admin user ready:', u.rows[0].email);
  console.log('---');
  console.log('LOGIN DETAILS:');
  console.log('  URL:     http://localhost:3000/login?superadmin=1');
  console.log('  Mobile/Email field:', EMAIL, ' (or mobile', MOBILE + ')');
  console.log('  Password:', PASSWORD);
  console.log('  After login you land on /franchise-admin');

  await c.end();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
