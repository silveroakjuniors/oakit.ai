// Check active database connections
// Run this to see how many connections are open and from where
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
  await c.connect();

  // Total connections by state
  const summary = await c.query(`
    SELECT state, COUNT(*) AS count
    FROM pg_stat_activity
    WHERE datname = current_database()
    GROUP BY state
    ORDER BY count DESC`);
  console.log('\n── Connection summary ──────────────────────────────');
  console.table(summary.rows);

  // Connections by application / client address
  const byApp = await c.query(`
    SELECT
      COALESCE(application_name, 'unknown') AS app,
      client_addr::text AS client,
      state,
      COUNT(*) AS count,
      MAX(EXTRACT(EPOCH FROM (now() - state_change)))::int AS oldest_secs
    FROM pg_stat_activity
    WHERE datname = current_database()
    GROUP BY application_name, client_addr, state
    ORDER BY count DESC
    LIMIT 20`);
  console.log('\n── Connections by app / source ─────────────────────');
  console.table(byApp.rows);

  // Max connections allowed
  const maxConn = await c.query(`SHOW max_connections`);
  const usedConn = await c.query(`SELECT COUNT(*) FROM pg_stat_activity`);
  console.log(`\nMax allowed: ${maxConn.rows[0].max_connections}  |  Currently used: ${usedConn.rows[0].count}`);
  console.log('(Supabase free tier: ~15 total. Each backend instance uses up to max pool size)\n');

  await c.end();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
