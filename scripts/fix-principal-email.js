require('dotenv').config({ path: './apps/api-gateway/.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function main() {
  // Check who already has this email
  const existing = await pool.query(
    "SELECT id, name, mobile, email FROM users WHERE email = 'sushmapavan.20@gmail.com'"
  );
  console.log('User(s) already with this email:', existing.rows);

  // The real Sushma Pavan is mobile 9008166243 — update only her
  // First clear the email from whoever has it (if it's a different user)
  for (const row of existing.rows) {
    if (row.mobile !== '9008166243') {
      await pool.query("UPDATE users SET email = NULL WHERE id = $1", [row.id]);
      console.log('Cleared email from:', row.name, row.mobile);
    }
  }

  // Now set for the correct principal
  const result = await pool.query(
    "UPDATE users SET email = 'sushmapavan.20@gmail.com' WHERE mobile = '9008166243' RETURNING id, name, mobile, email",
  );
  console.log('Updated principal email:', result.rows);
  await pool.end();
}

main().catch(e => { console.error(e.message); process.exit(1); });
