// Monitor Supabase DB health and auto-restart when unhealthy
// Run: node scripts/monitor-db.js
// Checks every 2 minutes and restarts automatically if unhealthy
const token = process.argv[2] || process.env.SUPABASE_ACCESS_TOKEN;
const projectRef = 'pzytctmncgsvzirydpql';
const https = require('https');
let restartCount = 0;

function getStatus() {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.supabase.com', path: `/v1/projects/${projectRef}`, method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve(JSON.parse(d).status); } catch { resolve('UNKNOWN'); }}); });
    req.on('error', () => resolve('UNKNOWN')); req.end();
  });
}

function restart() {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.supabase.com', path: `/v1/projects/${projectRef}/restart`, method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': 2 },
    }, res => { res.on('data', () => {}); res.on('end', resolve); });
    req.on('error', reject); req.write('{}'); req.end();
  });
}

async function check() {
  const status = await getStatus();
  const ts = new Date().toISOString().replace('T', ' ').substring(0, 19);
  
  if (status === 'ACTIVE_HEALTHY') {
    process.stdout.write(`\r${ts} ✓ Healthy  (restarts so far: ${restartCount})    `);
  } else if (status === 'RESTARTING') {
    process.stdout.write(`\r${ts} ↻ Restarting...                                  `);
  } else {
    console.log(`\n${ts} ⚠ STATUS: ${status} — triggering restart`);
    await restart();
    restartCount++;
    console.log(`${ts} Restart #${restartCount} triggered`);
  }
}

console.log('DB Monitor started. Checking every 2 minutes. Ctrl+C to stop.');
check();
setInterval(check, 2 * 60 * 1000);
