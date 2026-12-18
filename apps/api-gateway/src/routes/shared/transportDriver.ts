/**
 * Driver portal routes — authenticated with driver JWT (role = 'driver')
 *
 * POST /api/v1/transport/login             — driver login (public, no JWT)
 * GET  /api/v1/transport/driver/today      — today's trip + student list
 * POST /api/v1/transport/driver/trips/:id/start
 * POST /api/v1/transport/driver/trips/:id/complete
 * POST /api/v1/transport/driver/attendance — mark boarded/absent/dropped
 * POST /api/v1/transport/driver/gps        — submit location update(s)
 * POST /api/v1/transport/driver/incidents  — report incident
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard } from '../../middleware/auth';
import { loginThrottle } from '../../middleware/rateLimit';
import bcrypt from 'bcryptjs';
import { signToken } from '../../lib/jwt';

const router = Router();

// ── Driver login (public) ─────────────────────────────────────────────────────
router.post('/login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { school_code, mobile, password } = req.body;
    if (!mobile || !password) return res.status(400).json({ error: 'mobile and password are required' });

    // Resolve school_id from school_code (schools is keyed by subdomain)
    const schoolRow = await pool.query(
      `SELECT id FROM schools WHERE LOWER(subdomain)=LOWER($1)`,
      [school_code || '']
    );
    if (!schoolRow.rows.length) return res.status(401).json({ error: 'Invalid school code' });
    const schoolId = schoolRow.rows[0].id;

    // Find driver user account
    const userRow = await pool.query(
      `SELECT u.id, u.name, u.mobile, u.password_hash, u.is_active, td.id AS driver_id
       FROM users u
       JOIN transport_drivers td ON td.driver_user_id = u.id
       WHERE u.mobile=$1 AND u.school_id=$2 AND u.role='driver'`,
      [String(mobile).replace(/\D/g,''), schoolId]
    );
    if (!userRow.rows.length) return res.status(401).json({ error: 'Invalid credentials' });
    const user = userRow.rows[0];
    if (!user.is_active) return res.status(401).json({ error: 'Account is deactivated' });
    if (!user.password_hash) return res.status(401).json({ error: 'Password not set. Contact your school admin.' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = signToken({
      user_id: user.id,
      id: user.id,
      role: 'driver',
      school_id: schoolId,
      driver_id: user.driver_id,
      name: user.name,
    } as any);

    return res.json({ token, name: user.name, role: 'driver', driver_id: user.driver_id });
  } catch (err) { console.error('[transport/login]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── All routes below require driver JWT ───────────────────────────────────────
const driverRouter = Router();
driverRouter.use(jwtVerify, forceResetGuard, (req: any, res: Response, next: any) => {
  if (req.user?.role !== 'driver' || !req.user?.driver_id) {
    return res.status(403).json({ error: 'Driver access required' });
  }
  next();
});

function driverId(req: Request): string { return (req.user as any).driver_id; }
function schoolId(req: Request): string { return (req.user as any).school_id; }

// GET /driver/today — today's trip, route, and student list
driverRouter.get('/today', async (req: Request, res: Response) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const trips = await pool.query(
      `SELECT t.*, rt.name AS route_name, tv.registration_number AS vehicle_reg,
              rt.morning_start_time, rt.afternoon_start_time
       FROM transport_trips t
       LEFT JOIN transport_routes rt ON rt.id=t.route_id
       LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
       WHERE t.driver_id=$1 AND t.school_id=$2 AND t.trip_date=$3
         AND t.status NOT IN ('cancelled')
       ORDER BY t.scheduled_start`,
      [driverId(req), schoolId(req), today]
    );

    // For each trip, attach the student list from their assigned route
    const tripsWithStudents = await Promise.all(trips.rows.map(async (trip: any) => {
      if (!trip.route_id) return { ...trip, students: [] };
      const students = await pool.query(
        `SELECT tsa.id AS assignment_id, tsa.service_type,
                st.id AS student_id, st.name AS student_name, st.photo_path,
                ps.id AS pickup_stop_id, ps.stop_name AS pickup_stop, ps.sequence_number AS pickup_seq,
                ds.id AS drop_stop_id, ds.stop_name AS drop_stop,
                -- Latest attendance event for this student on this trip
                (SELECT event_type FROM transport_attendance_events
                 WHERE trip_id=$1 AND student_id=st.id ORDER BY event_time DESC LIMIT 1) AS last_event
         FROM transport_student_assignments tsa
         JOIN students st ON st.id=tsa.student_id
         LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
         LEFT JOIN transport_route_stops ds ON ds.id=tsa.drop_stop_id
         WHERE tsa.route_id=$2 AND tsa.status='active'
         ORDER BY ps.sequence_number, st.name`,
        [trip.id, trip.route_id]
      );
      return { ...trip, students: students.rows };
    }));

    return res.json({ date: today, trips: tripsWithStudents });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /driver/trips/:id/start
driverRouter.post('/trips/:id/start', async (req: Request, res: Response) => {
  try {
    const { latitude, longitude } = req.body || {};
    // Capture the trip start point: the driver's device GPS when available,
    // otherwise the route's school (To) coordinates. Used as the route origin
    // on the parent live tracking map.
    const route = await pool.query(
      `SELECT rt.end_latitude, rt.end_longitude, rt.start_latitude, rt.start_longitude
       FROM transport_trips t
       LEFT JOIN transport_routes rt ON rt.id = t.route_id
       WHERE t.id=$1 AND t.driver_id=$2 AND t.school_id=$3`,
      [req.params.id, driverId(req), schoolId(req)]
    );
    const rtRow = route.rows[0] || {};
    const startLat = latitude ?? rtRow.end_latitude ?? rtRow.start_latitude ?? null;
    const startLng = longitude ?? rtRow.end_longitude ?? rtRow.start_longitude ?? null;
    const r = await pool.query(
      `UPDATE transport_trips SET status='started', actual_start=now(),
         start_latitude=$4, start_longitude=$5, updated_at=now()
       WHERE id=$1 AND driver_id=$2 AND school_id=$3 AND status IN ('scheduled','ready')
       RETURNING *`,
      [req.params.id, driverId(req), schoolId(req), startLat, startLng]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Trip not found or already started' });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /driver/trips/:id/complete
driverRouter.post('/trips/:id/complete', async (req: Request, res: Response) => {
  try {
    const { driver_remarks } = req.body;
    const r = await pool.query(
      `UPDATE transport_trips SET status='completed', actual_end=now(),
         driver_remarks=COALESCE($3, driver_remarks), updated_at=now()
       WHERE id=$1 AND driver_id=$2 AND school_id=$4 AND status IN ('started','in_progress')
       RETURNING *`,
      [req.params.id, driverId(req), driver_remarks||null, schoolId(req)]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Trip not found or not in progress' });
    // Fire report generation inline (no separate helper needed)
    setImmediate(async () => {
      try {
        // Minimal inline report trigger — the full report runs from admin route
        // Update trip status only; admin resend triggers full report if needed
        console.log(`[transport] trip ${req.params.id} completed by driver`);
      } catch (e) { console.error('[trip report driver]', e); }
    });
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /driver/attendance — mark a student event
driverRouter.post('/attendance', async (req: Request, res: Response) => {
  try {
    const { trip_id, student_id, event_type, route_stop_id, latitude, longitude, reason } = req.body;
    if (!trip_id || !student_id || !event_type) {
      return res.status(400).json({ error: 'trip_id, student_id and event_type are required' });
    }
    if (!['boarded', 'absent', 'dropped', 'exception'].includes(event_type)) {
      return res.status(400).json({ error: 'Invalid event_type' });
    }
    // Verify trip belongs to this driver
    const trip = await pool.query(
      'SELECT id, status FROM transport_trips WHERE id=$1 AND driver_id=$2 AND school_id=$3',
      [trip_id, driverId(req), schoolId(req)]
    );
    if (!trip.rows.length) return res.status(403).json({ error: 'Trip not found' });
    if (!['started','in_progress'].includes(trip.rows[0].status)) {
      return res.status(400).json({ error: 'Trip is not active' });
    }
    // Business rule: cannot drop before boarding (unless exception)
    if (event_type === 'dropped') {
      const boarded = await pool.query(
        `SELECT id FROM transport_attendance_events WHERE trip_id=$1 AND student_id=$2 AND event_type='boarded'`,
        [trip_id, student_id]
      );
      if (!boarded.rows.length && reason !== 'exception') {
        return res.status(400).json({ error: 'Student must be boarded before being marked as dropped' });
      }
    }
    // Mark trip as in_progress once first attendance recorded
    await pool.query(
      `UPDATE transport_trips SET status='in_progress' WHERE id=$1 AND status='started'`,
      [trip_id]
    );
    const r = await pool.query(
      `INSERT INTO transport_attendance_events
         (trip_id, student_id, school_id, driver_id, event_type, event_time, route_stop_id, latitude, longitude, reason)
       VALUES ($1,$2,$3,$4,$5,now(),$6,$7,$8,$9) RETURNING *`,
      [trip_id, student_id, schoolId(req), driverId(req), event_type,
       route_stop_id||null, latitude||null, longitude||null, reason||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /driver/gps — submit location update(s)
driverRouter.post('/gps', async (req: Request, res: Response) => {
  try {
    const { vehicle_id, trip_id, locations } = req.body;
    if (!vehicle_id || !Array.isArray(locations) || !locations.length) {
      return res.status(400).json({ error: 'vehicle_id and locations array are required' });
    }
    const did = driverId(req);
    const sid = schoolId(req);

    // Insert GPS history (all points)
    for (const loc of locations) {
      if (!loc.latitude || !loc.longitude || !loc.recorded_at) continue;
      await pool.query(
        `INSERT INTO transport_gps_history (vehicle_id, school_id, driver_id, trip_id, latitude, longitude, accuracy, speed, heading, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [vehicle_id, sid, did, trip_id||null,
         loc.latitude, loc.longitude, loc.accuracy||null, loc.speed||null, loc.heading||null,
         loc.recorded_at]
      );
    }

    // Upsert latest location
    const latest = locations[locations.length - 1];
    await pool.query(
      `INSERT INTO transport_vehicle_locations (vehicle_id, school_id, driver_id, trip_id, latitude, longitude, accuracy, speed, heading, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (vehicle_id) DO UPDATE SET
         school_id=$2, driver_id=$3, trip_id=$4, latitude=$5, longitude=$6,
         accuracy=$7, speed=$8, heading=$9, recorded_at=$10, received_at=now()`,
      [vehicle_id, sid, did, trip_id||null,
       latest.latitude, latest.longitude, latest.accuracy||null, latest.speed||null, latest.heading||null,
       latest.recorded_at]
    );

    return res.json({ received: locations.length });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /driver/incidents
driverRouter.post('/incidents', async (req: Request, res: Response) => {
  try {
    const { trip_id, vehicle_id, incident_type, description, latitude, longitude } = req.body;
    const r = await pool.query(
      `INSERT INTO transport_incidents (trip_id, school_id, driver_id, vehicle_id, incident_type, description, latitude, longitude)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [trip_id||null, schoolId(req), driverId(req), vehicle_id||null,
       incident_type||'other', description||null, latitude||null, longitude||null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.use('/driver', driverRouter);
export default router;
