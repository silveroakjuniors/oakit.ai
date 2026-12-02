const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });

(async () => {
  const SCHOOL = 'eea3411f-70e0-485b-a5cd-a7c29abfce10';

  // 1. All circulars
  const cirs = await pool.query(
    `SELECT id, title, audience_classes, audience_teachers, also_email, created_at
     FROM circulars WHERE school_id = $1 ORDER BY created_at DESC LIMIT 10`, [SCHOOL]);
  console.log('circulars:', JSON.stringify(cirs.rows, null, 2));

  // 2. Teachers and their sections
  const teachers = await pool.query(
    `SELECT u.id, u.name, u.mobile, r.name AS role,
            (SELECT array_agg(ts.section_id) FROM teacher_sections ts WHERE ts.teacher_id = u.id) AS assigned_sections,
            (SELECT array_agg(s.id) FROM sections s WHERE s.class_teacher_id = u.id) AS class_teacher_of
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.school_id = $1 AND u.is_active = true
       AND r.name IN ('teacher','class teacher','supporting teacher','Center Head','principal')
     ORDER BY u.name`, [SCHOOL]);
  console.log('\nteachers:');
  teachers.rows.forEach(t => console.log(` ${t.name} (${t.role}) — assigned: ${(t.assigned_sections||[]).length}, classTeacherOf: ${(t.class_teacher_of||[]).length}`));

  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
