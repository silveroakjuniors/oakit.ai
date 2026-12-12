// Find tables that CAN be made UNLOGGED (no FK from logged tables to them)
// and that are high-write but regenerable (caches, logs, analytics)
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
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve([]); }});
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

(async () => {
  // Tables that have no other LOGGED tables referencing them via FK (safe to unlog)
  // AND are in our target "regenerable" list
  const candidates = [
    'ai_plan_cache', 'ai_usage_logs', 'parent_notifications',
    'coverage_logs', 'audit_logs', 'teacher_streaks',
    'whatsapp_webhook_events', 'email_notification_log',
    'franchise_project_activity', 'push_subscriptions',
    'textbook_planner_sessions', 'feed_engagements', 'feed_likes',
    'whatsapp_messages', 'whatsapp_conversations',
  ];

  console.log('Checking which tables can safely be made UNLOGGED...\n');

  for (const tbl of candidates) {
    // Check if any LOGGED table has an FK pointing TO this table
    const refs = await query(`
      SELECT tc.table_name AS referencing_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = rc.unique_constraint_name
      WHERE ccu.table_name = '${tbl}'
        AND tc.constraint_type = 'FOREIGN KEY'
      LIMIT 5`);

    // Check if table is already unlogged
    const persistence = await query(`
      SELECT relpersistence FROM pg_class WHERE relname='${tbl}' AND relkind='r'`);

    const isUnlogged = persistence[0]?.relpersistence === 'u';
    const hasRefs = Array.isArray(refs) && refs.length > 0;
    const refNames = hasRefs ? refs.map(r => r.referencing_table).join(', ') : 'none';

    // Write rate
    const writes = await query(`
      SELECT n_tup_ins + n_tup_upd + n_tup_del AS total_writes
      FROM pg_stat_user_tables WHERE relname='${tbl}'`);
    const wCount = writes[0]?.total_writes || 0;

    const status = isUnlogged ? 'ALREADY UNLOGGED' : hasRefs ? `BLOCKED (refs: ${refNames})` : 'CAN UNLOG';
    console.log(`${tbl.padEnd(35)} | ${String(wCount).padStart(8)} writes | ${status}`);
  }
})().catch(e => console.error('ERROR:', e.message));
