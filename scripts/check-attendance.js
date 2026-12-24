require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const teacher = await c.query(`SELECT id, name, mobile FROM users WHERE name ILIKE '%priyanka%' AND school_id IS NOT NULL LIMIT 3`);
  console.log('Priyanka:', JSON.stringify(teacher.rows));
  if (!teacher.rows.length) { await c.end(); return; }

  const tid = teacher.rows[0].id;

  // Get label column name
  const cols = await c.query(`SELECT column_name FROM information_schema.columns WHERE table_name='sections'`);
  const labelCol = cols.rows.find(r => r.column_name.includes('label') || r.column_name.includes('name')) || { column_name: 'id' };
  console.log('Section label column:', labelCol.column_name);

  const sections = await c.query(
    `SELECT s.id, s.${labelCol.column_name} AS label, c.name AS class_name
     FROM teacher_sections ts JOIN sections s ON s.id=ts.section_id JOIN classes c ON c.id=s.class_id WHERE ts.teacher_id=$1
     UNION
     SELECT s.id, s.${labelCol.column_name} AS label, c.name AS class_name
     FROM sections s JOIN classes c ON c.id=s.class_id WHERE s.class_teacher_id=$1`, [tid]);
  console.log('Sections:', JSON.stringify(sections.rows));

  for (const sec of sections.rows) {
    const att = await c.query(
      `SELECT attend_date::text, COUNT(*) AS records,
              COUNT(*) FILTER (WHERE status='present') AS present,
              COUNT(*) FILTER (WHERE status='absent') AS absent,
              MAX(submitted_at)::text AS last_submit
       FROM attendance_records WHERE section_id=$1 GROUP BY attend_date ORDER BY attend_date DESC LIMIT 5`, [sec.id]);
    console.log(`\nSection ${sec.class_name} ${sec.label}:`, JSON.stringify(att.rows));
  }

  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
