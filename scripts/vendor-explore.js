const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

(async () => {
  // distinct owner values in templates
  const o = await pool.query(`SELECT DISTINCT owner FROM franchise_checklist_templates`);
  console.log('OWNERS:', o.rows.map(r => r.owner).join(', '));

  // sample template rows (first 3)
  const s = await pool.query(
    `SELECT category, sort_category, title, owner, is_required, signoff_required, input_required
     FROM franchise_checklist_templates ORDER BY sort_order LIMIT 3`);
  console.log('SAMPLE TEMPLATES:', JSON.stringify(s.rows, null, 2));

  // checklist items columns
  const ci = await pool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name='franchise_checklist_items' ORDER BY ordinal_position`);
  console.log('ITEM COLS:', ci.rows.map(r => r.column_name).join(', '));

  // count templates
  const cnt = await pool.query(`SELECT COUNT(*)::int AS n FROM franchise_checklist_templates`);
  console.log('TEMPLATE COUNT:', cnt.rows[0].n);

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
