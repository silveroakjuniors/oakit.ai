// Test both Supabase pooler modes
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

const base = process.env.DATABASE_URL;

async function tryConnect(name, url) {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  const start = Date.now();
  try {
    await c.connect();
    const r = await c.query('SELECT 1 AS ok');
    console.log(`${name}: OK (${Date.now() - start}ms)`);
    await c.end();
    return true;
  } catch (e) {
    console.log(`${name}: FAILED (${Date.now() - start}ms) — ${e.code || ''} ${e.message.split('\n')[0]}`);
    try { await c.end(); } catch {}
    return false;
  }
}

(async () => {
  const session = base.replace(':6543', ':5432');
  const tx = base.replace(':5432', ':6543');
  await tryConnect('Session pooler (5432)', session);
  await tryConnect('Transaction pooler (6543)', tx);
  // retry session once more
  await new Promise(r => setTimeout(r, 3000));
  await tryConnect('Session pooler retry', session);
})();
