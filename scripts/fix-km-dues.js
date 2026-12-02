const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

// Add N working days to a date (skipping Sat/Sun only — no public holidays)
function addWorkingDays(startDate, n) {
  let d = new Date(startDate + 'T12:00:00');
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay(); // 0=Sun, 6=Sat
    if (day !== 0 && day !== 6) added++;
  }
  return d.toISOString().split('T')[0];
}

const START = '2026-11-18';
// Phase end working days from start:
// C1 - ends day 10  (~2 weeks)
// C2 - ends day 18  (~3.5 weeks)
// C3 - ends day 23  (~4.5 weeks)
// C4 - ends day 27  (~5.5 weeks)
// C5 - ends day 30  (~6 weeks)
// C6 - ends day 35  (full engagement)
// C7 - parallel with C2/C3, ends day 20

const PHASE_DAYS = {
  'C1 - Franchise Strategic Blueprint':  10,
  'C2 - Financial Model':                18,
  'C3 - Operations Framework':           23,
  'C4 - Commercial & Governance':        27,
  'C5 - Marketing & Acquisition Plan':   30,
  'C6 - Implementation Roadmap':         35,
  'C7 - Oakit.ai Technology Integration': 20,
};

(async () => {
  for (const [category, days] of Object.entries(PHASE_DAYS)) {
    const dueDate = addWorkingDays(START, days);
    const r = await pool.query(
      `UPDATE franchise_checklist_items SET due_date = $1
       WHERE category = $2
         AND project_id = (SELECT id FROM franchise_projects WHERE name = 'Franchise Consultancy — KM Consulting')`,
      [dueDate, category]
    );
    console.log(`${category}: due ${dueDate} (day ${days}) — ${r.rowCount} items updated`);
  }

  // Print the final schedule
  console.log('\nFinal schedule:');
  for (const [category, days] of Object.entries(PHASE_DAYS)) {
    console.log(`  Day ${String(days).padStart(2)} = ${addWorkingDays(START, days)} — ${category}`);
  }

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
