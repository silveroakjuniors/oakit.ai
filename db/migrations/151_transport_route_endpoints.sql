-- Migration 151: Route endpoint coordinates for parent live tracking
--
-- Parents see an in-app live tracking map with the moving bus and one
-- destination pin. The destination of a morning pickup trip is the school,
-- which is the end point of the route; the destination of an afternoon drop
-- trip is the parent's approved location (already stored). These columns give
-- routes explicit start/end coordinates so the school pin can be rendered.

ALTER TABLE transport_routes ADD COLUMN IF NOT EXISTS start_latitude  NUMERIC(10,7);
ALTER TABLE transport_routes ADD COLUMN IF NOT EXISTS start_longitude NUMERIC(10,7);
ALTER TABLE transport_routes ADD COLUMN IF NOT EXISTS end_latitude    NUMERIC(10,7);
ALTER TABLE transport_routes ADD COLUMN IF NOT EXISTS end_longitude   NUMERIC(10,7);
