// Try pooler hosts across regions to find where the tenant lives
const { Client } = require('pg');

const REGIONS = [
  'ap-southeast-1','ap-southeast-2','ap-northeast-1','ap-northeast-2',
  'eu-central-1','eu-west-1','eu-west-2','eu-west-3',
  'us-east-1','us-east-2','us-west-1','us-west-2',
  'ca-central-1','sa-east-1',
];
const CLUSTERS = ['aws-0', 'aws-1'];

(async () => {
  const PASSWORD = 'Dhwani@4883';
  for (const region of REGIONS) {
    for (const cluster of CLUSTERS) {
      const host = `${cluster}-${region}.pooler.supabase.com`;
      const url = `postgresql://postgres.pzytctmncgsvzirydpql:${encodeURIComponent(PASSWORD)}@${host}:5432/postgres`;
      try {
        const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
        await c.connect();
        console.log('*** FOUND ***', host);
        await c.end();
        process.exit(0);
      } catch (e) {
        const msg = e.message.split('\n')[0];
        // Only print interesting failures (not generic timeouts)
        if (!/ETIMEDOUT|ENOTFOUND.*pooler|getaddrinfo/i.test(e.message)) {
          console.log(host, '→', e.code, msg);
        }
      }
    }
  }
  console.log('No pooler accepted the tenant in any region.');
})();
