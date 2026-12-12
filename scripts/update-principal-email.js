// Script: update principal user email to sushmapavan.20@gmail.com
// Run: node scripts/update-principal-email.js
require('dotenv').config({ path: './apps/api-gateway/.env' });
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function main() {
  // Find users with role = principal
  const roles = await pool.query(`SELECT id, name FROM roles WHERE name ILIKE '%principal%'`);
  console.log('Principal roles:', roles.rows);

  const principals = await pool.query(
    `SELECT u.id, u.name, u.mobile, u.email, r.name as role
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE r.name ILIKE '%principal%'`
  );
  console.log('Principal users before update:', principals.rows);

  if (principals.rows.length === 0) {
    console.log('No principal users found');
    await pool.end();
    return;
  }

  // Update all principal users to this email
  // If there's only one principal, update that one
  const result = await pool.query(
    `UPDATE users SET email = $1
     WHERE role_id IN (SELECT id FROM roles WHERE name ILIKE '%principal%')
     RETURNING id, name, mobile, email`,
    ['sushmapavan.20@gmail.com']
  );
  console.log('Updated:', result.rows);
  await pool.end();
}

main().catch(e => { console.error(e); process.exit(1); });
