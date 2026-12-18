const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });
(async () => {
  const schools = await pool.query('SELECT id, name, subdomain FROM schools ORDER BY name');
  console.log('\n=== Schools ===');
  for (const s of schools.rows) {
    const r = await pool.query('SELECT COUNT(*)::int n FROM transport_routes WHERE school_id=$1', [s.id]);
    const e = await pool.query('SELECT COUNT(*)::int n FROM transport_student_assignments WHERE school_id=$1', [s.id]);
    const p = await pool.query('SELECT COUNT(*)::int n FROM parent_users WHERE school_id=$1', [s.id]);
    console.log(`${s.subdomain} | ${s.name} | routes:${r.rows[0].n} enrolments:${e.rows[0].n} parents:${p.rows[0].n}`);
  }
  console.log('\n=== All transport routes ===');
  const routes = await pool.query(
    `SELECT rt.school_id, sc.subdomain, rt.id, rt.name, rt.is_active,
            tv.registration_number, td.name AS driver_name
     FROM transport_routes rt
     LEFT JOIN schools sc ON sc.id=rt.school_id
     LEFT JOIN transport_vehicles tv ON tv.id=rt.vehicle_id
     LEFT JOIN transport_drivers td ON td.id=rt.driver_id
     ORDER BY sc.subdomain, rt.name`
  );
  if (!routes.rows.length) console.log('NO ROUTES ANYWHERE');
  for (const r of routes.rows) {
    console.log(`  ${r.subdomain} | ${r.name} | active:${r.is_active} | ${r.registration_number || 'no-veh'} | ${r.driver_name || 'no-driver'}`);
  }
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
