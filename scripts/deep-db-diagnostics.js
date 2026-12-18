// Deep diagnostics — run while DB is healthy to establish baseline
// and identify what causes the unhealthy state
const token = process.argv[2] || process.env.SUPABASE_ACCESS_TOKEN;
const projectRef = 'pzytctmncgsvzirydpql';
const https = require('https');

function query(sql) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ query: sql });
    const req = https.request({
      hostname: 'api.supabase.com',
      path: `/v1/projects/${projectRef}/database/query`,
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch { resolve({ raw: d.substring(0, 500) }); }
      });
    });
    req.on('error', reject);
    req.write(body); req.end();
  });
}

(async () => {
  console.log('=== DEEP DB DIAGNOSTICS ===', new Date().toISOString());

  // 1. Database size and usage
  const size = await query("SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size, current_database() AS db_name");
  console.log('\n[DB Size]', JSON.stringify(size));

  // 2. All connections grouped
  const conns = await query(`
    SELECT state, COUNT(*) cnt,
      COALESCE(application_name,'unknown') app,
      MAX(EXTRACT(EPOCH FROM (now()-state_change)))::int max_idle_secs
    FROM pg_stat_activity
    WHERE datname = current_database()
    GROUP BY state, application_name
    ORDER BY cnt DESC`);
  console.log('\n[Connections]', JSON.stringify(conns, null, 2));

  // 3. Max connections setting
  const maxConn = await query("SELECT current_setting('max_connections') AS max_conn");
  const totalConn = await query("SELECT COUNT(*) AS total FROM pg_stat_activity");
  console.log('\n[Limits] max_connections:', JSON.stringify(maxConn), '| total active:', JSON.stringify(totalConn));

  // 4. Check for long-running transactions (these block and can cause OOM)
  const longTx = await query(`
    SELECT pid, application_name, state,
      EXTRACT(EPOCH FROM (now()-xact_start))::int AS tx_secs,
      EXTRACT(EPOCH FROM (now()-query_start))::int AS query_secs,
      left(query,100) AS query
    FROM pg_stat_activity
    WHERE xact_start IS NOT NULL AND datname = current_database()
    ORDER BY tx_secs DESC LIMIT 10`);
  console.log('\n[Long transactions]', JSON.stringify(longTx, null, 2));

  // 5. Table bloat — dead tuples causing vacuum issues
  const bloat = await query(`
    SELECT relname AS table_name, n_dead_tup AS dead_rows, n_live_tup AS live_rows,
      last_autovacuum::text, last_autoanalyze::text
    FROM pg_stat_user_tables
    ORDER BY n_dead_tup DESC LIMIT 10`);
  console.log('\n[Table bloat / vacuum]', JSON.stringify(bloat, null, 2));

  // 6. Check for Supabase's pg_cron jobs that could be problematic
  const cron = await query("SELECT jobname, schedule, command, jobid FROM cron.job LIMIT 10");
  console.log('\n[Scheduled jobs]', JSON.stringify(cron));

  // 7. Check WAL / replication lag (can indicate disk pressure)
  const wal = await query("SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), '0/0')) AS wal_generated");
  console.log('\n[WAL]', JSON.stringify(wal));

  // 8. Check for IDLE IN TRANSACTION connections specifically
  const idleInTx = await query(`
    SELECT pid, application_name, client_addr::text,
      EXTRACT(EPOCH FROM (now()-state_change))::int AS idle_tx_secs,
      left(query,80) AS last_query
    FROM pg_stat_activity
    WHERE state = 'idle in transaction' AND datname = current_database()
    ORDER BY idle_tx_secs DESC`);
  console.log('\n[IDLE IN TRANSACTION - these are dangerous]', JSON.stringify(idleInTx));

  // 9. Extensions that could cause issues
  const ext = await query("SELECT extname, extversion FROM pg_extension ORDER BY extname");
  console.log('\n[Extensions]', JSON.stringify(ext));

  console.log('\n=== END DIAGNOSTICS ===');
})().catch(e => console.error('ERROR:', e.message));
