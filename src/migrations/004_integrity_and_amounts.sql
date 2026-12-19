BEGIN;

ALTER TABLE users
  ALTER COLUMN name TYPE TEXT,
  ALTER COLUMN email TYPE TEXT;

ALTER TABLE events
  ALTER COLUMN title TYPE TEXT,
  ALTER COLUMN category TYPE TEXT,
  ALTER COLUMN location TYPE TEXT,
  ALTER COLUMN price TYPE NUMERIC;

ALTER TABLE bookings
  ALTER COLUMN total_price TYPE NUMERIC;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'events'::regclass
      AND conname = 'events_price_valid'
  ) THEN
    ALTER TABLE events ADD CONSTRAINT events_price_valid
      CHECK (price >= 0 AND price < 'Infinity'::numeric AND price = ROUND(price, 2));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'bookings'::regclass
      AND conname = 'bookings_total_price_valid'
  ) THEN
    ALTER TABLE bookings ADD CONSTRAINT bookings_total_price_valid
      CHECK (total_price >= 0 AND total_price < 'Infinity'::numeric AND total_price = ROUND(total_price, 2));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_deletion_with_confirmed_bookings()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM bookings
    WHERE event_id = OLD.id AND status = 'confirmed'
  ) THEN
    RAISE EXCEPTION 'Cannot delete an event with confirmed bookings'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS events_prevent_confirmed_booking_delete ON events;
CREATE TRIGGER events_prevent_confirmed_booking_delete
BEFORE DELETE ON events
FOR EACH ROW EXECUTE FUNCTION prevent_deletion_with_confirmed_bookings();

COMMIT;
