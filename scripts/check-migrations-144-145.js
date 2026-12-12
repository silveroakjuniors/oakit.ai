require('dotenv').config({ path: 'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/.env' });
const { Pool } = require('d:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/ai-service/api-gateway/node_modules/pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  const a = await p.query(
    "SELECT to_regclass('franchise_prospects') IS NOT NULL AS prospect, to_regclass('franchise_prospect_activity') IS NOT NULL AS activity"
  );
  const b = await p.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name='franchise_project_documents' AND column_name IN ('action_id','creative_request_id')"
  );
  console.log(JSON.stringify({
    prospects_table: a.rows[0].prospect,
    activity_table: a.rows[0].activity,
    doc_cols: b.rows.map(r => r.column_name),
  }));
  await p.end();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
