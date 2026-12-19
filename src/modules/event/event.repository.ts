import { pool } from "../../config/db";
import { AppError } from "../../middleware/error.middleware";

export type EventRow = {
  id: number;
  title: string;
  description: string;
  category: string;
  date: Date;
  location: string;
  total_seats: number;
  available_seats: number;
  price: string;
  organizer_id: number;
  created_at: Date;
  updated_at: Date;
};

export class EventRepository {
  async create(input: {
    title: string;
    description: string;
    category: string;
    date: string;
    location: string;
    total_seats: number;
    price: number;
    organizer_id: number;
  }): Promise<EventRow> {
    const result = await pool.query(
      `INSERT INTO events
       (title, description, category, date, location, total_seats, available_seats, price, organizer_id)
       VALUES ($1, $2, $3, $4, $5, $6, $6, ROUND($7::numeric, 2), $8)
       RETURNING id, title, description, category, date, location, total_seats,
                 available_seats, ROUND(price, 2) AS price, organizer_id, created_at, updated_at`,
      [
        input.title,
        input.description,
        input.category,
        input.date,
        input.location,
        input.total_seats,
        input.price,
        input.organizer_id,
      ]
    );
    return result.rows[0];
  }

  async findAll(search?: string): Promise<EventRow[]> {
    if (search) {
      const result = await pool.query(
        `SELECT id, title, description, category, date, location, total_seats,
                available_seats, ROUND(price, 2) AS price, organizer_id, created_at, updated_at
         FROM events
         WHERE title ILIKE $1 OR description ILIKE $1
         ORDER BY created_at DESC`,
        [`%${search.replace(/[\\%_]/g, "\\$&")}%`]
      );
      return result.rows;
    }
    const result = await pool.query(
      `SELECT id, title, description, category, date, location, total_seats,
              available_seats, ROUND(price, 2) AS price, organizer_id, created_at, updated_at
       FROM events
       ORDER BY created_at DESC`
    );
    return result.rows;
  }

  async findById(id: number): Promise<(EventRow & { organizer?: { id: number; name: string; email: string } }) | null> {
    const result = await pool.query(
      `SELECT e.id, e.title, e.description, e.category, e.date, e.location,
              e.total_seats, e.available_seats, ROUND(e.price, 2) AS price, e.organizer_id,
              e.created_at, e.updated_at, u.id AS organizer_table_id,
              u.name AS organizer_name, u.email AS organizer_email
       FROM events e
       JOIN users u ON u.id = e.organizer_id
       WHERE e.id = $1`,
      [id]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      category: row.category,
      date: row.date,
      location: row.location,
      total_seats: row.total_seats,
      available_seats: row.available_seats,
      price: row.price,
      organizer_id: row.organizer_id,
      created_at: row.created_at,
      updated_at: row.updated_at,
      organizer: {
        id: row.organizer_table_id,
        name: row.organizer_name,
        email: row.organizer_email,
      },
    };
  }

  async findForUpdate(id: number): Promise<EventRow | null> {
    const result = await pool.query(
      `SELECT id, title, description, category, date, location, total_seats,
              available_seats, ROUND(price, 2) AS price, organizer_id, created_at, updated_at
       FROM events WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  async confirmedTickets(id: number): Promise<number> {
    const result = await pool.query(
      `SELECT COALESCE(SUM(tickets_booked), 0) AS sold
       FROM bookings
       WHERE event_id = $1 AND status = 'confirmed'`,
      [id]
    );
    return Number(result.rows[0].sold);
  }

  async update(id: number, fields: Record<string, unknown>): Promise<EventRow> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const lockedEvent = await client.query(
        `SELECT id FROM events WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockedEvent.rowCount === 0) throw new AppError(404, "Event not found");

      let availableSeats: number | undefined;
      if ("total_seats" in fields) {
        const soldResult = await client.query(
          `SELECT COALESCE(SUM(tickets_booked), 0) AS sold
           FROM bookings
           WHERE event_id = $1 AND status = 'confirmed'`,
          [id]
        );
        const sold = Number(soldResult.rows[0].sold);
        availableSeats = Number(fields.total_seats) - sold;
        if (availableSeats < 0) {
          throw new AppError(
            400,
            "Total seats cannot be lower than tickets already sold"
          );
        }
      }

      const setParts: string[] = [];
      const values: unknown[] = [];
      let position = 1;

      for (const [key, value] of Object.entries(fields)) {
        setParts.push(key === "price"
          ? `price = ROUND($${position}::numeric, 2)`
          : `${key} = $${position}`);
        values.push(value);
        position++;
      }

      if (availableSeats !== undefined) {
        setParts.push(`available_seats = $${position}`);
        values.push(availableSeats);
        position++;
      }

      values.push(id);
      const result = await client.query(
        `UPDATE events
         SET ${setParts.join(", ")}
         WHERE id = $${position}
         RETURNING id, title, description, category, date, location, total_seats,
                   available_seats, ROUND(price, 2) AS price, organizer_id, created_at, updated_at`,
        values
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

  async hasConfirmedBookings(id: number): Promise<boolean> {
    const result = await pool.query(
      `SELECT EXISTS (
        SELECT 1 FROM bookings
        WHERE event_id = $1 AND status = 'confirmed'
      ) AS exists`,
      [id]
    );
    return result.rows[0].exists;
  }

  async delete(id: number): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const lockedEvent = await client.query(
        `SELECT id FROM events WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockedEvent.rowCount === 0) throw new AppError(404, "Event not found");
      const confirmed = await client.query(
        `SELECT EXISTS (
          SELECT 1 FROM bookings
          WHERE event_id = $1 AND status = 'confirmed'
        ) AS exists`,
        [id]
      );
      if (confirmed.rows[0].exists) {
        throw new AppError(
          400,
          "Event cannot be deleted because it has confirmed bookings"
        );
      }
      await client.query(`DELETE FROM events WHERE id = $1`, [id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
