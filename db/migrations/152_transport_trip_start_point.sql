-- Migration 152: Trip start coordinates
--
-- When a driver starts a trip, the start point is captured: the driver's
-- device GPS if available, otherwise the route's school (To) coordinates.
-- The parent live map uses this as the route origin before the first
-- vehicle GPS fix arrives.

ALTER TABLE transport_trips ADD COLUMN IF NOT EXISTS start_latitude  NUMERIC(10,7);
ALTER TABLE transport_trips ADD COLUMN IF NOT EXISTS start_longitude NUMERIC(10,7);
