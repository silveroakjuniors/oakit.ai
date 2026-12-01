require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const tables = ['franchises','franchise_partners','franchise_projects',
    'franchise_checklist_templates','franchise_checklist_items',
    'franchise_project_documents','franchise_project_comments',
    'franchise_payment_milestones','franchise_project_activity','franchise_vendors'];

  for (const t of tables) {
    const r = await c.query(
      `SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_name=$1`, [t]);
    console.log(r.rows[0].n > 0 ? 'EXISTS' : 'MISSING', '-', t);
  }

  // Check role_id nullable
  const rn = await c.query(
    `SELECT is_nullable FROM information_schema.columns WHERE table_name='users' AND column_name='role_id'`);
  console.log('users.role_id nullable:', rn.rows[0]?.is_nullable);

  // Check checklist templates seeded
  if ((await c.query(`SELECT 1 FROM information_schema.tables WHERE table_name='franchise_checklist_templates'`)).rows.length) {
    const ct = await c.query(`SELECT COUNT(*)::int AS n FROM franchise_checklist_templates`);
    console.log('checklist templates:', ct.rows[0].n);
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
