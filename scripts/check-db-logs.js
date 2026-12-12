// Query Supabase's database directly via their Management API
// to see what's happening when it goes unhealthy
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
      res.on('end', () => resolve({ status: res.statusCode, data: d }));
    });
    req.on('error', reject);
    req.write(body); req.end();
  });
}

(async () => {
  // 1. Check project status
  const statusResp = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.supabase.com', path: `/v1/projects/${projectRef}`, method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(d)); });
    req.on('error', reject); req.end();
  });
  const proj = JSON.parse(statusResp);
  console.log(`\nProject status: ${proj.status}`);

  // 2. Active connections
  const r1 = await query('SELECT state, COUNT(*) cnt FROM pg_stat_activity WHERE datname=current_database() GROUP BY state');
  console.log('\nConnections:'); console.log(r1.data);

  // 3. Long running queries
  const r2 = await query("SELECT pid, left(application_name,30) app, state, EXTRACT(EPOCH FROM (now()-query_start))::int secs, left(query,100) q FROM pg_stat_activity WHERE datname=current_database() AND state!='idle' ORDER BY secs DESC LIMIT 10");
  console.log('\nActive queries:'); console.log(r2.data.substring(0, 1000));

  // 4. Database size
  const r3 = await query("SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size");
  console.log('\nDB size:', r3.data);

  // 5. Check for bloat — autovacuum running?
  const r4 = await query("SELECT schemaname, tablename, n_dead_tup, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 5");
  console.log('\nTop tables by dead tuples:', r4.data.substring(0, 500));
})().catch(e => console.error(e.message));
