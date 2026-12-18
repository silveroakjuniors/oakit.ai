require('dotenv').config({ path: 'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/.env' });
const { Pool } = require('d:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/node_modules/pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  await p.query(`ALTER TABLE franchise_vendors ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;`);
  console.log('Applied migration 146');
  await p.end();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
