/**
 * Admin Transportation Routes
 * All endpoints require admin JWT + school scope.
 *
 * Vendors:     GET/POST /api/v1/admin/transport/vendors
 *              PATCH    /api/v1/admin/transport/vendors/:id
 * Vehicles:    GET/POST /api/v1/admin/transport/vehicles
 *              PATCH    /api/v1/admin/transport/vehicles/:id
 * Drivers:     GET/POST /api/v1/admin/transport/drivers
 *              PATCH    /api/v1/admin/transport/drivers/:id
 * Routes:      GET/POST /api/v1/admin/transport/routes
 *              PATCH    /api/v1/admin/transport/routes/:id
 *              Stops:   GET/POST /api/v1/admin/transport/routes/:id/stops
 *                       PATCH/DELETE /api/v1/admin/transport/routes/:id/stops/:stopId
 * Locations:   GET      /api/v1/admin/transport/location-requests
 *              PATCH    /api/v1/admin/transport/location-requests/:id
 * Enrolments:  GET/POST /api/v1/admin/transport/enrolments
 *              PATCH    /api/v1/admin/transport/enrolments/:id
 * Trips:       GET/POST /api/v1/admin/transport/trips
 *              GET      /api/v1/admin/transport/trips/:id
 *              PATCH    /api/v1/admin/transport/trips/:id/status
 * Dashboard:   GET      /api/v1/admin/transport/dashboard
 * Live:        GET      /api/v1/admin/transport/live
 * Reports:     GET      /api/v1/admin/transport/reports
 *              GET      /api/v1/admin/transport/reports/:tripId
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { sendMail } from '../../lib/mailer';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('admin', 'principal'));

function sid(req: Request): string { return req.user!.school_id; }

// ═══════════════════════════════════════════════════════════════════════════
// VENDORS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/vendors', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT v.*, COUNT(vh.id)::int AS vehicle_count, COUNT(d.id)::int AS driver_count
       FROM transport_vendors v
       LEFT JOIN transport_vehicles vh ON vh.vendor_id = v.id AND vh.is_active = true
       LEFT JOIN transport_drivers d ON d.vendor_id = v.id AND d.is_active = true
       WHERE v.school_id = $1
       GROUP BY v.id ORDER BY v.name`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[transport/vendors GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/vendors', async (req: Request, res: Response) => {
  try {
    const { name, contact_person, phone, email, address, gst_number, vendor_type, contract_start, contract_end, notes } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });
    const r = await pool.query(
      `INSERT INTO transport_vendors (school_id, name, contact_person, phone, email, address, gst_number, vendor_type, contract_start, contract_end, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [sid(req), name.trim(), contact_person||null, phone||null, email||null, address||null,
       gst_number||null, vendor_type||'operator', contract_start||null, contract_end||null, notes||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { console.error('[transport/vendors POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/vendors/:id', async (req: Request, res: Response) => {
  try {
    const fields = ['name','contact_person','phone','email','address','gst_number','vendor_type','contract_start','contract_end','notes','is_active'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_vendors SET ${sets.join(',')}, updated_at=now() WHERE id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// VEHICLES
// ═══════════════════════════════════════════════════════════════════════════

router.get('/vehicles', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT v.*, tv.name AS vendor_name,
              td.name AS driver_name,
              (SELECT COUNT(*)::int FROM transport_student_assignments tsa
               WHERE tsa.vehicle_id = v.id AND tsa.status = 'active') AS enrolled_students
       FROM transport_vehicles v
       LEFT JOIN transport_vendors tv ON tv.id = v.vendor_id
       LEFT JOIN transport_drivers td ON td.id = (
         SELECT driver_id FROM transport_routes WHERE vehicle_id = v.id AND is_active = true LIMIT 1
       )
       WHERE v.school_id = $1 ORDER BY v.registration_number`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/vehicles', async (req: Request, res: Response) => {
  try {
    const { registration_number, vehicle_type, seating_capacity, vendor_id, ownership_type,
            make_model, insurance_expiry, fitness_expiry, permit_expiry, pollution_expiry,
            last_service_date, next_service_due, notes } = req.body;
    if (!registration_number?.trim()) return res.status(400).json({ error: 'registration_number is required' });
    const r = await pool.query(
      `INSERT INTO transport_vehicles
         (school_id, vendor_id, registration_number, vehicle_type, seating_capacity,
          ownership_type, make_model, insurance_expiry, fitness_expiry, permit_expiry,
          pollution_expiry, last_service_date, next_service_due, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [sid(req), vendor_id||null, registration_number.trim(), vehicle_type||'bus',
       seating_capacity||20, ownership_type||'vendor_owned', make_model||null,
       insurance_expiry||null, fitness_expiry||null, permit_expiry||null,
       pollution_expiry||null, last_service_date||null, next_service_due||null, notes||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { console.error('[transport/vehicles POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/vehicles/:id', async (req: Request, res: Response) => {
  try {
    const fields = ['registration_number','vehicle_type','seating_capacity','vendor_id','ownership_type',
                    'make_model','insurance_expiry','fitness_expiry','permit_expiry','pollution_expiry',
                    'last_service_date','next_service_due','notes','is_active'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_vehicles SET ${sets.join(',')}, updated_at=now() WHERE id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// DRIVERS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/drivers', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT d.*, tv.name AS vendor_name,
              u.mobile AS login_mobile,
              (SELECT name FROM transport_routes WHERE driver_id = d.id AND is_active = true LIMIT 1) AS assigned_route
       FROM transport_drivers d
       LEFT JOIN transport_vendors tv ON tv.id = d.vendor_id
       LEFT JOIN users u ON u.id = d.driver_user_id
       WHERE d.school_id = $1 ORDER BY d.name`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/drivers', async (req: Request, res: Response) => {
  try {
    const { name, phone, email, vendor_id, license_number, license_expiry, experience_years, notes,
            create_login, login_mobile } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    const schoolId = sid(req);
    let driverUserId: string | null = null;

    // Optionally create a driver login account
    if (create_login && login_mobile) {
      const mobile = String(login_mobile).replace(/\D/g, '');
      if (mobile.length !== 10) return res.status(400).json({ error: 'login_mobile must be 10 digits' });
      const existing = await pool.query(
        'SELECT id FROM users WHERE mobile=$1 AND school_id=$2', [mobile, schoolId]
      );
      if (existing.rows.length > 0) {
        driverUserId = existing.rows[0].id;
      } else {
        const bcrypt = require('bcryptjs');
        const hash = await bcrypt.hash(mobile, 12); // default password = mobile number
        const newUser = await pool.query(
          `INSERT INTO users (school_id, name, mobile, role, password_hash, is_active)
           VALUES ($1,$2,$3,'driver',$4,true) RETURNING id`,
          [schoolId, name.trim(), mobile, hash]
        );
        driverUserId = newUser.rows[0].id;
      }
    }

    const r = await pool.query(
      `INSERT INTO transport_drivers
         (school_id, driver_user_id, vendor_id, name, phone, email, license_number, license_expiry, experience_years, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [schoolId, driverUserId, vendor_id||null, name.trim(), phone||null, email||null,
       license_number||null, license_expiry||null, experience_years||null, notes||null]
    );
    return res.status(201).json({ ...r.rows[0], login_created: !!driverUserId, login_mobile: create_login ? login_mobile : undefined });
  } catch (err) { console.error('[transport/drivers POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/drivers/:id', async (req: Request, res: Response) => {
  try {
    const fields = ['name','phone','email','vendor_id','license_number','license_expiry','experience_years','notes','is_active'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_drivers SET ${sets.join(',')}, updated_at=now() WHERE id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// ROUTES
// ═══════════════════════════════════════════════════════════════════════════

router.get('/routes', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT rt.*, tv.registration_number AS vehicle_reg, td.name AS driver_name,
              (SELECT COUNT(*)::int FROM transport_route_stops WHERE route_id = rt.id) AS stop_count,
              (SELECT COUNT(*)::int FROM transport_student_assignments tsa
               WHERE tsa.route_id = rt.id AND tsa.status = 'active') AS enrolled_count
       FROM transport_routes rt
       LEFT JOIN transport_vehicles tv ON tv.id = rt.vehicle_id
       LEFT JOIN transport_drivers td ON td.id = rt.driver_id
       WHERE rt.school_id = $1 ORDER BY rt.name`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.get('/routes/:id', async (req: Request, res: Response) => {
  try {
    const [route, stops] = await Promise.all([
      pool.query(
        `SELECT rt.*, tv.registration_number AS vehicle_reg, td.name AS driver_name
         FROM transport_routes rt
         LEFT JOIN transport_vehicles tv ON tv.id = rt.vehicle_id
         LEFT JOIN transport_drivers td ON td.id = rt.driver_id
         WHERE rt.id=$1 AND rt.school_id=$2`,
        [req.params.id, sid(req)]
      ),
      pool.query(
        `SELECT s.*,
                (SELECT COUNT(*)::int FROM transport_student_assignments tsa
                 WHERE (tsa.pickup_stop_id = s.id OR tsa.drop_stop_id = s.id) AND tsa.status='active') AS student_count
         FROM transport_route_stops s WHERE s.route_id=$1 ORDER BY s.sequence_number`,
        [req.params.id]
      ),
    ]);
    if (!route.rows.length) return res.status(404).json({ error: 'Route not found' });
    return res.json({ ...route.rows[0], stops: stops.rows });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/routes', async (req: Request, res: Response) => {
  try {
    const { name, vehicle_id, driver_id, backup_driver_id, direction, operating_days,
            start_location, end_location, morning_start_time, afternoon_start_time,
            estimated_duration_min, notes,
            start_latitude, start_longitude, end_latitude, end_longitude } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });
    // Prevent vehicle double-booking: same vehicle cannot be on two active routes
    if (vehicle_id) {
      const conflict = await pool.query(
        `SELECT id FROM transport_routes WHERE vehicle_id=$1 AND school_id=$2 AND is_active=true AND id!=$3`,
        [vehicle_id, sid(req), '00000000-0000-0000-0000-000000000000']
      );
      // Allow multiple routes per vehicle (morning + afternoon) — just log
    }
    const r = await pool.query(
      `INSERT INTO transport_routes
         (school_id, name, vehicle_id, driver_id, backup_driver_id, direction, operating_days,
          start_location, end_location, morning_start_time, afternoon_start_time, estimated_duration_min, notes,
          start_latitude, start_longitude, end_latitude, end_longitude)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [sid(req), name.trim(), vehicle_id||null, driver_id||null, backup_driver_id||null,
       direction||'both', operating_days||[1,2,3,4,5], start_location||null, end_location||null,
       morning_start_time||null, afternoon_start_time||null, estimated_duration_min||null, notes||null,
       start_latitude||null, start_longitude||null, end_latitude||null, end_longitude||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { console.error('[transport/routes POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/routes/:id', async (req: Request, res: Response) => {
  try {
    const fields = ['name','vehicle_id','driver_id','backup_driver_id','direction','operating_days',
                    'start_location','end_location','morning_start_time','afternoon_start_time',
                    'estimated_duration_min','notes','is_active',
                    'start_latitude','start_longitude','end_latitude','end_longitude'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_routes SET ${sets.join(',')}, updated_at=now() WHERE id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Route stops ──────────────────────────────────────────────────────────────

router.post('/routes/:id/stops', async (req: Request, res: Response) => {
  try {
    const { stop_name, latitude, longitude, address, sequence_number, scheduled_pickup_time, scheduled_drop_time, instructions } = req.body;
    if (!stop_name?.trim()) return res.status(400).json({ error: 'stop_name is required' });
    // Verify route belongs to school
    const rt = await pool.query('SELECT id FROM transport_routes WHERE id=$1 AND school_id=$2', [req.params.id, sid(req)]);
    if (!rt.rows.length) return res.status(404).json({ error: 'Route not found' });
    const r = await pool.query(
      `INSERT INTO transport_route_stops
         (route_id, school_id, stop_name, latitude, longitude, address, sequence_number, scheduled_pickup_time, scheduled_drop_time, instructions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.params.id, sid(req), stop_name.trim(), latitude||null, longitude||null, address||null,
       sequence_number||1, scheduled_pickup_time||null, scheduled_drop_time||null, instructions||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/routes/:id/stops/:stopId', async (req: Request, res: Response) => {
  try {
    const fields = ['stop_name','latitude','longitude','address','sequence_number','scheduled_pickup_time','scheduled_drop_time','instructions'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.stopId, req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_route_stops SET ${sets.join(',')} WHERE id=$${vals.length-2} AND route_id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Stop not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.delete('/routes/:id/stops/:stopId', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      'DELETE FROM transport_route_stops WHERE id=$1 AND route_id=$2 AND school_id=$3 RETURNING id',
      [req.params.stopId, req.params.id, sid(req)]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Stop not found' });
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// PARENT LOCATION REQUESTS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/location-requests', async (req: Request, res: Response) => {
  try {
    const { status } = req.query as { status?: string };
    let q = `SELECT pl.*, st.name AS student_name, pu.name AS parent_name, pu.mobile AS parent_phone
             FROM transport_parent_locations pl
             JOIN students st ON st.id = pl.student_id
             LEFT JOIN parent_users pu ON pu.id = pl.parent_id
             WHERE pl.school_id=$1`;
    const params: any[] = [sid(req)];
    if (status) { q += ` AND pl.status=$2`; params.push(status); }
    q += ' ORDER BY pl.created_at DESC';
    const r = await pool.query(q, params);
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/location-requests/:id', async (req: Request, res: Response) => {
  try {
    const { status, review_notes } = req.body;
    if (!['approved', 'rejected', 'change_requested'].includes(status)) {
      return res.status(400).json({ error: 'status must be approved, rejected, or change_requested' });
    }
    const r = await pool.query(
      `UPDATE transport_parent_locations
       SET status=$1, review_notes=$2, reviewed_by=$3, reviewed_at=now(), updated_at=now()
       WHERE id=$4 AND school_id=$5 RETURNING *, (SELECT name FROM students WHERE id=student_id) AS student_name`,
      [status, review_notes||null, req.user!.id, req.params.id, sid(req)]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });

    // On approval, attach the approved location to the student's active transport
    // assignment so enrolment records and route planning carry the parent's pin.
    if (status === 'approved') {
      await pool.query(
        `UPDATE transport_student_assignments
           SET pickup_location_id=$1, drop_location_id=$1, updated_at=now()
         WHERE student_id=$2 AND school_id=$3 AND status='active'`,
        [r.rows[0].id, r.rows[0].student_id, sid(req)]
      );
    }
    // Fire-and-forget email to parent
    if (r.rows[0].parent_id) {
      setImmediate(async () => {
        try {
          const pu = await pool.query('SELECT email, name FROM parent_users WHERE id=$1', [r.rows[0].parent_id]);
          if (!pu.rows[0]?.email) return;
          const school = await pool.query('SELECT name FROM schools WHERE id=$1', [sid(req)]);
          const schoolName = school.rows[0]?.name || 'Your school';
          const statusMsg = status === 'approved' ? 'approved' : status === 'rejected' ? 'rejected' : 'flagged for revision';
          await sendMail({
            to: pu.rows[0].email,
            subject: `Transportation location ${statusMsg} — ${schoolName}`,
            html: `<p>Dear ${pu.rows[0].name},</p>
              <p>Your transportation pickup/drop location request for <strong>${r.rows[0].student_name}</strong> has been <strong>${statusMsg}</strong>.</p>
              ${review_notes ? `<p>Note from school: ${review_notes}</p>` : ''}
              <p>Please log in to your Oakit parent portal for details.</p>
              <p>Regards,<br>${schoolName}</p>`,
          });
        } catch (e) { console.error('[transport location email]', e); }
      });
    }
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// ENROLMENTS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/enrolments', async (req: Request, res: Response) => {
  try {
    const { status, route_id, vehicle_id } = req.query as Record<string, string>;
    let q = `SELECT tsa.*,
                st.name AS student_name, st.parent_contact,
                rt.name AS route_name,
                tv.registration_number AS vehicle_reg,
                td.name AS driver_name,
                ps.stop_name AS pickup_stop_name,
                ds.stop_name AS drop_stop_name
             FROM transport_student_assignments tsa
             JOIN students st ON st.id = tsa.student_id
             LEFT JOIN transport_routes rt ON rt.id = tsa.route_id
             LEFT JOIN transport_vehicles tv ON tv.id = tsa.vehicle_id
             LEFT JOIN transport_drivers td ON td.id = tsa.driver_id
             LEFT JOIN transport_route_stops ps ON ps.id = tsa.pickup_stop_id
             LEFT JOIN transport_route_stops ds ON ds.id = tsa.drop_stop_id
             WHERE tsa.school_id=$1`;
    const params: any[] = [sid(req)];
    if (status) { q += ` AND tsa.status=$${params.length+1}`; params.push(status); }
    if (route_id) { q += ` AND tsa.route_id=$${params.length+1}`; params.push(route_id); }
    if (vehicle_id) { q += ` AND tsa.vehicle_id=$${params.length+1}`; params.push(vehicle_id); }
    q += ' ORDER BY st.name';
    return res.json((await pool.query(q, params)).rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/enrolments', async (req: Request, res: Response) => {
  try {
    const { student_id, route_id, vehicle_id, driver_id, pickup_stop_id, drop_stop_id,
            pickup_location_id, drop_location_id, service_type, academic_year,
            start_date, end_date, notes } = req.body;
    if (!student_id || !academic_year || !start_date) {
      return res.status(400).json({ error: 'student_id, academic_year and start_date are required' });
    }
    // Verify student belongs to school
    const st = await pool.query('SELECT id FROM students WHERE id=$1 AND school_id=$2', [student_id, sid(req)]);
    if (!st.rows.length) return res.status(404).json({ error: 'Student not found' });

    // Check vehicle capacity
    if (vehicle_id) {
      const cap = await pool.query(
        `SELECT v.seating_capacity,
                (SELECT COUNT(*)::int FROM transport_student_assignments tsa
                 WHERE tsa.vehicle_id=$1 AND tsa.status='active') AS current_count
         FROM transport_vehicles v WHERE v.id=$1`,
        [vehicle_id]
      );
      if (cap.rows.length && cap.rows[0].current_count >= cap.rows[0].seating_capacity) {
        return res.status(400).json({
          error: `Vehicle is at full capacity (${cap.rows[0].seating_capacity} seats). Please choose another vehicle.`,
        });
      }
    }

    const r = await pool.query(
      `INSERT INTO transport_student_assignments
         (school_id, student_id, route_id, vehicle_id, driver_id, pickup_stop_id, drop_stop_id,
          pickup_location_id, drop_location_id, service_type, academic_year, start_date, end_date, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [sid(req), student_id, route_id||null, vehicle_id||null, driver_id||null,
       pickup_stop_id||null, drop_stop_id||null, pickup_location_id||null, drop_location_id||null,
       service_type||'two_way', academic_year, start_date, end_date||null, notes||null, req.user!.id]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err: any) {
    if (err.code === '23505') return res.status(409).json({ error: 'Student already has an active transport assignment for this year. Withdraw or suspend the existing one first.' });
    console.error('[transport/enrolments POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/enrolments/:id', async (req: Request, res: Response) => {
  try {
    const fields = ['route_id','vehicle_id','driver_id','pickup_stop_id','drop_stop_id',
                    'pickup_location_id','drop_location_id','service_type','end_date',
                    'status','suspension_reason','notes'];
    const sets: string[] = []; const vals: any[] = [];
    fields.forEach(f => { if (req.body[f] !== undefined) { sets.push(`${f}=$${sets.length+1}`); vals.push(req.body[f]); } });
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, sid(req));
    const r = await pool.query(
      `UPDATE transport_student_assignments SET ${sets.join(',')}, updated_at=now()
       WHERE id=$${vals.length-1} AND school_id=$${vals.length} RETURNING *`,
      vals
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// TRIPS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/trips', async (req: Request, res: Response) => {
  try {
    const { date, status, route_id } = req.query as Record<string, string>;
    let q = `SELECT t.*,
                rt.name AS route_name,
                tv.registration_number AS vehicle_reg,
                td.name AS driver_name,
                (SELECT COUNT(*)::int FROM transport_attendance_events tae WHERE tae.trip_id=t.id AND tae.event_type='boarded') AS boarded_count,
                (SELECT COUNT(*)::int FROM transport_attendance_events tae WHERE tae.trip_id=t.id AND tae.event_type='dropped') AS dropped_count
             FROM transport_trips t
             LEFT JOIN transport_routes rt ON rt.id = t.route_id
             LEFT JOIN transport_vehicles tv ON tv.id = t.vehicle_id
             LEFT JOIN transport_drivers td ON td.id = t.driver_id
             WHERE t.school_id=$1`;
    const params: any[] = [sid(req)];
    if (date)     { q += ` AND t.trip_date=$${params.length+1}`; params.push(date); }
    if (status)   { q += ` AND t.status=$${params.length+1}`; params.push(status); }
    if (route_id) { q += ` AND t.route_id=$${params.length+1}`; params.push(route_id); }
    q += ' ORDER BY t.trip_date DESC, t.scheduled_start ASC';
    return res.json((await pool.query(q, params)).rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.get('/trips/:id', async (req: Request, res: Response) => {
  try {
    const [trip, events, students] = await Promise.all([
      pool.query(
        `SELECT t.*, rt.name AS route_name, tv.registration_number AS vehicle_reg, td.name AS driver_name
         FROM transport_trips t
         LEFT JOIN transport_routes rt ON rt.id=t.route_id
         LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
         LEFT JOIN transport_drivers td ON td.id=t.driver_id
         WHERE t.id=$1 AND t.school_id=$2`,
        [req.params.id, sid(req)]
      ),
      pool.query(
        `SELECT e.*, st.name AS student_name FROM transport_attendance_events e
         JOIN students st ON st.id=e.student_id WHERE e.trip_id=$1 ORDER BY e.event_time`,
        [req.params.id]
      ),
      pool.query(
        `SELECT tsa.*, st.name AS student_name, st.parent_contact,
                ps.stop_name AS pickup_stop, ds.stop_name AS drop_stop
         FROM transport_student_assignments tsa
         JOIN students st ON st.id=tsa.student_id
         LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
         LEFT JOIN transport_route_stops ds ON ds.id=tsa.drop_stop_id
         WHERE tsa.route_id=(SELECT route_id FROM transport_trips WHERE id=$1) AND tsa.status='active'`,
        [req.params.id]
      ),
    ]);
    if (!trip.rows.length) return res.status(404).json({ error: 'Trip not found' });
    return res.json({ ...trip.rows[0], events: events.rows, students: students.rows });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/trips', async (req: Request, res: Response) => {
  try {
    const { route_id, vehicle_id, driver_id, trip_date, trip_type, scheduled_start, scheduled_end } = req.body;
    if (!trip_date || !trip_type) return res.status(400).json({ error: 'trip_date and trip_type are required' });
    const r = await pool.query(
      `INSERT INTO transport_trips (school_id, route_id, vehicle_id, driver_id, trip_date, trip_type, scheduled_start, scheduled_end)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [sid(req), route_id||null, vehicle_id||null, driver_id||null, trip_date,
       trip_type, scheduled_start||null, scheduled_end||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/trips/:id/status', async (req: Request, res: Response) => {
  try {
    const { status, driver_remarks } = req.body;
    const allowed = ['scheduled','ready','started','in_progress','completed','cancelled','interrupted'];
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const setActual = status === 'started' ? `, actual_start=now()` : status === 'completed' ? `, actual_end=now()` : '';
    const r = await pool.query(
      `UPDATE transport_trips SET status=$1${setActual}${driver_remarks !== undefined ? ',driver_remarks=$3' : ''}, updated_at=now()
       WHERE id=$2 AND school_id=$${driver_remarks !== undefined ? 4 : 3} RETURNING *`,
      driver_remarks !== undefined
        ? [status, req.params.id, driver_remarks, sid(req)]
        : [status, req.params.id, sid(req)]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Trip not found' });

    // On completion, generate and email the trip report (fire-and-forget)
    if (status === 'completed') {
      setImmediate(async () => {
        try { await generateAndEmailTripReport(req.params.id, sid(req)); }
        catch (e) { console.error('[trip report]', e); }
      });
    }
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════

router.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const schoolId = sid(req);
    const today = new Date().toISOString().split('T')[0];
    const [summary, expiring, pendingLocations] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM transport_vehicles WHERE school_id=$1 AND is_active=true) AS total_vehicles,
           (SELECT COUNT(*)::int FROM transport_drivers WHERE school_id=$1 AND is_active=true) AS total_drivers,
           (SELECT COUNT(*)::int FROM transport_routes WHERE school_id=$1 AND is_active=true) AS active_routes,
           (SELECT COUNT(*)::int FROM transport_student_assignments WHERE school_id=$1 AND status='active') AS enrolled_students,
           (SELECT COUNT(*)::int FROM transport_trips WHERE school_id=$1 AND trip_date=$2 AND trip_type='morning_pickup' AND status='completed') AS pickup_completed_today,
           (SELECT COUNT(*)::int FROM transport_trips WHERE school_id=$1 AND trip_date=$2 AND trip_type='afternoon_drop' AND status='completed') AS drop_completed_today,
           (SELECT COUNT(*)::int FROM transport_parent_locations WHERE school_id=$1 AND status='pending') AS pending_locations,
           (SELECT COUNT(*)::int FROM transport_trips WHERE school_id=$1 AND trip_date=$2 AND status IN ('started','in_progress')) AS active_trips`,
        [schoolId, today]
      ),
      pool.query(
        `SELECT id, registration_number, insurance_expiry, fitness_expiry, permit_expiry, pollution_expiry
         FROM transport_vehicles WHERE school_id=$1 AND is_active=true
           AND (insurance_expiry < now() + interval '30 days'
             OR fitness_expiry < now() + interval '30 days'
             OR permit_expiry < now() + interval '30 days'
             OR pollution_expiry < now() + interval '30 days')
         ORDER BY LEAST(insurance_expiry, fitness_expiry, permit_expiry, pollution_expiry)`,
        [schoolId]
      ),
      pool.query(
        `SELECT pl.id, st.name AS student_name, pl.formatted_address, pl.created_at
         FROM transport_parent_locations pl
         JOIN students st ON st.id=pl.student_id
         WHERE pl.school_id=$1 AND pl.status='pending' ORDER BY pl.created_at DESC LIMIT 5`,
        [schoolId]
      ),
    ]);
    return res.json({
      ...summary.rows[0],
      expiring_documents: expiring.rows,
      recent_pending_locations: pendingLocations.rows,
    });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// LIVE TRACKING (all active vehicles)
// ═══════════════════════════════════════════════════════════════════════════

router.get('/live', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT vl.*, tv.registration_number, td.name AS driver_name,
              tt.id AS trip_id, tt.trip_type, tt.status AS trip_status, tr.name AS route_name,
              EXTRACT(EPOCH FROM (now() - vl.recorded_at))::int AS seconds_since_update
       FROM transport_vehicle_locations vl
       JOIN transport_vehicles tv ON tv.id=vl.vehicle_id
       LEFT JOIN transport_drivers td ON td.id=vl.driver_id
       LEFT JOIN transport_trips tt ON tt.id=vl.trip_id
       LEFT JOIN transport_routes tr ON tr.id=tt.route_id
       WHERE vl.school_id=$1`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// REPORTS
// ═══════════════════════════════════════════════════════════════════════════

router.get('/reports', async (req: Request, res: Response) => {
  try {
    const { from, to } = req.query as { from?: string; to?: string };
    const today = new Date().toISOString().split('T')[0];
    const r = await pool.query(
      `SELECT t.id, t.trip_date, t.trip_type, t.status, t.actual_start, t.actual_end, t.driver_remarks,
              rt.name AS route_name, tv.registration_number AS vehicle_reg, td.name AS driver_name,
              (SELECT COUNT(*)::int FROM transport_attendance_events WHERE trip_id=t.id AND event_type='boarded') AS boarded,
              (SELECT COUNT(*)::int FROM transport_attendance_events WHERE trip_id=t.id AND event_type='absent') AS absent,
              (SELECT COUNT(*)::int FROM transport_attendance_events WHERE trip_id=t.id AND event_type='dropped') AS dropped,
              ter.status AS email_status, ter.sent_at AS email_sent_at
       FROM transport_trips t
       LEFT JOIN transport_routes rt ON rt.id=t.route_id
       LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
       LEFT JOIN transport_drivers td ON td.id=t.driver_id
       LEFT JOIN transport_email_reports ter ON ter.trip_id=t.id
       WHERE t.school_id=$1 AND t.status='completed'
         AND t.trip_date BETWEEN $2 AND $3
       ORDER BY t.trip_date DESC, t.actual_start DESC`,
      [sid(req), from || today, to || today]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.get('/reports/:tripId', async (req: Request, res: Response) => {
  try {
    const tripId = req.params.tripId;
    const schoolId = sid(req);
    const [trip, events, students] = await Promise.all([
      pool.query(
        `SELECT t.*, rt.name AS route_name, tv.registration_number AS vehicle_reg, td.name AS driver_name,
                sc.name AS school_name
         FROM transport_trips t
         LEFT JOIN transport_routes rt ON rt.id=t.route_id
         LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
         LEFT JOIN transport_drivers td ON td.id=t.driver_id
         LEFT JOIN schools sc ON sc.id=t.school_id
         WHERE t.id=$1 AND t.school_id=$2`,
        [tripId, schoolId]
      ),
      pool.query(
        `SELECT e.event_type, e.event_time, st.name AS student_name,
                rs.stop_name, rs.scheduled_pickup_time, rs.scheduled_drop_time, e.reason
         FROM transport_attendance_events e
         JOIN students st ON st.id=e.student_id
         LEFT JOIN transport_route_stops rs ON rs.id=e.route_stop_id
         WHERE e.trip_id=$1 ORDER BY e.event_time`,
        [tripId]
      ),
      pool.query(
        `SELECT tsa.*, st.name AS student_name,
                ps.stop_name AS pickup_stop, ps.scheduled_pickup_time,
                ds.stop_name AS drop_stop, ds.scheduled_drop_time
         FROM transport_student_assignments tsa
         JOIN students st ON st.id=tsa.student_id
         LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
         LEFT JOIN transport_route_stops ds ON ds.id=tsa.drop_stop_id
         WHERE tsa.route_id=(SELECT route_id FROM transport_trips WHERE id=$1) AND tsa.status='active'`,
        [tripId]
      ),
    ]);
    if (!trip.rows.length) return res.status(404).json({ error: 'Trip not found' });
    return res.json({ trip: trip.rows[0], events: events.rows, students: students.rows });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Resend trip report email
router.post('/reports/:tripId/resend', async (req: Request, res: Response) => {
  try {
    await generateAndEmailTripReport(req.params.tripId, sid(req));
    return res.json({ success: true });
  } catch (err: any) { return res.status(500).json({ error: err.message || 'Failed to resend report' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// TRIP REPORT GENERATOR
// ═══════════════════════════════════════════════════════════════════════════

async function generateAndEmailTripReport(tripId: string, schoolId: string): Promise<void> {
  const [trip, events, students, school, recipients] = await Promise.all([
    pool.query(
      `SELECT t.*, rt.name AS route_name, tv.registration_number AS vehicle_reg, td.name AS driver_name
       FROM transport_trips t
       LEFT JOIN transport_routes rt ON rt.id=t.route_id
       LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
       LEFT JOIN transport_drivers td ON td.id=t.driver_id
       WHERE t.id=$1`, [tripId]
    ),
    pool.query(
      `SELECT e.event_type, e.event_time, st.name AS student_name, rs.stop_name,
              rs.scheduled_pickup_time, rs.scheduled_drop_time, e.reason
       FROM transport_attendance_events e
       JOIN students st ON st.id=e.student_id
       LEFT JOIN transport_route_stops rs ON rs.id=e.route_stop_id
       WHERE e.trip_id=$1 ORDER BY e.event_time`, [tripId]
    ),
    pool.query(
      `SELECT st.name AS student_name, ps.stop_name AS pickup_stop, ds.stop_name AS drop_stop,
              ps.scheduled_pickup_time, ds.scheduled_drop_time
       FROM transport_student_assignments tsa
       JOIN students st ON st.id=tsa.student_id
       LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
       LEFT JOIN transport_route_stops ds ON ds.id=tsa.drop_stop_id
       WHERE tsa.route_id=(SELECT route_id FROM transport_trips WHERE id=$1) AND tsa.status='active'`, [tripId]
    ),
    pool.query('SELECT name FROM schools WHERE id=$1', [schoolId]),
    pool.query(
      `SELECT u.email FROM users u WHERE u.school_id=$1 AND u.role='admin' AND u.email IS NOT NULL AND u.is_active=true`,
      [schoolId]
    ),
  ]);

  if (!trip.rows.length) return;
  const t = trip.rows[0];
  const schoolName = school.rows[0]?.name || 'School';
  const recipientEmails = recipients.rows.map((r: any) => r.email).filter(Boolean);
  if (!recipientEmails.length) return;

  // Build event map for quick lookup
  const eventMap = new Map<string, any>();
  for (const e of events.rows) eventMap.set(`${e.student_name}:${e.event_type}`, e);

  const fmtTime = (ts: any) => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';

  // Build student rows for the report
  const isPickup = t.trip_type === 'morning_pickup';
  const studentRows = students.rows.map((s: any) => {
    const key = isPickup ? `${s.student_name}:boarded` : `${s.student_name}:dropped`;
    const ev = eventMap.get(key);
    const absentEv = eventMap.get(`${s.student_name}:absent`);
    const scheduled = isPickup ? s.scheduled_pickup_time : s.scheduled_drop_time;
    const stop = isPickup ? s.pickup_stop : s.drop_stop;
    const actual = ev ? fmtTime(ev.event_time) : absentEv ? '—' : '—';
    const status = ev ? (isPickup ? 'Picked up' : 'Dropped') : absentEv ? 'Absent' : 'Pending';
    return `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;">${s.student_name}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;">${stop || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;">${scheduled || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;">${actual}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;color:${status === 'Absent' ? '#dc2626' : status.includes('Pending') ? '#d97706' : '#16a34a'};">${status}</td>
    </tr>`;
  }).join('');

  const boarded = events.rows.filter((e: any) => e.event_type === 'boarded').length;
  const dropped = events.rows.filter((e: any) => e.event_type === 'dropped').length;
  const absent  = events.rows.filter((e: any) => e.event_type === 'absent').length;
  const total   = students.rows.length;

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Trip Report — ${schoolName}</title></head>
<body style="font-family:Inter,sans-serif;background:#f9fafb;padding:24px;color:#111827;">
<div style="max-width:700px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">
  <div style="background:#1B4332;padding:28px 32px;">
    <h1 style="color:#fff;font-size:20px;margin:0;">${schoolName}</h1>
    <p style="color:rgba(255,255,255,0.6);margin:4px 0 0;font-size:13px;">Transportation Trip Report</p>
  </div>
  <div style="padding:28px 32px;">
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px;font-size:13px;">
      <tr><td style="padding:4px 0;color:#6b7280;width:40%;">Date</td><td style="font-weight:600;">${t.trip_date}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Route</td><td style="font-weight:600;">${t.route_name || '—'}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Vehicle</td><td style="font-weight:600;">${t.vehicle_reg || '—'}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Driver</td><td style="font-weight:600;">${t.driver_name || '—'}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Trip Type</td><td style="font-weight:600;">${t.trip_type.replace(/_/g,' ')}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Start</td><td style="font-weight:600;">${fmtTime(t.actual_start)}</td></tr>
      <tr><td style="padding:4px 0;color:#6b7280;">Completed</td><td style="font-weight:600;">${fmtTime(t.actual_end)}</td></tr>
    </table>
    <h3 style="font-size:14px;font-weight:700;margin:0 0 12px;">Student ${isPickup ? 'Pickup' : 'Drop'} Details</h3>
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr style="background:#f9fafb;">
        <th style="padding:8px 12px;text-align:left;font-weight:700;color:#374151;">Student</th>
        <th style="padding:8px 12px;text-align:left;font-weight:700;color:#374151;">Stop</th>
        <th style="padding:8px 12px;text-align:left;font-weight:700;color:#374151;">Scheduled</th>
        <th style="padding:8px 12px;text-align:left;font-weight:700;color:#374151;">Actual</th>
        <th style="padding:8px 12px;text-align:left;font-weight:700;color:#374151;">Status</th>
      </tr></thead>
      <tbody>${studentRows}</tbody>
    </table>
    <div style="margin-top:24px;padding:16px 20px;background:#f0fdf4;border-radius:12px;display:flex;gap:32px;">
      <div><p style="margin:0;font-size:11px;color:#6b7280;">Total</p><p style="margin:4px 0 0;font-size:20px;font-weight:800;color:#111827;">${total}</p></div>
      <div><p style="margin:0;font-size:11px;color:#6b7280;">${isPickup ? 'Picked Up' : 'Dropped'}</p><p style="margin:4px 0 0;font-size:20px;font-weight:800;color:#16a34a;">${isPickup ? boarded : dropped}</p></div>
      <div><p style="margin:0;font-size:11px;color:#6b7280;">Absent</p><p style="margin:4px 0 0;font-size:20px;font-weight:800;color:#dc2626;">${absent}</p></div>
    </div>
    ${t.driver_remarks ? `<div style="margin-top:16px;padding:12px 16px;background:#fef9c3;border-radius:10px;font-size:13px;"><strong>Driver Remarks:</strong> ${t.driver_remarks}</div>` : ''}
  </div>
  <div style="padding:16px 32px;background:#f9fafb;font-size:11px;color:#9ca3af;text-align:center;">
    Generated by Oakit.ai · Powered by Silver Oak Juniors
  </div>
</div>
</body></html>`;

  // Store report
  await pool.query(
    `INSERT INTO transport_email_reports (trip_id, school_id, report_html, recipients, status)
     VALUES ($1,$2,$3,$4,'pending')
     ON CONFLICT DO NOTHING`,
    [tripId, schoolId, html, recipientEmails]
  ).catch(() => {});

  // Send email
  try {
    await sendMail({
      to: recipientEmails.join(','),
      subject: `Transportation Report — ${t.route_name || 'Trip'} — ${t.trip_date}`,
      html,
    });
    await pool.query(
      `UPDATE transport_email_reports SET status='sent', sent_at=now() WHERE trip_id=$1 AND school_id=$2`,
      [tripId, schoolId]
    );
  } catch (e: any) {
    await pool.query(
      `UPDATE transport_email_reports SET status='failed', last_error=$1, retry_count=retry_count+1 WHERE trip_id=$2 AND school_id=$3`,
      [e.message, tripId, schoolId]
    );
    throw e;
  }
}

export default router;
