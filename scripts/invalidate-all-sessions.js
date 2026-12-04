// Flush all active sessions from Redis — everyone gets logged out on next request
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });

(async () => {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token || token === 'your_token_here') {
    console.log('Upstash REST not configured — flushing via local Redis');
    // Fall back to local redis
    const { createClient } = require('redis');
    const client = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
    await client.connect();
    const keys = await client.keys('session:*');
    if (keys.length === 0) { console.log('No active sessions found in local Redis.'); await client.quit(); return; }
    await client.del(keys);
    console.log(`Deleted ${keys.length} session(s) from local Redis. All users will need to log in again.`);
    await client.quit();
    return;
  }

  // Upstash REST API
  const scan = await fetch(`${url}/scan/0/match/session:*/count/1000`, {
    headers: { Authorization: `Bearer ${token}` }
  }).then(r => r.json());

  const keys = scan[1] || [];
  if (keys.length === 0) { console.log('No active sessions found in Upstash.'); return; }

  for (const key of keys) {
    await fetch(`${url}/del/${key}`, { headers: { Authorization: `Bearer ${token}` } });
  }
  console.log(`Deleted ${keys.length} session(s) from Upstash. All users will need to log in again.`);
})().catch(e => { console.error(e.message); process.exit(1); });
