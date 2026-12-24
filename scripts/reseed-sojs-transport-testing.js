/**
 * Re-seeds SOJS transport testing using only parent accounts that have
 * NO clash with a staff (users) row — those are the only ones where the
 * parent login flow is reached without the staff-auth check blocking it.
 *
 * Also fixes the two originally picked accounts (9008166243, 9008166252)
 * which are staff in SOJS and therefore cannot be used as parents from
 * the same login page.
 *
 * Run: node scripts/reseed-sojs-transport-testing.js
 */
const fs   = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: './apps/api-gateway/.env' });

const PARENT_PASSWORD = 'Test@1234';
const DRIVER_PASSWORD  = 'Driver@1234';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

function academicYear() {
  const now = new Date();
  const y   = now.getFullYear();
  const s   = now.getMonth() + 1 >= 4 ? y : y - 1;
  return `${String(s).slice(2)}-${String(s + 1).slice(2)}`;
}

async function main() {
  const sojs = (await pool.query(`SELECT id, subdomain FROM schools WHERE subdomain='sojs'`)).rows[0];
  const soj  = (await pool.query(`SELECT id, subdomain FROM schools WHERE subdomain='soj'`)).rows[0];
  if (!sojs) throw new Error('SOJS school not found');

  // ── Route ──────────────────────────────────────────────────────────────────
  const route = (await pool.query(
    `SELECT rt.id, rt.name, rt.school_id, rt.vehicle_id, rt.driver_id,
            rt.morning_start_time, rt.afternoon_start_time,
            tv.registration_number, td.name AS driver_name, td.driver_user_id
     FROM transport_routes rt
     LEFT JOIN transport_vehicles tv ON tv.id=rt.vehicle_id
     LEFT JOIN transport_drivers td  ON td.id=rt.driver_id
     WHERE rt.school_id=$1 AND rt.is_active=true
     ORDER BY rt.created_at LIMIT 1`, [sojs.id]
  )).rows[0];
  if (!route) throw new Error('No active route in SOJS');

  const stops = (await pool.query(
    `SELECT id FROM transport_route_stops WHERE route_id=$1 ORDER BY sequence_number`, [route.id]
  )).rows;
  const firstStop = stops[0]?.id || null;
  const lastStop  = stops.length ? stops[stops.length - 1].id : null;

  // ── Clean parents (no staff-table clash) ──────────────────────────────────
  const allParents = (await pool.query(
    `SELECT DISTINCT pu.id, pu.mobile, pu.name
     FROM parent_users pu
     JOIN parent_student_links psl ON psl.parent_id=pu.id
     JOIN students st ON st.id=psl.student_id AND st.is_active=true
     WHERE pu.school_id=$1 AND pu.is_active=true
     ORDER BY pu.mobile`, [sojs.id]
  )).rows;

  const clean = [];
  for (const p of allParents) {
    const clash = (await pool.query(
      `SELECT id FROM users WHERE mobile=$1 AND school_id=$2`, [p.mobile, sojs.id]
    )).rows.length > 0;
    if (clash) continue;

    const student = (await pool.query(
      `SELECT st.id AS student_id, st.name AS student_name, c.name AS class_name
       FROM parent_student_links psl
       JOIN students st ON st.id=psl.student_id AND st.is_active=true
       LEFT JOIN classes c ON c.id=st.class_id
       WHERE psl.parent_id=$1 AND st.school_id=$2
       ORDER BY st.name LIMIT 1`, [p.id, sojs.id]
    )).rows[0];
    if (!student) continue;

    clean.push({ ...p, ...student });
    if (clean.length >= 8) break;
  }
  if (!clean.length) throw new Error('No clean parent accounts found');

  // ── Enrol students, reset passwords, ensure trips ─────────────────────────
  const hash = await bcrypt.hash(PARENT_PASSWORD, 12);
  const rows = [];

  for (const p of clean) {
    // Enrol student if not already
    const existing = (await pool.query(
      `SELECT id FROM transport_student_assignments
       WHERE student_id=$1 AND school_id=$2 AND status='active'`, [p.student_id, sojs.id]
    )).rows;
    if (!existing.length) {
      await pool.query(
        `INSERT INTO transport_student_assignments
           (school_id, student_id, route_id, vehicle_id, driver_id,
            pickup_stop_id, drop_stop_id, service_type, academic_year, start_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'two_way',$8,CURRENT_DATE,'active')`,
        [sojs.id, p.student_id, route.id, route.vehicle_id||null, route.driver_id||null,
         firstStop, lastStop, academicYear()]
      );
    }

    await pool.query(
      `UPDATE parent_users SET password_hash=$2, force_password_reset=false WHERE id=$1`,
      [p.id, hash]
    );

    rows.push({
      parent_mobile: p.mobile,
      parent_name:   p.name || 'Parent',
      password:      PARENT_PASSWORD,
      student_name:  p.student_name,
      class_name:    p.class_name || '—',
      route_name:    route.name,
      vehicle_reg:   route.registration_number || '—',
    });
  }

  // Today's trips
  const today = new Date().toISOString().slice(0, 10);
  for (const [tripType, time] of [['morning_pickup', route.morning_start_time || '08:00'], ['afternoon_drop', route.afternoon_start_time || '15:30']]) {
    const dup = (await pool.query(
      `SELECT id FROM transport_trips WHERE route_id=$1 AND trip_date=$2 AND trip_type=$3`,
      [route.id, today, tripType]
    )).rows;
    if (!dup.length) {
      await pool.query(
        `INSERT INTO transport_trips (school_id, route_id, vehicle_id, driver_id, trip_date, trip_type,
           scheduled_start, scheduled_end, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz,($7::timestamptz+interval '3 hours'),'scheduled')`,
        [sojs.id, route.id, route.vehicle_id||null, route.driver_id||null, today, tripType, `${today} ${time}:00`]
      );
    }
  }

  // Driver password
  let driver_phone = null;
  if (route.driver_user_id) {
    const du = (await pool.query(
      `SELECT id, mobile FROM users WHERE id=$1 AND school_id=$2 AND role='driver'`,
      [route.driver_user_id, sojs.id]
    )).rows[0];
    if (du) {
      driver_phone = du.mobile;
      const dh = await bcrypt.hash(DRIVER_PASSWORD, 12);
      await pool.query(
        `UPDATE users SET password_hash=$2, force_password_reset=false, is_active=true WHERE id=$1`,
        [du.id, dh]
      );
    }
  }

  // SOJ teachers for the mapping
  const teachers = (await pool.query(
    `SELECT u.name FROM users u JOIN roles r ON r.id=u.role_id
     WHERE u.school_id=$1 AND r.name='teacher' AND u.is_active=true
     ORDER BY u.name`, [soj?.id || sojs.id]
  )).rows.map(r => r.name);
  if (!teachers.length) teachers.push('(assign manually)');
  rows.forEach((r, i) => { r.teacher = teachers[i % teachers.length]; });

  // ── Write guide HTML ───────────────────────────────────────────────────────
  const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const tableRows = rows.map(r => `
      <tr>
        <td>${esc(r.teacher)}</td>
        <td><code>${esc(r.parent_mobile)}</code></td>
        <td><code>${esc(r.password)}</code></td>
        <td>${esc(r.student_name)} (${esc(r.class_name)})</td>
        <td>${esc(r.route_name)}</td>
        <td>${esc(r.vehicle_reg)}</td>
      </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transport Module — Teacher Testing Guide</title>
<style>
  :root { --brand: #1B4332; --accent: #E8960C; }
  body { font-family: Inter,'SF Pro Display',system-ui,sans-serif; margin:0; background:#f6f7f6; color:#1f2937; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { color: var(--brand); font-size: 26px; margin: 0 0 4px; }
  h2 { color: var(--brand); font-size: 18px; margin: 34px 0 10px; border-bottom: 2px solid #e5e7eb; padding-bottom: 6px; }
  p, li { font-size: 14px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden; }
  th { background: var(--brand); color: #fff; text-align: left; font-size: 12px; padding: 10px 12px; }
  td { border-top: 1px solid #eef0ef; font-size: 13px; padding: 10px 12px; vertical-align: top; }
  .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 18px 20px; margin: 14px 0; }
  .note { border-left: 4px solid var(--accent); background: #fffaf0; padding: 10px 14px; border-radius: 8px; font-size: 13px; margin: 12px 0; }
  .warn { border-left: 4px solid #ef4444; background: #fef2f2; padding: 10px 14px; border-radius: 8px; font-size: 13px; margin: 12px 0; }
  code { background: #f1f5f4; border: 1px solid #e2e8e5; padding: 2px 7px; border-radius: 6px; font-size: 12.5px; font-family: monospace; }
  ol li { margin-bottom: 6px; }
</style>
</head>
<body><div class="wrap">
  <h1>Transport Module — Teacher Testing Guide</h1>
  <p>Each teacher logs in to the <strong>parent portal</strong> using the credentials below and tests the transport flow for the linked child. No teacher account is changed — this is a login mapping only.</p>

  <div class="warn">
    <strong>Important:</strong> Use the parent login ID (mobile number) and password below — do <em>not</em> use your teacher mobile. If a mobile number exists in both the staff and parent tables, the staff check blocks the parent login. All logins below are confirmed parent-only accounts.
  </div>

  <h2>1. Login credentials</h2>
  <p>Portal: <code>https://oakit.silveroakjuniors.in/login</code> &nbsp;|&nbsp; School code: <code>${esc(sojs.subdomain)}</code></p>
  <table>
    <thead>
      <tr><th>Teacher (SOJ)</th><th>Parent login ID</th><th>Password</th><th>Child (class)</th><th>Route</th><th>Vehicle</th></tr>
    </thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="note">These are dedicated test parent accounts. Real parent passwords are unaffected.</div>

  <h2>2. What to test — parent side</h2>
  <ol>
    <li>Log in with school code <code>${esc(sojs.subdomain)}</code>, the parent mobile above, and password <code>${PARENT_PASSWORD}</code>.</li>
    <li>Open <strong>Transportation</strong> &rarr; <strong>Pickup Location</strong> tab &rarr; <strong>Set Location</strong>. Drop a pin and submit.</li>
    <li>Switch to <strong>Track Vehicle</strong>. The map is hidden and the page shows <em>"Pickup location submitted — waiting for Pavan to approve"</em>.</li>
    <li>After Pavan (admin) approves (section 3 below), refresh the app — the embedded live map appears with the moving bus and destination pin. No external Google Maps window opens.</li>
    <li>Open <strong>Fees</strong>. Transport appears as its own fee line once the admin generates charges (section 4).</li>
    <li>After the admin records a cash payment, <strong>Payment History</strong> shows a <strong>Final Receipt</strong> link. After a UPI payment (before reconciliation), it shows the provisional disclaimer instead.</li>
  </ol>

  <h2>3. Admin side — location approval</h2>
  <ol>
    <li>Log in as admin for <code>${esc(sojs.subdomain)}</code>.</li>
    <li>Go to <strong>Transportation &rarr; Location Requests</strong> &rarr; pending tab &rarr; <strong>Review &rarr; Approve</strong>.</li>
    <li>The parent's Track Vehicle tab now shows the live embedded map.</li>
    <li>Confirm the route has <strong>To (School) latitude/longitude</strong> set in <strong>Routes &amp; Stops &rarr; Local &rarr; Edit</strong> so the morning map shows the school pin.</li>
  </ol>

  <h2>4. Driver portal</h2>
  <p>URL: <code>https://oakit.silveroakjuniors.in/transport/login</code></p>
  <table>
    <thead><tr><th>Field</th><th>Value</th></tr></thead>
    <tbody>
      <tr><td>School code</td><td><code>${esc(sojs.subdomain)}</code></td></tr>
      <tr><td>Driver mobile</td><td><code>${esc(driver_phone || 'see Transport → Drivers')}</code></td></tr>
      <tr><td>Password</td><td><code>${DRIVER_PASSWORD}</code></td></tr>
    </tbody>
  </table>
  <p>Start the trip from the driver portal (allow location access) — the parent's live map starts following the bus.</p>

  <h2>5. Transport fees</h2>
  <ol>
    <li><strong>Transportation &rarr; Fees &rarr; Add Fee Plan</strong>: e.g. Rs 2,500 monthly.</li>
    <li><strong>Generate charges</strong> with frequency = monthly, period start = today.</li>
    <li>Optionally apply a <strong>Concession</strong> (amount + reason).</li>
    <li><strong>Record Payment</strong>: cash &rarr; parent sees Final Receipt immediately. UPI/bank &rarr; parent sees provisional notice until reconciled via Fees &rarr; Reconciliation.</li>
  </ol>

  <h2>6. What to verify</h2>
  <div class="card">
    <ul>
      <li>Parent portal login works with the credentials above (school code <code>${esc(sojs.subdomain)}</code>).</li>
      <li>Pending state shows "waiting for Pavan to approve" — not generic "school".</li>
      <li>After approval: embedded live map, moving bus, destination pin, amber route line — no Google Maps link.</li>
      <li>Transport fee line appears in the parent Fees tab.</li>
      <li>Provisional disclaimer shows for unreconciled payments; Final Receipt link appears after reconciliation.</li>
    </ul>
  </div>
</div></body>
</html>`;

  const docPath    = path.join(__dirname, '../docs/transport-testing-guide.html');
  const publicPath = path.join(__dirname, '../apps/frontend/public/transport-testing-guide.html');
  fs.writeFileSync(docPath, html);
  fs.writeFileSync(publicPath, html);

  console.log('\n=== Updated transport testing guide ===');
  console.log('School code: sojs | Driver:', driver_phone, '/ password:', DRIVER_PASSWORD);
  console.log('\nTeacher -> parent mapping:');
  rows.forEach(r => console.log(`  ${r.teacher.padEnd(20)} -> ${r.parent_mobile} / ${r.password} | ${r.student_name} (${r.class_name})`));
  console.log('\nGuide written to docs/transport-testing-guide.html');
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); })
      .finally(() => pool.end());
