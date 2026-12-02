const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
const PROD = 'https://oakit-api-gateway.onrender.com';

async function main() {
  const SCHOOL = 'eea3411f-70e0-485b-a5cd-a7c29abfce10';
  const JR_KG_A = 'c056677f-25e9-4a9b-a1e7-8ea684dea9c6';

  // Who teaches Jr KG A?
  const t = await pool.query(
    `SELECT u.id, u.name, u.mobile FROM users u
     WHERE u.school_id = $1 AND u.is_active = true AND (
       u.id IN (SELECT teacher_id FROM teacher_sections WHERE section_id = $2)
       OR u.id IN (SELECT class_teacher_id FROM sections WHERE id = $2)
     )`, [SCHOOL, JR_KG_A]);
  console.log('Jr KG A teachers:', t.rows.map(r => `${r.name} (${r.mobile})`).join(', '));

  // Teacher sections for one of them via the lib query equivalent
  for (const teacher of t.rows) {
    const sections = await pool.query(
      `SELECT s.id, s.label, c.name FROM sections s
       JOIN classes c ON c.id = s.class_id
       WHERE s.id = ANY($1::uuid[]) OR s.class_teacher_id = $2`,
      [[/* no assigned */], teacher.id]);
    // simpler: direct
    const ct = await pool.query(
      `SELECT s.id, s.label, c.name FROM sections s JOIN classes c ON c.id = s.class_id
       WHERE s.class_teacher_id = $1`, [teacher.id]);
    const asg = await pool.query(
      `SELECT s.id, s.label, c.name FROM teacher_sections ts
       JOIN sections s ON s.id = ts.section_id JOIN classes c ON c.id = s.class_id
       WHERE ts.teacher_id = $1`, [teacher.id]);
    console.log(`\n${teacher.name}: classTeacherOf:`, ct.rows.map(r => `${r.name} ${r.label}`).join(', ') || 'none',
      '| assigned:', asg.rows.map(r => `${r.name} ${r.label}`).join(', ') || 'none');
  }
  await pool.end();
}

main().catch(e => { console.error('FATAL', e.message); process.exit(1); });
