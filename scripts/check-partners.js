require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query(`
    SELECT fp.id, fp.name, fp.email, fp.official_email, fp.partner_type,
           fp.is_active, fp.invite_sent_at, fp.invite_accepted_at,
           fp.franchise_id, f.name AS franchise_name,
           (SELECT COUNT(*)::int FROM franchise_projects p WHERE p.franchise_partner_id = fp.id) AS project_count
    FROM franchise_partners fp
    LEFT JOIN franchises f ON f.id = fp.franchise_id
    ORDER BY fp.created_at DESC`);
  console.log(JSON.stringify(r.rows, null, 2));
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
