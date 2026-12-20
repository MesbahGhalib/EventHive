BEGIN;

CREATE INDEX IF NOT EXISTS bookings_confirmed_event_idx
  ON bookings (event_id) WHERE status = 'confirmed';

CREATE OR REPLACE FUNCTION set_event_availability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.available_seats := NEW.total_seats;
  ELSIF NEW.total_seats IS DISTINCT FROM OLD.total_seats THEN
    SELECT NEW.total_seats - COALESCE(SUM(tickets_booked), 0)
    INTO NEW.available_seats
    FROM bookings
    WHERE event_id = NEW.id AND status = 'confirmed';
  ELSIF NEW.available_seats IS DISTINCT FROM OLD.available_seats AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'Seat availability is managed by bookings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS events_set_availability ON events;
CREATE TRIGGER events_set_availability
BEFORE INSERT OR UPDATE OF total_seats, available_seats ON events
FOR EACH ROW EXECUTE FUNCTION set_event_availability();

CREATE OR REPLACE FUNCTION set_booking_price()
RETURNS TRIGGER AS $$
DECLARE
  amount NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.event_id, NEW.tickets_booked, NEW.total_price)
       IS DISTINCT FROM (OLD.event_id, OLD.tickets_booked, OLD.total_price) THEN
      RAISE EXCEPTION 'The original booking and price cannot be changed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  SELECT ROUND(price * NEW.tickets_booked, 2) INTO amount
  FROM events WHERE id = NEW.event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = '23503';
  END IF;
  IF NEW.total_price IS NOT NULL AND NEW.total_price <> amount THEN
    RAISE EXCEPTION 'Incorrect booking total' USING ERRCODE = '23514';
  END IF;
  NEW.total_price := amount;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bookings_set_price ON bookings;
CREATE TRIGGER bookings_set_price
BEFORE INSERT OR UPDATE ON bookings
FOR EACH ROW EXECUTE FUNCTION set_booking_price();

CREATE OR REPLACE FUNCTION adjust_booking_seats()
RETURNS TRIGGER AS $$
DECLARE
  change INTEGER := 0;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status = 'confirmed' THEN
    change := OLD.tickets_booked;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.status = 'confirmed' THEN
    change := change - NEW.tickets_booked;
  END IF;
  IF change <> 0 THEN
    UPDATE events SET available_seats = available_seats + change
    WHERE id = COALESCE(NEW.event_id, OLD.event_id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bookings_adjust_seats ON bookings;
CREATE TRIGGER bookings_adjust_seats
AFTER INSERT OR UPDATE OF status OR DELETE ON bookings
FOR EACH ROW EXECUTE FUNCTION adjust_booking_seats();

COMMIT;
