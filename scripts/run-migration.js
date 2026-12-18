// Run a SQL migration file against DATABASE_URL
// Usage: node scripts/run-migration.js db/migrations/131_franchise_signoff_inputs.sql
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

(async () => {
  const file = process.argv[2];
  if (!file) { console.error('Usage: node scripts/run-migration.js <sql-file>'); process.exit(1); }
  const sql = fs.readFileSync(path.resolve(file), 'utf8');

  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(sql);
    await c.query('COMMIT');
    console.log('Migration applied:', file);
  } catch (e) {
    await c.query('ROLLBACK');
    console.error('FAILED:', e.message);
    process.exit(1);
  } finally {
    await c.end();
  }
})();
