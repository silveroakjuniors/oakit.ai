// Creates the onboarding project + checklist for every ACTIVE partner who
// doesn't have one yet (backfill for partners activated before auto-creation).
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const partners = await c.query(`
    SELECT fp.id, fp.franchise_id, fp.name, fp.company_name, fp.city
    FROM franchise_partners fp
    WHERE fp.is_active = true
      AND NOT EXISTS (
        SELECT 1 FROM franchise_projects p
        WHERE p.franchise_partner_id = fp.id AND p.deleted_at IS NULL
      )`);

  if (partners.rows.length === 0) {
    console.log('No active partners missing a project.');
    await c.end();
    return;
  }

  for (const p of partners.rows) {
    try {
      await c.query('BEGIN');
      const proj = await c.query(
        `INSERT INTO franchise_projects
           (franchise_id, franchise_partner_id, name, description, city, status, priority)
         VALUES ($1,$2,$3,$4,$5,'active','high') RETURNING id`,
        [p.franchise_id, p.id,
         `Franchise Onboarding - ${p.company_name || p.name}`,
         'Auto-created on partner account activation. Contains the standard Silver Oak Juniors onboarding checklist.',
         p.city || null]);
      const projectId = proj.rows[0].id;

      const templates = await c.query(
        `SELECT * FROM franchise_checklist_templates
         WHERE franchise_id IS NULL OR franchise_id = $1
         ORDER BY sort_category, sort_order`, [p.franchise_id]);

      for (const t of templates.rows) {
        await c.query(
          `INSERT INTO franchise_checklist_items
             (project_id, template_item_id, category, title, description, owner, is_required, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [projectId, t.id, t.category, t.title, t.description, t.owner, t.is_required, t.sort_order]);
      }

      await c.query(
        `INSERT INTO franchise_project_activity
           (project_id, actor_partner_id, action, entity_type, entity_id, details)
         VALUES ($1,$2,'PROJECT_AUTO_CREATED','project',$1,$3)`,
        [projectId, p.id, JSON.stringify({ items: templates.rows.length, backfill: true })]);

      await c.query('COMMIT');
      console.log(`Created project for ${p.name} (${p.email || p.id}) with ${templates.rows.length} checklist items`);
    } catch (e) {
      await c.query('ROLLBACK');
      console.error(`Failed for ${p.name}:`, e.message);
    }
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
