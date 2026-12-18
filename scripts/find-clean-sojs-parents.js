/**
 * Finds SOJS parent accounts that have NO clash with a staff (users) row,
 * so login goes straight to the parent flow without the staff check blocking it.
 */
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

(async () => {
  const sojs = (await pool.query(`SELECT id FROM schools WHERE subdomain='sojs'`)).rows[0];
  if (!sojs) { console.log('SOJS not found'); return pool.end(); }

  // All active SOJS parent_users with linked active students
  const parents = (await pool.query(
    `SELECT DISTINCT pu.id, pu.mobile, pu.name, pu.force_password_reset, pu.is_active
     FROM parent_users pu
     JOIN parent_student_links psl ON psl.parent_id=pu.id
     JOIN students st ON st.id=psl.student_id AND st.is_active=true
     WHERE pu.school_id=$1 AND pu.is_active=true
     ORDER BY pu.mobile`,
    [sojs.id]
  )).rows;

  console.log(`\nTotal SOJS parents with active students: ${parents.length}`);
  console.log('\n=== Parents with NO staff clash (safe to use for testing) ===');

  const clean = [];
  for (const p of parents) {
    // Does this mobile exist in the staff users table for SOJS?
    const clash = (await pool.query(
      `SELECT id FROM users WHERE mobile=$1 AND school_id=$2`, [p.mobile, sojs.id]
    )).rows.length > 0;
    if (clash) continue;

    // Get linked student
    const student = (await pool.query(
      `SELECT st.name AS student_name, c.name AS class_name
       FROM parent_student_links psl
       JOIN students st ON st.id=psl.student_id AND st.is_active=true
       LEFT JOIN classes c ON c.id=st.class_id
       WHERE psl.parent_id=$1 AND st.school_id=$2
       ORDER BY st.name LIMIT 1`,
      [p.id, sojs.id]
    )).rows[0];
    if (!student) continue;

    // Verify Test@1234 matches
    const hash = (await pool.query(`SELECT password_hash FROM parent_users WHERE id=$1`, [p.id])).rows[0]?.password_hash;
    const ok = hash ? await bcrypt.compare('Test@1234', hash) : false;

    console.log(`${p.mobile} | ${p.name || '—'} | ${student.student_name} (${student.class_name || '?'}) | Test@1234 works: ${ok} | force_reset: ${p.force_password_reset}`);
    if (ok || !hash) clean.push({ ...p, student_name: student.student_name, class_name: student.class_name });
  }

  console.log(`\nTotal clean parents available: ${clean.length}`);
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
