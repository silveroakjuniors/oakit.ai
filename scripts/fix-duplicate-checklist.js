// Removes duplicate checklist items from franchise_projects (same project + template_item_id)
// Keeps the one with the most progress (latest updated_at), deletes the rest.
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Find duplicates
  const dups = await c.query(`
    SELECT project_id, template_item_id, COUNT(*) AS cnt, array_agg(id ORDER BY updated_at DESC) AS ids
    FROM franchise_checklist_items
    WHERE template_item_id IS NOT NULL
    GROUP BY project_id, template_item_id
    HAVING COUNT(*) > 1
  `);

  if (dups.rows.length === 0) {
    console.log('No duplicates found.');
    await c.end(); return;
  }

  let deleted = 0;
  for (const row of dups.rows) {
    // ids[0] is the keeper (latest), delete the rest
    const toDelete = row.ids.slice(1);
    await c.query(`DELETE FROM franchise_checklist_items WHERE id = ANY($1)`, [toDelete]);
    deleted += toDelete.length;
    console.log(`Project ${row.project_id}: kept ${row.ids[0]}, removed ${toDelete.length} duplicate(s) of "${row.template_item_id}"`);
  }

  console.log(`Done. Removed ${deleted} duplicate item(s).`);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
