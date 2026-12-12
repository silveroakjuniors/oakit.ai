// Quick DB connectivity + auth test
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

const url = process.env.DATABASE_URL;
console.log('DATABASE_URL host:', url.replace(/:[^:@/]*@/, ':****@'));

(async () => {
  try {
    const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
    await c.connect();
    const r = await c.query('SELECT current_user, now() AS ts');
    console.log('CONNECTED as:', r.rows[0].current_user, 'at', r.rows[0].ts);
    await c.end();
  } catch (e) {
    console.error('FAILED:', e.code, e.message);
    process.exit(1);
  }
})();
