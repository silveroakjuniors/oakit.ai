/**
 * Seed KM Consulting vendor + consultancy project + 44 deliverables.
 * No invite email is sent — the franchisor sends it from the admin UI when ready.
 * Run once: node scripts/seed-km-consulting.js
 */
const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });

const FRANCHISE_ID = 'd7031a5f-6bf9-4797-ad0d-2c457ae13865';

// Phase due dates — 35 official working days from 2026-11-18
const DUE = {
  p1:  '2026-11-27',  // phase 1: strategic blueprint
  p2:  '2026-12-08',  // phase 2: financial model
  p3:  '2026-12-16',  // phase 3: operations framework
  p4:  '2026-12-22',  // phase 4: commercial & governance
  p5:  '2026-12-29',  // phase 5: marketing & acquisition
  p6:  '2027-01-04',  // phase 6: implementation roadmap
  add: '2026-12-12',  // additional: Oakit technology integration
};

// [category, title, due_date]
const DELIVERABLES = [
  // 01 Franchise Strategic Blueprint
  ['C1 - Franchise Strategic Blueprint', 'Franchise business model and structure', DUE.p1],
  ['C1 - Franchise Strategic Blueprint', 'Franchise positioning and value proposition', DUE.p1],
  ['C1 - Franchise Strategic Blueprint', 'Target markets and geographical expansion strategy', DUE.p1],
  ['C1 - Franchise Strategic Blueprint', 'Franchisee profile and selection criteria', DUE.p1],
  ['C1 - Franchise Strategic Blueprint', 'Franchise territory and expansion strategy', DUE.p1],

  // 02 Financial Model
  ['C2 - Financial Model', 'Initial franchise investment structure', DUE.p2],
  ['C2 - Financial Model', 'Franchise setup cost and capital requirements', DUE.p2],
  ['C2 - Financial Model', 'Revenue projections', DUE.p2],
  ['C2 - Financial Model', 'Operating expenses and profitability', DUE.p2],
  ['C2 - Financial Model', 'Break-even analysis', DUE.p2],
  ['C2 - Financial Model', 'ROI and financial projections', DUE.p2],
  ['C2 - Financial Model', 'Franchisee financial viability', DUE.p2],

  // 03 Operations Framework
  ['C3 - Operations Framework', 'Preschool operating procedures', DUE.p3],
  ['C3 - Operations Framework', 'Standard Operating Procedures (SOPs)', DUE.p3],
  ['C3 - Operations Framework', 'Staff structure and responsibilities', DUE.p3],
  ['C3 - Operations Framework', 'Teacher recruitment and training framework', DUE.p3],
  ['C3 - Operations Framework', 'Academic and administrative processes', DUE.p3],
  ['C3 - Operations Framework', 'Quality control and performance monitoring', DUE.p3],
  ['C3 - Operations Framework', 'Standardisation across franchise locations', DUE.p3],

  // 04 Commercial and Governance Framework
  ['C4 - Commercial & Governance', 'Franchise fee structure', DUE.p4],
  ['C4 - Commercial & Governance', 'Royalty and recurring revenue model', DUE.p4],
  ['C4 - Commercial & Governance', 'Franchise agreement framework', DUE.p4],
  ['C4 - Commercial & Governance', 'Roles and responsibilities of franchisor and franchisee', DUE.p4],
  ['C4 - Commercial & Governance', 'Governance and compliance', DUE.p4],
  ['C4 - Commercial & Governance', 'Franchise performance monitoring', DUE.p4],
  ['C4 - Commercial & Governance', 'Commercial terms and operating guidelines', DUE.p4],

  // 05 Marketing and Acquisition Plan
  ['C5 - Marketing & Acquisition Plan', 'Franchise brand positioning', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Franchise lead generation strategy', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Marketing and advertising strategy', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Franchisee acquisition funnel', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Digital marketing strategy', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Franchise sales presentation and communication', DUE.p5],
  ['C5 - Marketing & Acquisition Plan', 'Lead conversion strategy', DUE.p5],

  // 06 Implementation Roadmap
  ['C6 - Implementation Roadmap', 'Franchise launch plan', DUE.p6],
  ['C6 - Implementation Roadmap', 'Implementation timelines', DUE.p6],
  ['C6 - Implementation Roadmap', 'Key milestones', DUE.p6],
  ['C6 - Implementation Roadmap', 'Resource requirements', DUE.p6],
  ['C6 - Implementation Roadmap', 'Operational readiness checklist', DUE.p6],
  ['C6 - Implementation Roadmap', 'Expansion execution strategy', DUE.p6],
  ['C6 - Implementation Roadmap', 'Monitoring and review mechanisms', DUE.p6],

  // 07 Additional — Oakit.ai Technology Integration
  ['C7 - Oakit.ai Technology Integration', 'Technology-enabled franchise: build Oakit.ai into the franchise business model', DUE.add],
  ['C7 - Oakit.ai Technology Integration', 'Separate revenue model: independent franchise revenue and software revenue streams', DUE.add],
  ['C7 - Oakit.ai Technology Integration', 'Oakit deployment framework: deployment, configuration and support at every franchise location', DUE.add],
  ['C7 - Oakit.ai Technology Integration', 'Commercial licensing: Oakit licensing fees and commercial agreements between Silver Oak Juniors and franchisees', DUE.add],
];

(async () => {
  // Extend the category check constraint to include 'consultancy'
  await pool.query(`
    ALTER TABLE franchise_vendors
      DROP CONSTRAINT IF EXISTS franchise_vendors_category_check;
    ALTER TABLE franchise_vendors
      ADD CONSTRAINT franchise_vendors_category_check
      CHECK (category = ANY (ARRAY[
        'uniform','furniture','stationery','technology','construction',
        'marketing','legal','accounting','training','food',
        'transport','consultancy','other'
      ]));
  `);
  console.log('constraint updated');

  // 1. Create vendor — no password, no invite sent
  let vendorId;
  const existing = await pool.query(
    `SELECT id FROM franchise_vendors WHERE company_name = 'KM Consulting' AND franchise_id = $1`,
    [FRANCHISE_ID]
  );
  if (existing.rows.length > 0) {
    vendorId = existing.rows[0].id;
    console.log('vendor already exists:', vendorId);
  } else {
    const v = await pool.query(
      `INSERT INTO franchise_vendors
         (franchise_id, name, company_name, email, mobile, category, notes, is_active)
       VALUES ($1, $2, $3, $4, NULL, 'consultancy', $5, false)
       RETURNING id`,
      [FRANCHISE_ID,
       'KM Consulting',
       'KM Consulting',
       'kmconsulting@example.com',
       'Franchise consultancy engagement — 35 official working days starting 18 Nov 2026. Six-phase franchise program delivery + Oakit.ai technology integration with recurring software revenue model.']
    );
    vendorId = v.rows[0].id;
    console.log('vendor created:', vendorId);
  }

  // 2. Create project (or reuse if already exists)
  const existingProj = await pool.query(
    `SELECT id FROM franchise_projects WHERE franchise_vendor_id = $1 AND deleted_at IS NULL`, [vendorId]);
  let projectId;
  if (existingProj.rows.length > 0) {
    projectId = existingProj.rows[0].id;
    console.log('project already exists:', projectId);
  } else {
    const proj = await pool.query(
      `INSERT INTO franchise_projects
         (franchise_id, franchise_vendor_id, name, description, status, priority,
          start_date, expected_launch_date)
       VALUES ($1, $2, $3, $4, 'active', 'high', $5, $6)
       RETURNING id`,
      [FRANCHISE_ID, vendorId,
       'Franchise Consultancy — KM Consulting',
       '35 official working days (18 Nov 2026 to 4 Jan 2027). Six-phase franchise program plus Oakit.ai technology integration with independent software revenue stream.',
       '2026-11-18', '2027-01-04']
    );
    projectId = proj.rows[0].id;
    console.log('project created:', projectId);
  }

  // 3. Insert deliverables (skip if already there)
  const existingItems = await pool.query(
    `SELECT COUNT(*)::int AS n FROM franchise_checklist_items WHERE project_id = $1`, [projectId]);
  if (existingItems.rows[0].n > 0) {
    console.log('deliverables already exist:', existingItems.rows[0].n, '— skipping');
  } else {
    let sort = 1;
    for (const [category, title, due] of DELIVERABLES) {
      await pool.query(
        `INSERT INTO franchise_checklist_items
           (project_id, category, title, description, owner, is_required, status,
            assigned_to_vendor, due_date, sort_order)
         VALUES ($1, $2, $3, $4, 'franchisor', true, 'pending', true, $5, $6)`,
        [projectId, category, title,
         'Deliverable document to be submitted by KM Consulting.',
         due, sort++]
      );
    }
    console.log('inserted', DELIVERABLES.length, 'deliverables');
  }

  // Print summary
  const summary = await pool.query(
    `SELECT category, COUNT(*)::int AS n FROM franchise_checklist_items
     WHERE project_id = $1 GROUP BY category ORDER BY MIN(sort_order)`,
    [projectId]
  );
  console.log('\nDeliverables by phase:');
  summary.rows.forEach(r => console.log(` ${r.category}: ${r.n} items`));

  console.log('\nDone.');
  console.log('Vendor ID:', vendorId);
  console.log('Project ID:', projectId);
  console.log('\nNext step: open Franchise Admin > Vendors, find KM Consulting, and send the invite when ready.');

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
