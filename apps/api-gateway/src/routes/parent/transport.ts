/**
 * Parent transport routes — authenticated parent JWT
 *
 * GET  /api/v1/parent/transport            — my children's transport status
 * POST /api/v1/parent/transport/location   — submit pickup/drop location
 * GET  /api/v1/parent/transport/location   — my submitted locations
 * GET  /api/v1/parent/transport/tracking   — live vehicle location (own child only)
 * GET  /api/v1/parent/transport/history    — trip history for my child
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, schoolScope, roleGuard } from '../../middleware/auth';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('parent'));

// ── Helpers ──────────────────────────────────────────────────────────────────
// parent_student_links has no `id` column — selecting it throws 42703 and turns
// every ownership check into a silent 500. Always check existence with `SELECT 1`.
async function parentOwnsStudent(parent_id: string, student_id: string): Promise<boolean> {
  const r = await pool.query(
    'SELECT 1 FROM parent_student_links WHERE parent_id=$1 AND student_id=$2',
    [parent_id, student_id]
  );
  return r.rows.length > 0;
}

function parentId(req: Request): string { return req.user!.user_id!; }

// GET / — transport summary for all linked children
router.get('/', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT tsa.id, tsa.status, tsa.service_type, tsa.start_date,
              st.id AS student_id, st.name AS student_name,
              rt.name AS route_name,
              tv.registration_number AS vehicle_reg,
              td.name AS driver_name, td.phone AS driver_phone,
              ps.stop_name AS pickup_stop, ps.scheduled_pickup_time,
              ds.stop_name AS drop_stop, ds.scheduled_drop_time,
              -- Latest parent-submitted location for this student (approval state)
              (SELECT pl.status FROM transport_parent_locations pl
               WHERE pl.student_id = st.id AND pl.is_current = true
               ORDER BY pl.created_at DESC LIMIT 1) AS location_status,
              (SELECT pl.formatted_address FROM transport_parent_locations pl
               WHERE pl.student_id = st.id AND pl.is_current = true
               ORDER BY pl.created_at DESC LIMIT 1) AS location_address,
              -- Today's trip status
              (SELECT status FROM transport_trips tt
               WHERE tt.route_id=tsa.route_id AND tt.trip_date=CURRENT_DATE
               ORDER BY tt.scheduled_start LIMIT 1) AS todays_trip_status
       FROM parent_student_links psl
       JOIN students st ON st.id=psl.student_id
       LEFT JOIN transport_student_assignments tsa ON tsa.student_id=st.id AND tsa.status='active'
       LEFT JOIN transport_routes rt ON rt.id=tsa.route_id
       LEFT JOIN transport_vehicles tv ON tv.id=tsa.vehicle_id
       LEFT JOIN transport_drivers td ON td.id=tsa.driver_id
       LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
       LEFT JOIN transport_route_stops ds ON ds.id=tsa.drop_stop_id
       WHERE psl.parent_id=$1`,
      [parentId(req)]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[parent/transport]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /location — submit a pickup/drop location request
router.post('/location', async (req: Request, res: Response) => {
  try {
    const { student_id, latitude, longitude, formatted_address, landmark,
            pickup_instructions, drop_instructions, location_type } = req.body;
    if (!student_id || !latitude || !longitude) {
      return res.status(400).json({ error: 'student_id, latitude and longitude are required' });
    }
    // Verify parent is linked to student
    if (!(await parentOwnsStudent(parentId(req), student_id))) {
      return res.status(403).json({ error: 'Not authorized for this student' });
    }

    // Version control: get latest version number for this student+parent+type
    const latest = await pool.query(
      `SELECT COALESCE(MAX(version),0) AS max_v FROM transport_parent_locations
       WHERE student_id=$1 AND parent_id=$2`,
      [student_id, parentId(req)]
    );
    const nextVersion = (latest.rows[0]?.max_v || 0) + 1;

    // Mark previous locations as not current
    await pool.query(
      `UPDATE transport_parent_locations SET is_current=false WHERE student_id=$1 AND parent_id=$2`,
      [student_id, parentId(req)]
    );

    const r = await pool.query(
      `INSERT INTO transport_parent_locations
         (school_id, student_id, parent_id, latitude, longitude, formatted_address, landmark,
          pickup_instructions, drop_instructions, location_type, status, version, is_current)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',$11,true) RETURNING *`,
      [req.user!.school_id, student_id, parentId(req), latitude, longitude,
       formatted_address||null, landmark||null, pickup_instructions||null,
       drop_instructions||null, location_type||'both', nextVersion]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { console.error('[parent/transport]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// GET /location — my submitted locations
router.get('/location', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT pl.*, st.name AS student_name
       FROM transport_parent_locations pl
       JOIN students st ON st.id=pl.student_id
       WHERE pl.parent_id=$1 AND pl.is_current=true
       ORDER BY pl.created_at DESC`,
      [parentId(req)]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[parent/transport]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// GET /tracking?student_id= — live vehicle location (own child only)
router.get('/tracking', async (req: Request, res: Response) => {
  try {
    const { student_id } = req.query as { student_id: string };
    if (!student_id) return res.status(400).json({ error: 'student_id is required' });

    // Verify parent is linked to student
    if (!(await parentOwnsStudent(parentId(req), student_id))) {
      return res.status(403).json({ error: 'Not authorized for this student' });
    }

    // Get the vehicle assigned to this student
    const assignment = await pool.query(
      `SELECT tsa.vehicle_id, tsa.route_id, rt.name AS route_name,
              tv.registration_number, td.name AS driver_name, td.phone AS driver_phone,
              ps.stop_name AS pickup_stop, ps.scheduled_pickup_time,
              rt.start_latitude, rt.start_longitude, rt.end_latitude, rt.end_longitude
       FROM transport_student_assignments tsa
       JOIN transport_vehicles tv ON tv.id=tsa.vehicle_id
       LEFT JOIN transport_routes rt ON rt.id=tsa.route_id
       LEFT JOIN transport_drivers td ON td.id=tsa.driver_id
       LEFT JOIN transport_route_stops ps ON ps.id=tsa.pickup_stop_id
       WHERE tsa.student_id=$1 AND tsa.status='active' LIMIT 1`,
      [student_id]
    );
    if (!assignment.rows.length) return res.json({ tracking: null, message: 'No active transport assignment' });

    const a = assignment.rows[0];
    if (!a.vehicle_id) return res.json({ tracking: null, message: 'No vehicle assigned' });

    // Get live location
    const loc = await pool.query(
      `SELECT vl.latitude, vl.longitude, vl.speed, vl.heading, vl.recorded_at, vl.received_at,
              tt.id AS trip_id, tt.status AS trip_status, tt.trip_type,
              tt.start_latitude, tt.start_longitude, tt.actual_start,
              EXTRACT(EPOCH FROM (now() - vl.recorded_at))::int AS seconds_since_update
       FROM transport_vehicle_locations vl
       LEFT JOIN transport_trips tt ON tt.id=vl.trip_id
       WHERE vl.vehicle_id=$1`,
      [a.vehicle_id]
    );

    // Trip direction decides the destination pin shown to the parent:
    // afternoon drop trips end at the child's approved location; morning pickup
    // trips end at the school (route end coordinates).
    const direction: string =
      (loc.rows[0] as any)?.trip_type || '';
    let todayTrip: any = { rows: [] };
    try {
      todayTrip = await pool.query(
        `SELECT trip_type, start_latitude, start_longitude FROM transport_trips
         WHERE route_id=$1 AND trip_date=CURRENT_DATE
         ORDER BY scheduled_start DESC LIMIT 1`,
        [a.route_id]
      );
    } catch { /* trip_type stays defaulted below */ }
    const tripDir = direction || todayTrip.rows[0]?.trip_type || 'morning_pickup';

    // Trip start point — captured from the driver's device when the trip was
    // started, falling back to the route's school (To) coordinates.
    const startLatRaw = (loc.rows[0] as any)?.start_latitude ?? todayTrip.rows[0]?.start_latitude ?? a.end_latitude ?? null;
    const startLngRaw = (loc.rows[0] as any)?.start_longitude ?? todayTrip.rows[0]?.start_longitude ?? a.end_longitude ?? null;
    const origin = (startLatRaw != null && startLngRaw != null)
      ? { latitude: Number(startLatRaw), longitude: Number(startLngRaw), label: 'Trip start' }
      : null;

    const approvedLoc = await pool.query(
      `SELECT latitude, longitude, formatted_address FROM transport_parent_locations
       WHERE student_id=$1 AND status='approved' AND is_current=true
       ORDER BY created_at DESC LIMIT 1`,
      [student_id]
    );

    let destination: { latitude: number; longitude: number; label: string; address?: string } | null = null;
    const home = approvedLoc.rows[0];
    if (tripDir === 'afternoon_drop' && home) {
      destination = {
        latitude: Number(home.latitude), longitude: Number(home.longitude),
        label: 'Drop location',
        address: home.formatted_address || undefined,
      };
    } else {
      const schLat = a.end_latitude != null ? Number(a.end_latitude)
        : origin ? origin.latitude : null;
      const schLng = a.end_longitude != null ? Number(a.end_longitude)
        : origin ? origin.longitude : null;
      if (schLat != null && schLng != null) {
        destination = { latitude: schLat, longitude: schLng, label: 'School' };
      }
    }

    // Get today's attendance event for this student
    const todayEvent = await pool.query(
      `SELECT event_type, event_time FROM transport_attendance_events
       WHERE student_id=$1 AND trip_id IN (
         SELECT id FROM transport_trips WHERE route_id=$2 AND trip_date=CURRENT_DATE
       )
       ORDER BY event_time DESC LIMIT 1`,
      [student_id, a.route_id]
    );

    return res.json({
      vehicle: {
        registration_number: a.registration_number,
        route_name: a.route_name,
        driver_name: a.driver_name,
        driver_phone: a.driver_phone,
        pickup_stop: a.pickup_stop,
        scheduled_pickup_time: a.scheduled_pickup_time,
      },
      location: loc.rows[0] || null,
      stale: loc.rows[0] ? loc.rows[0].seconds_since_update > 120 : true,
      trip_type: tripDir,
      destination,
      origin,
      student_status: todayEvent.rows[0] || null,
    });
  } catch (err) { console.error('[parent/transport]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// GET /history?student_id=&from=&to= — trip history
router.get('/history', async (req: Request, res: Response) => {
  try {
    const { student_id, from, to } = req.query as Record<string, string>;
    if (!student_id) return res.status(400).json({ error: 'student_id is required' });
    if (!(await parentOwnsStudent(parentId(req), student_id))) return res.status(403).json({ error: 'Not authorized' });

    const today = new Date().toISOString().split('T')[0];
    const r = await pool.query(
      `SELECT t.trip_date, t.trip_type, t.status, t.actual_start, t.actual_end,
              rt.name AS route_name, tv.registration_number AS vehicle_reg,
              e.event_type, e.event_time, e.reason
       FROM transport_trips t
       JOIN transport_student_assignments tsa ON tsa.route_id=t.route_id AND tsa.student_id=$1
       LEFT JOIN transport_routes rt ON rt.id=t.route_id
       LEFT JOIN transport_vehicles tv ON tv.id=t.vehicle_id
       LEFT JOIN transport_attendance_events e ON e.trip_id=t.id AND e.student_id=$1
       WHERE t.school_id=$2 AND t.trip_date BETWEEN $3 AND $4
       ORDER BY t.trip_date DESC, t.actual_start DESC`,
      [student_id, req.user!.school_id, from || today, to || today]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[parent/transport]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;
