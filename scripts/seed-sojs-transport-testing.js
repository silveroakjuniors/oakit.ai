/**
 * Seed SOJS for end-to-end transport module testing by teachers.
 *
 * What it does (all scoped to the SOJS school):
 *  1. Picks the active transport route (with its vehicle and driver).
 *  2. Picks up to 8 parent logins that are linked to active students.
 *  3. Enrols each of those students on the route (two-way service) if not already enrolled.
 *  4. Ensures today's morning pickup and afternoon drop trips exist for the route.
 *  5. Resets the chosen parents' passwords to Test@1234 (force_password_reset=false)
 *     and the route driver's portal password to Driver@1234 so testers can log in.
 *  6. Maps SOJ teachers (round-robin) to the seeded parent logins.
 *  7. Writes docs/transport-testing-guide.html with the full credential mapping
 *     and prints the same mapping to the console.
 *
 * Run: node scripts/seed-sojs-transport-testing.js
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: './apps/api-gateway/.env' });

const PARENT_PASSWORD = 'Test@1234';
const DRIVER_PASSWORD = 'Driver@1234';
const MAX_PARENTS = 8;

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

function academicYear() {
  const now = new Date();
  const y = now.getFullYear();
  const start = now.getMonth() + 1 >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

async function main() {
  // ── Schools: SOJS (transport data) and SOJ (teachers for the mapping doc) ──
  const schools = await pool.query(`SELECT id, name, subdomain FROM schools ORDER BY name`);
  const sojs = schools.rows.find(s => s.subdomain === 'sojs')
    || schools.rows.find(s => /sojs/i.test(s.subdomain || ''));
  if (!sojs) throw new Error('SOJS school (subdomain=sojs) not found');
  const soj = schools.rows.find(s => s.subdomain === 'soj')
    || schools.rows.find(s => s.id !== sojs.id)
    || schools.rows[0];

  // ── Route + vehicle + driver ────────────────────────────────────────────────
  const route = (await pool.query(
    `SELECT rt.id, rt.name, rt.school_id, rt.vehicle_id, rt.driver_id,
            rt.morning_start_time, rt.afternoon_start_time,
            tv.registration_number, td.name AS driver_name, td.driver_user_id
     FROM transport_routes rt
     LEFT JOIN transport_vehicles tv ON tv.id=rt.vehicle_id
     LEFT JOIN transport_drivers td ON td.id=rt.driver_id
     WHERE rt.school_id=$1 AND rt.is_active=true
     ORDER BY rt.created_at LIMIT 1`,
    [sojs.id]
  )).rows[0];
  if (!route) throw new Error('No active transport route in SOJS — create one under Transport > Routes first');

  // Stops for pickup/drop references
  const stops = (await pool.query(
    `SELECT id, stop_name, sequence_number FROM transport_route_stops
     WHERE route_id=$1 ORDER BY sequence_number`, [route.id]
  )).rows;
  const firstStop = stops[0]?.id || null;
  const lastStop = stops.length ? stops[stops.length - 1].id : null;

  // ── Parents with active students ────────────────────────────────────────────
  const parents = (await pool.query(
    `SELECT DISTINCT pu.id, pu.mobile, pu.name
     FROM parent_users pu
     JOIN parent_student_links psl ON psl.parent_id=pu.id
     JOIN students st ON st.id=psl.student_id AND st.school_id=$1 AND st.is_active=true
     WHERE pu.school_id=$1 AND pu.is_active=true
     ORDER BY pu.mobile LIMIT $2`,
    [sojs.id, MAX_PARENTS]
  )).rows;
  if (!parents.length) throw new Error('No active SOJS parent logins found');

  // One student per parent (prefer a student not yet transport-enrolled)
  const rows = [];
  for (const p of parents) {
    const student = (await pool.query(
      `SELECT st.id, st.name, c.name AS class_name
       FROM parent_student_links psl
       JOIN students st ON st.id=psl.student_id AND st.is_active=true
       LEFT JOIN classes c ON c.id=st.class_id
       WHERE psl.parent_id=$1 AND st.school_id=$2
         AND NOT EXISTS (
           SELECT 1 FROM transport_student_assignments tsa
           WHERE tsa.student_id=st.id AND tsa.status='active'
         )
       ORDER BY st.name LIMIT 1`,
      [p.id, sojs.id]
    )).rows[0]
    || (await pool.query(
      `SELECT st.id, st.name, c.name AS class_name
       FROM parent_student_links psl
       JOIN students st ON st.id=psl.student_id AND st.is_active=true
       LEFT JOIN classes c ON c.id=st.class_id
       WHERE psl.parent_id=$1 AND st.school_id=$2
       ORDER BY st.name LIMIT 1`,
      [p.id, sojs.id]
    )).rows[0];
    if (!student) continue;

    const existing = await pool.query(
      `SELECT id FROM transport_student_assignments
       WHERE student_id=$1 AND school_id=$2 AND status='active'`,
      [student.id, sojs.id]
    );
    if (!existing.rows.length) {
      await pool.query(
        `INSERT INTO transport_student_assignments
           (school_id, student_id, route_id, vehicle_id, driver_id,
            pickup_stop_id, drop_stop_id, service_type, academic_year, start_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'two_way',$8,CURRENT_DATE,'active')`,
        [sojs.id, student.id, route.id, route.vehicle_id || null, route.driver_id || null,
         firstStop, lastStop, academicYear()]
      );
    }

    // Known test password, straight into the portal (no first-login reset wall)
    const hash = await bcrypt.hash(PARENT_PASSWORD, 12);
    await pool.query(
      `UPDATE parent_users SET password_hash=$2, force_password_reset=false WHERE id=$1`,
      [p.id, hash]
    );

    rows.push({
      parent_mobile: p.mobile, parent_name: p.name || 'Parent',
      password: PARENT_PASSWORD,
      student_name: student.name, class_name: student.class_name || '—',
      route_name: route.name, vehicle_reg: route.registration_number || '—',
    });
  }

  // ── Today's trips for the route ─────────────────────────────────────────────
  const today = new Date().toISOString().slice(0, 10);
  const tripTypes = [
    ['morning_pickup', route.morning_start_time || '08:00'],
    ['afternoon_drop', route.afternoon_start_time || '15:30'],
  ];
  for (const [tripType, time] of tripTypes) {
    const dup = await pool.query(
      `SELECT id FROM transport_trips
       WHERE route_id=$1 AND trip_date=$2 AND trip_type=$3`,
      [route.id, today, tripType]
    );
    if (dup.rows.length) continue;
    await pool.query(
      `INSERT INTO transport_trips
         (school_id, route_id, vehicle_id, driver_id, trip_date, trip_type,
          scheduled_start, scheduled_end, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz, ($7::timestamptz + interval '3 hours'), 'scheduled')`,
      [sojs.id, route.id, route.vehicle_id || null, route.driver_id || null,
       today, tripType, `${today} ${time}:00`]
    );
  }

  // ── Driver portal password ──────────────────────────────────────────────────
  let driver_phone = null;
  if (route.driver_user_id) {
    const du = await pool.query(
      `SELECT id, mobile FROM users WHERE id=$1 AND school_id=$2 AND role='driver'`,
      [route.driver_user_id, sojs.id]
    );
    if (du.rows.length) {
      driver_phone = du.rows[0].mobile;
      const dhash = await bcrypt.hash(DRIVER_PASSWORD, 12);
      await pool.query(
        `UPDATE users SET password_hash=$2, force_password_reset=false, is_active=true WHERE id=$1`,
        [du.rows[0].id, dhash]
      );
    }
  }

  // ── SOJ teachers for the mapping ────────────────────────────────────────────
  const teachers = (await pool.query(
    `SELECT u.name FROM users u JOIN roles r ON r.id=u.role_id
     WHERE u.school_id=$1 AND r.name='teacher' AND u.is_active=true
     ORDER BY u.name`,
    [soj.id]
  )).rows.map(r => r.name);
  if (!teachers.length) teachers.push('(no SOJ teachers found — assign manually)');

  rows.forEach((r, i) => { r.teacher = teachers[i % teachers.length]; });

  // ── Write the testing guide HTML ────────────────────────────────────────────
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tableRows = rows.map(r => `
      <tr>
        <td>${esc(r.teacher)}</td>
        <td>${esc(r.parent_mobile)}</td>
        <td>${esc(r.password)}</td>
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
  body { font-family: Inter, 'SF Pro Display', system-ui, sans-serif; margin: 0; background: #f6f7f6; color: #1f2937; }
  .wrap { max-width: 880px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { color: var(--brand); font-size: 26px; margin: 0 0 4px; }
  h2 { color: var(--brand); font-size: 18px; margin: 34px 0 10px; border-bottom: 2px solid #e5e7eb; padding-bottom: 6px; }
  h3 { font-size: 15px; margin: 18px 0 6px; color: #111827; }
  p, li { font-size: 14px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden; }
  th { background: var(--brand); color: #fff; text-align: left; font-size: 12px; padding: 10px 12px; }
  td { border-top: 1px solid #eef0ef; font-size: 13px; padding: 10px 12px; vertical-align: top; }
  .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 18px 20px; margin: 14px 0; }
  .note { border-left: 4px solid var(--accent); background: #fffaf0; padding: 10px 14px; border-radius: 8px; font-size: 13px; margin: 12px 0; }
  code { background: #f1f5f4; border: 1px solid #e2e8e5; padding: 1px 6px; border-radius: 6px; font-size: 12.5px; }
  ol li { margin-bottom: 6px; }
</style>
</head>
<body><div class="wrap">
  <h1>Transport Module — Teacher Testing Guide</h1>
  <p>SOJS transport testing assignments. Each teacher listed below logs in to the parent portal with the paired parent login and tests the full transport flow for that child. No teacher accounts are created or moved — this is a login mapping only.</p>

  <h2>1. Login assignments (teacher &rarr; parent)</h2>
  <p>Portal: <code>https://oakit.silveroakjuniors.in/login</code> &middot; School code: <code>${esc(sojs.subdomain)}</code> &middot; Login ID: the parent mobile below &middot; Password: as listed.</p>
  <table>
    <thead><tr><th>Teacher (SOJ)</th><th>Parent login ID</th><th>Password</th><th>Child (class)</th><th>Route</th><th>Vehicle</th></tr></thead>
    <tbody>${tableRows}
    </tbody>
  </table>
  <div class="note">These parent passwords have been reset for testing. Real parents keep using their own credentials — only the accounts above now use the listed test password.</div>

  <h2>2. Parent-side flow (each teacher, as the parent)</h2>
  <ol>
    <li>Log in with the school code, parent login ID and password above. You land in the parent portal.</li>
    <li>Open <strong>Transportation</strong> &rarr; <strong>Pickup Location</strong> tab &rarr; <strong>Set Location</strong>. Drop the pin at your home/area and submit for approval.</li>
    <li>While pending, the Track Vehicle tab hides live tracking and explains why.</li>
    <li>After the admin approves (section 3), reopen Transportation &rarr; <strong>Track Vehicle</strong>: the embedded map shows the moving bus marker, the destination pin, and the amber route line. No Google Maps window opens.</li>
    <li>Open <strong>Fees</strong>. Transport appears as its own line item once the admin generates transport charges (section 4).</li>
    <li>In Fees &rarr; <strong>Payment History</strong>: a cash payment shows a <strong>Final Receipt</strong> link. A UPI/online/bank payment shows the provisional notice instead — <em>“Provisional — not the final receipt. The amount paid is not reconciled yet.”</em> The final receipt appears only after reconciliation.</li>
  </ol>

  <h2>3. Admin-side flow (school admin runs this)</h2>
  <ol>
    <li>Log in to the admin portal &rarr; <strong>Transportation &rarr; Location Requests</strong>. Approve each submitted parent location. Approved parents immediately get live tracking.</li>
    <li><strong>Routes &amp; Stops</strong>: confirm the route has <strong>To (School)</strong> latitude/longitude filled so the morning map shows the school pin.</li>
    <li>Driver portal for the live-map test: <code>https://oakit.silveroakjuniors.in/transport/login</code> with school code <code>${esc(sojs.subdomain)}</code>, driver login ID <code>${esc(driver_phone || 'see Drivers tab')}</code>, password <code>${DRIVER_PASSWORD}</code>. Start the trip (browser asks for location — allow it), keep the tab open, and the parent map follows the bus.</li>
  </ol>

  <h2>4. Transport fee test flow (admin)</h2>
  <ol>
    <li><strong>Transportation &rarr; Fees &rarr; Add Fee Plan</strong>: create a monthly plan (e.g. Rs 2,500) and optionally a quarterly or yearly plan. A route-specific plan overrides the school default for that route.</li>
    <li>Use <strong>Generate charges</strong> with the frequency and period start. Every active enrolment gets the full-period amount — a child who joined mid-month is still charged the full month.</li>
    <li>Optional: apply the single <strong>Concession</strong> on a charge (amount + reason). It reduces the parent’s outstanding balance and shows on the parent invoice.</li>
    <li><strong>Record Payment</strong> on a charge: cash releases the final receipt immediately; UPI/online/bank records the payment and the parent only sees the provisional disclaimer until reconciliation.</li>
    <li>Reconcile the non-cash payment in the financial module (<strong>Fees &rarr; Reconciliation</strong>). After reconciliation the parent’s Payment History switches to a <strong>Final Receipt</strong> link.</li>
  </ol>

  <h2>5. What to verify</h2>
  <div class="card">
    <ul>
      <li>Parent sees only the in-app tracking map — no external Google Maps links anywhere.</li>
      <li>Bus marker animates and the map follows it while the driver trip is running with GPS on.</li>
      <li>Destination pin: school in the morning, the child’s approved drop location in the afternoon.</li>
      <li>Transport fee line item appears in the parent Fees tab after generation.</li>
      <li>Provisional receipt disclaimer appears for unreconciled payments; final receipt only after reconciliation.</li>
    </ul>
  </div>
</div></body>
</html>
`;

  const docPath = path.join(__dirname, '../docs/transport-testing-guide.html');
  fs.writeFileSync(docPath, html);
  const publicPath = path.join(__dirname, '../apps/frontend/public/transport-testing-guide.html');
  fs.writeFileSync(publicPath, html);

  console.log('SOJS school:', sojs.subdomain, '| SOJ school:', soj.subdomain);
  console.log('Route:', route.name, '| vehicle:', route.registration_number, '| driver user:', driver_phone);
  console.log('Seeded parents:', rows.length, '| trips ensured for', today);
  console.log('\nTeacher -> parent mapping:');
  rows.forEach(r => console.log(`  ${r.teacher} -> ${r.parent_mobile} / ${r.password} | ${r.student_name} (${r.class_name}) | ${r.route_name}`));
  console.log('\nGuide written to docs/transport-testing-guide.html and apps/frontend/public/transport-testing-guide.html');
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); })
  .finally(() => pool.end());
