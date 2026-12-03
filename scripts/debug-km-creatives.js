const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

(async () => {
  const KM_PROJECT = 'a2b18dc8-0f0c-40ac-b0fb-ed7f59011b71';

  // 1. What creatives does the franchise admin GET endpoint return for this project?
  const c = await pool.query(
    `SELECT cr.id, cr.title, cr.creative_type, cr.status, cr.project_id,
            cr.partner_id, fp2.name AS partner_name
     FROM franchise_creative_requests cr
     LEFT JOIN franchise_partners fp2 ON fp2.id = cr.partner_id
     WHERE cr.project_id = $1`,
    [KM_PROJECT]
  );
  console.log('Creatives for KM project:', JSON.stringify(c.rows, null, 2));

  // 2. What does the franchise project GET endpoint query for creatives?
  // The franchise admin project page calls GET /api/v1/franchise/creatives?project_id=...
  const c2 = await pool.query(
    `SELECT cr.id, cr.title, cr.project_id FROM franchise_creative_requests cr WHERE cr.project_id = $1`,
    [KM_PROJECT]
  );
  console.log('\nDirect query:', c2.rows.length, 'creatives');

  // 3. All creatives across all projects
  const all = await pool.query(
    `SELECT cr.title, cr.project_id, fp.name AS project_name
     FROM franchise_creative_requests cr
     JOIN franchise_projects fp ON fp.id = cr.project_id`
  );
  console.log('\nAll creatives:', JSON.stringify(all.rows, null, 2));

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
