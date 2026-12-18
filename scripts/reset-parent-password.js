// Set a known password on a parent account for testing
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const mobile = process.argv[2] || '8073427315'; // Joseph C
const password = process.argv[3] || 'Test@1234';

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const hash = await bcrypt.hash(password, 12);
  const r = await c.query(
    `UPDATE parent_users SET password_hash=$1, force_password_reset=false
     WHERE mobile=$2 AND school_id=(SELECT id FROM schools WHERE subdomain='soj')
     RETURNING name`,
    [hash, mobile]
  );
  if (r.rows.length) {
    console.log(`Password set for "${r.rows[0].name}" (${mobile})`);
    console.log(`LOGIN: school=soj  mobile=${mobile}  password=${password}`);
  } else {
    console.log('Parent not found with mobile', mobile);
  }
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
