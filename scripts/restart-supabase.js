// Restart the Supabase database via their Management API (not Postgres — works even when DB is down)
// You need a Supabase Access Token: https://supabase.com/dashboard/account/tokens
// Usage: node scripts/restart-supabase.js <access_token>
const projectRef = 'pzytctmncgsvzirydpql';
const token = process.argv[2];
if (!token) {
  console.error('Usage: node scripts/restart-supabase.js <supabase_access_token>');
  console.error('Get a token from: https://supabase.com/dashboard/account/tokens');
  process.exit(1);
}

(async () => {
  const https = require('https');
  const data = JSON.stringify({});
  const req = https.request({
    hostname: 'api.supabase.com',
    path: `/v1/projects/${projectRef}/database/query`,
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': data.length }
  }, res => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => console.log('Response:', res.statusCode, body.slice(0, 300)));
  });
  req.on('error', e => console.error('Error:', e.message));
  req.write(data); req.end();

  // The correct endpoint is POST /v1/projects/{ref}/restart
  const req2 = https.request({
    hostname: 'api.supabase.com',
    path: `/v1/projects/${projectRef}/restart`,
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': 2 }
  }, res => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => {
      console.log(`Restart request: ${res.statusCode}`);
      if (res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 204) {
        console.log('Database restart initiated. Wait 60-90 seconds then run: node scripts/test-db-connection.js');
      } else {
        console.log('Response:', body.slice(0, 300));
      }
    });
  });
  req2.on('error', e => console.error('Error:', e.message));
  req2.write('{}'); req2.end();
})();
