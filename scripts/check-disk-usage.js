// Check actual disk usage and what's consuming space
const token = process.env.SUPABASE_ACCESS_TOKEN;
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
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve([{ raw: d.substring(0, 300) }]); }});
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

(async () => {
  // 1. Supabase usage API
  const usageResp = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.supabase.com',
      path: `/v1/projects/${projectRef}/usage`,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(d)); });
    req.on('error', reject); req.end();
  });
  console.log('\n[Supabase Usage Metrics]');
  try {
    const usage = JSON.parse(usageResp);
    console.log(JSON.stringify(usage, null, 2).substring(0, 2000));
  } catch { console.log(usageResp.substring(0, 500)); }

  // 2. Largest tables by disk
  const sizes = await query(`
    SELECT relname AS table_name,
      pg_size_pretty(pg_total_relation_size(oid)) AS total_size,
      pg_size_pretty(pg_relation_size(oid)) AS data_size,
      pg_size_pretty(pg_total_relation_size(oid) - pg_relation_size(oid)) AS index_size
    FROM pg_class
    WHERE relkind = 'r' AND relnamespace NOT IN (SELECT oid FROM pg_namespace WHERE nspname IN ('pg_catalog','information_schema'))
    ORDER BY pg_total_relation_size(oid) DESC LIMIT 15`);
  console.log('\n[Largest Tables]');
  sizes.forEach(r => console.log(`  ${r.table_name}: total=${r.total_size} data=${r.data_size} index=${r.index_size}`));

  // 3. Total DB size
  const dbSize = await query("SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size");
  console.log('\n[Total DB size]', dbSize[0]?.db_size);

  // 4. Check if pgvector index is huge
  const vectorIdx = await query(`
    SELECT indexrelname, pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
    FROM pg_stat_user_indexes
    WHERE indexrelname LIKE '%vector%' OR indexrelname LIKE '%embed%' OR indexrelname LIKE '%chunk%'
    ORDER BY pg_relation_size(indexrelid) DESC`);
  console.log('\n[Vector indexes]', JSON.stringify(vectorIdx));

  // 5. Check if there's a disk pressure metric
  const metrics = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.supabase.com',
      path: `/v1/projects/${projectRef}/metrics?interval=1m`,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(d)); });
    req.on('error', reject); req.end();
  });
  console.log('\n[Recent metrics (last entry)]');
  try {
    const m = JSON.parse(metrics);
    if (Array.isArray(m) && m.length > 0) {
      const last = m[m.length - 1];
      console.log(JSON.stringify(last).substring(0, 500));
    } else { console.log(metrics.substring(0, 500)); }
  } catch { console.log(metrics.substring(0, 500)); }
})().catch(e => console.error('ERROR:', e.message));
