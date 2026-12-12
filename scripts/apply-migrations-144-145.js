require('dotenv').config({ path: 'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/.env' });
const fs = require('fs');
const { Pool } = require('d:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/node_modules/pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const files = [
  'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/db/migrations/144_franchise_prospects.sql',
  'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/db/migrations/145_franchise_action_attachments.sql',
];

(async () => {
  for (const f of files) {
    const sql = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
    try {
      await p.query(sql);
      console.log('APPLIED', f.split('/').pop());
    } catch (e) {
      console.log('FAILED', f.split('/').pop(), '-', e.message);
      process.exitCode = 1;
    }
  }
  await p.end();
})();
