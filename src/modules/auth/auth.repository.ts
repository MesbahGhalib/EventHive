import { pool } from "../../config/db";

export type StoredUser = {
  id: number;
  name: string;
  email: string;
  password: string;
  role: "attendee" | "organizer";
  created_at: Date;
  updated_at: Date;
};

export class AuthRepository {
  async findByEmail(email: string): Promise<StoredUser | null> {
    const result = await pool.query(
      `SELECT id, name, email, password, role, created_at, updated_at
       FROM users WHERE email = $1`,
      [email]
    );
    return result.rows[0] || null;
  }

  async findById(id: number): Promise<StoredUser | null> {
    const result = await pool.query(
      `SELECT id, name, email, password, role, created_at, updated_at
       FROM users WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  async create(
    name: string,
    email: string,
    password: string,
    role: "attendee" | "organizer"
  ): Promise<StoredUser> {
    const result = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, password, role, created_at, updated_at`,
      [name, email, password, role]
    );
    return result.rows[0];
  }
}
