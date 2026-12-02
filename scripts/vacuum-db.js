// Run VACUUM ANALYZE on all tables to reclaim dead tuples and reduce WAL pressure
// Safe to run while app is live — VACUUM doesn't lock tables (VACUUM FULL does, skip that)
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  console.log('Running VACUUM ANALYZE on all tables...');
  
  // Get all tables
  const tables = await c.query(`
    SELECT schemaname || '.' || tablename AS full_table
    FROM pg_tables
    WHERE schemaname NOT IN ('pg_catalog','information_schema')
    ORDER BY tablename`);
  
  for (const { full_table } of tables.rows) {
    try {
      process.stdout.write(`  VACUUM ${full_table}... `);
      await c.query(`VACUUM ANALYZE ${full_table}`);
      console.log('done');
    } catch (e) {
      console.log(`skipped (${e.message.substring(0, 60)})`);
    }
  }

  // After vacuum, check WAL and dead tuples
  const wal = await c.query("SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), '0/0')) AS total_wal");
  console.log('\nWAL generated:', wal.rows[0].total_wal);

  const dead = await c.query(`
    SELECT relname, n_dead_tup, n_live_tup, last_autovacuum, last_autoanalyze
    FROM pg_stat_user_tables WHERE n_dead_tup > 0 ORDER BY n_dead_tup DESC LIMIT 10`);
  if (dead.rows.length) {
    console.log('\nRemaining dead tuples:');
    console.table(dead.rows);
  } else {
    console.log('\nNo dead tuples — VACUUM complete');
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
