import { PoolClient } from "pg";
import { pool } from "../../config/db";
import { AppError } from "../../middleware/error.middleware";

export type BookingRow = {
  id: number;
  event_id: number;
  attendee_id: number;
  tickets_booked: number;
  total_price: string;
  status: "confirmed" | "cancelled";
  created_at: Date;
  updated_at: Date;
};

export class BookingRepository {
  async create(
    eventId: number,
    attendeeId: number,
    tickets: number
  ): Promise<BookingRow> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const eventResult = await client.query(
        `SELECT id, available_seats, organizer_id, date
         FROM events WHERE id = $1 FOR UPDATE`,
        [eventId]
      );
      if (eventResult.rowCount === 0) {
        throw new AppError(404, "Event not found");
      }

      const event = eventResult.rows[0];
      if (event.organizer_id === attendeeId) {
        throw new AppError(403, "Organizers cannot book their own events");
      }
      if (new Date(event.date).getTime() <= Date.now()) {
        throw new AppError(400, "Event has already passed");
      }
      if (event.available_seats < tickets) {
        throw new AppError(400, "Insufficient available seats for this event");
      }
      await client.query(
        `UPDATE events
         SET available_seats = available_seats - $1
         WHERE id = $2`,
        [tickets, eventId]
      );
      const bookingResult = await client.query(
        `INSERT INTO bookings
         (event_id, attendee_id, tickets_booked, total_price, status)
         SELECT id, $2, $3::integer, ROUND(price * $3::integer, 2), 'confirmed'
         FROM events WHERE id = $1
         RETURNING id, event_id, attendee_id, tickets_booked, ROUND(total_price, 2) AS total_price, status,
                   created_at, updated_at`,
        [eventId, attendeeId, tickets]
      );
      await client.query("COMMIT");
      return bookingResult.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findHistory(attendeeId: number): Promise<Array<{
    id: number;
    event: { id: number; title: string; date: Date; location: string };
    tickets_booked: number;
    total_price: string;
    status: "confirmed" | "cancelled";
    created_at: Date;
  }>> {
    const result = await pool.query(
      `SELECT b.id, b.tickets_booked, ROUND(b.total_price, 2) AS total_price, b.status, b.created_at,
              e.id AS event_id, e.title AS event_title, e.date AS event_date,
              e.location AS event_location
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       WHERE b.attendee_id = $1
       ORDER BY b.created_at DESC`,
      [attendeeId]
    );
    return result.rows.map((row) => ({
      id: row.id,
      event: {
        id: row.event_id,
        title: row.event_title,
        date: row.event_date,
        location: row.event_location,
      },
      tickets_booked: row.tickets_booked,
      total_price: row.total_price,
      status: row.status,
      created_at: row.created_at,
    }));
  }

  async findById(id: number): Promise<(BookingRow & { event_date: Date }) | null> {
    const result = await pool.query(
      `SELECT b.id, b.event_id, b.attendee_id, b.tickets_booked, ROUND(b.total_price, 2) AS total_price,
              b.status, b.created_at, b.updated_at, e.date AS event_date
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       WHERE b.id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  async cancel(id: number, eventId: number, tickets: number): Promise<BookingRow> {
    const client: PoolClient = await pool.connect();
    try {
      await client.query("BEGIN");
      const lockResult = await client.query(
        `SELECT b.status, b.event_id, b.tickets_booked, e.date AS event_date
         FROM bookings b
         JOIN events e ON e.id = b.event_id
         WHERE b.id = $1
         FOR UPDATE OF b, e`,
        [id]
      );
      if (lockResult.rowCount === 0) {
        throw new AppError(404, "Booking not found");
      }
      const locked = lockResult.rows[0];
      if (locked.status === "cancelled") {
        throw new AppError(409, "Booking is already cancelled");
      }
      if (new Date(locked.event_date).getTime() <= Date.now()) {
        throw new AppError(400, "A booking cannot be cancelled after the event has started");
      }
      await client.query(
        `UPDATE events
         SET available_seats = available_seats + $1
         WHERE id = $2`,
        [tickets, eventId]
      );
      const result = await client.query(
        `UPDATE bookings
         SET status = 'cancelled'
         WHERE id = $1
         RETURNING id, event_id, attendee_id, tickets_booked, ROUND(total_price, 2) AS total_price, status,
                   created_at, updated_at`,
        [id]
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
