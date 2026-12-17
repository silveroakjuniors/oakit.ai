-- Migration 150: Transportation Management System
-- Adds all tables needed for the Oakit Transportation module.
-- All tables are school-scoped (school_id FK).
-- No existing tables are modified except adding 'driver' to users.role CHECK.

-- ── 1. Extend users role to support drivers ──────────────────────────────────
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN (
    'admin', 'teacher', 'class teacher', 'supporting teacher',
    'principal', 'parent', 'student', 'staff', 'driver'
  ));

-- ── 2. Transport vendors (school-level operators) ─────────────────────────────
CREATE TABLE IF NOT EXISTS transport_vendors (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       UUID        NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name            TEXT        NOT NULL,
  contact_person  TEXT,
  phone           TEXT,
  email           TEXT,
  address         TEXT,
  gst_number      TEXT,
  vendor_type     TEXT        NOT NULL DEFAULT 'operator'
    CHECK (vendor_type IN ('school_owned', 'individual', 'operator', 'fleet_company')),
  contract_start  DATE,
  contract_end    DATE,
  notes           TEXT,
  is_active       BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_vendors_school ON transport_vendors(school_id);

-- ── 3. Vehicles / fleet ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_vehicles (
  id                    UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id             UUID    NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vendor_id             UUID    REFERENCES transport_vendors(id) ON DELETE SET NULL,
  registration_number   TEXT    NOT NULL,
  vehicle_type          TEXT    NOT NULL DEFAULT 'bus'
    CHECK (vehicle_type IN ('bus', 'mini_bus', 'van', 'traveller', 'car', 'other')),
  seating_capacity      INTEGER NOT NULL DEFAULT 20,
  ownership_type        TEXT    NOT NULL DEFAULT 'vendor_owned'
    CHECK (ownership_type IN ('school_owned', 'vendor_owned', 'hired')),
  make_model            TEXT,
  gps_device_id         TEXT,
  insurance_expiry      DATE,
  fitness_expiry        DATE,
  permit_expiry         DATE,
  pollution_expiry      DATE,
  last_service_date     DATE,
  next_service_due      DATE,
  notes                 TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT true,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_vehicles_school   ON transport_vehicles(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_vehicles_vendor   ON transport_vehicles(vendor_id);

-- ── 4. Drivers ────────────────────────────────────────────────────────────────
-- driver_user_id references users.id (the driver's login account, role='driver')
CREATE TABLE IF NOT EXISTS transport_drivers (
  id               UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  driver_user_id   UUID  REFERENCES users(id) ON DELETE SET NULL,  -- login account
  vendor_id        UUID  REFERENCES transport_vendors(id) ON DELETE SET NULL,
  name             TEXT  NOT NULL,
  phone            TEXT,
  email            TEXT,
  license_number   TEXT,
  license_expiry   DATE,
  experience_years INTEGER,
  notes            TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_drivers_school ON transport_drivers(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_drivers_user   ON transport_drivers(driver_user_id);

-- ── 5. Routes ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_routes (
  id                        UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                 UUID    NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id                UUID    REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  driver_id                 UUID    REFERENCES transport_drivers(id) ON DELETE SET NULL,
  backup_driver_id          UUID    REFERENCES transport_drivers(id) ON DELETE SET NULL,
  name                      TEXT    NOT NULL,
  direction                 TEXT    NOT NULL DEFAULT 'both'
    CHECK (direction IN ('pickup', 'drop', 'both')),
  operating_days            INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3,4,5],  -- 0=Sun … 6=Sat
  start_location            TEXT,
  end_location              TEXT,
  morning_start_time        TIME,
  afternoon_start_time      TIME,
  estimated_duration_min    INTEGER,
  is_active                 BOOLEAN NOT NULL DEFAULT true,
  notes                     TEXT,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_routes_school  ON transport_routes(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_routes_vehicle ON transport_routes(vehicle_id);

-- ── 6. Route stops ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_route_stops (
  id                    UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id              UUID    NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  school_id             UUID    NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  stop_name             TEXT    NOT NULL,
  latitude              NUMERIC(10,7),
  longitude             NUMERIC(10,7),
  address               TEXT,
  sequence_number       INTEGER NOT NULL DEFAULT 1,
  scheduled_pickup_time TIME,
  scheduled_drop_time   TIME,
  instructions          TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_stops_route ON transport_route_stops(route_id);

-- ── 7. Parent pickup/drop location requests ───────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_parent_locations (
  id                   UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id            UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id           UUID  NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  parent_id            UUID  NOT NULL REFERENCES parent_users(id) ON DELETE CASCADE,
  latitude             NUMERIC(10,7) NOT NULL,
  longitude            NUMERIC(10,7) NOT NULL,
  formatted_address    TEXT,
  landmark             TEXT,
  pickup_instructions  TEXT,
  drop_instructions    TEXT,
  location_type        TEXT  NOT NULL DEFAULT 'both'
    CHECK (location_type IN ('pickup', 'drop', 'both')),
  status               TEXT  NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'change_requested')),
  reviewed_by          UUID  REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at          TIMESTAMPTZ,
  review_notes         TEXT,
  version              INTEGER NOT NULL DEFAULT 1,
  is_current           BOOLEAN NOT NULL DEFAULT true,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_locations_school   ON transport_parent_locations(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_locations_student  ON transport_parent_locations(student_id);
CREATE INDEX IF NOT EXISTS idx_transport_locations_status   ON transport_parent_locations(school_id, status);

-- ── 8. Student transport assignments (the enrolment record) ───────────────────
CREATE TABLE IF NOT EXISTS transport_student_assignments (
  id                   UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id            UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id           UUID  NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  route_id             UUID  REFERENCES transport_routes(id) ON DELETE SET NULL,
  vehicle_id           UUID  REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  driver_id            UUID  REFERENCES transport_drivers(id) ON DELETE SET NULL,
  pickup_stop_id       UUID  REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  drop_stop_id         UUID  REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  pickup_location_id   UUID  REFERENCES transport_parent_locations(id) ON DELETE SET NULL,
  drop_location_id     UUID  REFERENCES transport_parent_locations(id) ON DELETE SET NULL,
  service_type         TEXT  NOT NULL DEFAULT 'two_way'
    CHECK (service_type IN ('one_way_pickup', 'one_way_drop', 'two_way')),
  academic_year        TEXT  NOT NULL,
  start_date           DATE  NOT NULL,
  end_date             DATE,
  status               TEXT  NOT NULL DEFAULT 'active'
    CHECK (status IN ('requested', 'pending', 'approved', 'active', 'suspended', 'withdrawn')),
  suspension_reason    TEXT,
  notes                TEXT,
  created_by           UUID  REFERENCES users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_assign_school   ON transport_student_assignments(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_assign_student  ON transport_student_assignments(student_id);
CREATE INDEX IF NOT EXISTS idx_transport_assign_route    ON transport_student_assignments(route_id);
-- One active assignment per student per academic year per service type
CREATE UNIQUE INDEX IF NOT EXISTS idx_transport_assign_unique
  ON transport_student_assignments(school_id, student_id, academic_year, service_type)
  WHERE status IN ('active', 'approved', 'pending');

-- ── 9. Trips ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_trips (
  id                 UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id          UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id           UUID  REFERENCES transport_routes(id) ON DELETE SET NULL,
  vehicle_id         UUID  REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  driver_id          UUID  REFERENCES transport_drivers(id) ON DELETE SET NULL,
  trip_date          DATE  NOT NULL,
  trip_type          TEXT  NOT NULL DEFAULT 'morning_pickup'
    CHECK (trip_type IN ('morning_pickup', 'afternoon_drop', 'custom')),
  scheduled_start    TIMESTAMPTZ,
  scheduled_end      TIMESTAMPTZ,
  actual_start       TIMESTAMPTZ,
  actual_end         TIMESTAMPTZ,
  status             TEXT  NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'ready', 'started', 'in_progress', 'completed', 'cancelled', 'interrupted')),
  driver_remarks     TEXT,
  report_sent_at     TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_trips_school  ON transport_trips(school_id, trip_date);
CREATE INDEX IF NOT EXISTS idx_transport_trips_driver  ON transport_trips(driver_id, trip_date);
CREATE INDEX IF NOT EXISTS idx_transport_trips_vehicle ON transport_trips(vehicle_id, trip_date);

-- ── 10. Student boarding/drop events (immutable audit log) ───────────────────
CREATE TABLE IF NOT EXISTS transport_attendance_events (
  id             UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id        UUID  NOT NULL REFERENCES transport_trips(id) ON DELETE CASCADE,
  student_id     UUID  NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  school_id      UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  driver_id      UUID  REFERENCES transport_drivers(id) ON DELETE SET NULL,
  event_type     TEXT  NOT NULL
    CHECK (event_type IN ('boarded', 'absent', 'dropped', 'exception')),
  event_time     TIMESTAMPTZ NOT NULL DEFAULT now(),
  route_stop_id  UUID  REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  latitude       NUMERIC(10,7),
  longitude      NUMERIC(10,7),
  reason         TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  -- Immutable: no updated_at. Corrections create a new row.
);
CREATE INDEX IF NOT EXISTS idx_transport_events_trip    ON transport_attendance_events(trip_id);
CREATE INDEX IF NOT EXISTS idx_transport_events_student ON transport_attendance_events(student_id, trip_id);

-- ── 11. Live vehicle location (upserted — one row per vehicle) ────────────────
CREATE TABLE IF NOT EXISTS transport_vehicle_locations (
  vehicle_id    UUID        PRIMARY KEY REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  school_id     UUID        NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  driver_id     UUID        REFERENCES transport_drivers(id) ON DELETE SET NULL,
  trip_id       UUID        REFERENCES transport_trips(id) ON DELETE SET NULL,
  latitude      NUMERIC(10,7) NOT NULL,
  longitude     NUMERIC(10,7) NOT NULL,
  accuracy      NUMERIC(8,2),
  speed         NUMERIC(8,2),
  heading       NUMERIC(6,2),
  recorded_at   TIMESTAMPTZ NOT NULL,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 12. GPS history (retained 30 days) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_gps_history (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  UUID        NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  school_id   UUID        NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  driver_id   UUID        REFERENCES transport_drivers(id) ON DELETE SET NULL,
  trip_id     UUID        REFERENCES transport_trips(id) ON DELETE SET NULL,
  latitude    NUMERIC(10,7) NOT NULL,
  longitude   NUMERIC(10,7) NOT NULL,
  accuracy    NUMERIC(8,2),
  speed       NUMERIC(8,2),
  heading     NUMERIC(6,2),
  recorded_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transport_gps_vehicle_time
  ON transport_gps_history(vehicle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_transport_gps_trip
  ON transport_gps_history(trip_id, recorded_at DESC);

-- ── 13. Trip email reports ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_email_reports (
  id            UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id       UUID  NOT NULL REFERENCES transport_trips(id) ON DELETE CASCADE,
  school_id     UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  report_html   TEXT,
  recipients    TEXT[],
  status        TEXT  NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'retrying')),
  retry_count   INTEGER NOT NULL DEFAULT 0,
  last_error    TEXT,
  sent_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 14. Incidents ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transport_incidents (
  id            UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id       UUID  REFERENCES transport_trips(id) ON DELETE SET NULL,
  school_id     UUID  NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  driver_id     UUID  REFERENCES transport_drivers(id) ON DELETE SET NULL,
  vehicle_id    UUID  REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  incident_type TEXT  NOT NULL DEFAULT 'other'
    CHECK (incident_type IN ('breakdown', 'accident', 'delay', 'medical', 'other')),
  description   TEXT,
  latitude      NUMERIC(10,7),
  longitude     NUMERIC(10,7),
  reported_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
