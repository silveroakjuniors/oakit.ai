// Restart all Supabase services (PostgREST, Auth, etc.) via Management API
const projectRef = 'pzytctmncgsvzirydpql';
const token = process.argv[2];
if (!token) { console.error('Usage: node scripts/restart-supabase-services.js <token>'); process.exit(1); }

const https = require('https');

function apiCall(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const req = https.request({
      hostname: 'api.supabase.com',
      path,
      method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    }, res => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  console.log('Attempting to restart all services...');

  // 1. Restart the entire project (restarts PostgREST, Auth, etc.)
  const r = await apiCall('POST', `/v1/projects/${projectRef}/restart`, {});
  console.log(`Project restart: ${r.status} ${r.body.slice(0, 200)}`);

  if (r.status === 200 || r.status === 201 || r.status === 204) {
    console.log('\nAll services restarting. Wait 2 minutes then test:');
    console.log('  node scripts/test-db-connection.js');
    console.log('\nIf PostgREST is still unhealthy after 2 minutes, run again.');
  } else {
    console.log('\nTrying individual service restarts...');
    // Try restarting PostgREST specifically
    const r2 = await apiCall('POST', `/v1/projects/${projectRef}/services/postgrest/restart`, {});
    console.log(`PostgREST restart: ${r2.status} ${r2.body.slice(0, 200)}`);
    const r3 = await apiCall('POST', `/v1/projects/${projectRef}/services/gotrue/restart`, {});
    console.log(`Auth (GoTrue) restart: ${r3.status} ${r3.body.slice(0, 200)}`);
  }
})();
