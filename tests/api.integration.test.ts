import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { Pool } from "pg";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { Express } from "express";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe("PostgreSQL API integration", { skip: !databaseUrl }, () => {
  const schema = `eventhive_test_${randomBytes(12).toString("hex")}`;
  let admin: Pool;
  let db: Pool;
  let app: Express;
  let closeAppPool: () => Promise<void>;
  let schemaCreated = false;
  let organizerToken: string;
  let attendeeToken: string;

  before(async () => {
    if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
    admin = new Pool({ connectionString: databaseUrl });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;

    const url = new URL(databaseUrl);
    url.searchParams.set("options", `-c search_path=${schema}`);
    url.searchParams.set("application_name", schema);
    db = new Pool({ connectionString: url.toString() });
    const migrations = path.join(process.cwd(), "src", "migrations");
    for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
      await db.query(await readFile(path.join(migrations, file), "utf8"));
    }

    process.env.DATABASE_URL = url.toString();
    process.env.JWT_SECRET = "integration-test-secret";
    process.env.JWT_EXPIRES_IN = "7d";
    ({ app } = await import("../src/app.js"));
    const appDatabase = await import("../src/config/db.js");
    closeAppPool = () => appDatabase.pool.end();
  });

  after(async () => {
    if (closeAppPool) await closeAppPool();
    if (db) await db.end();
    if (schemaCreated) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    if (admin) await admin.end();
  });

  async function bookAfterEventChange(id: number, field: "price" | "date", value: number | string) {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM events WHERE id = $1 FOR UPDATE", [id]);
      const pending = request(app).post("/api/v1/bookings")
        .set("Authorization", attendeeToken).send({ event_id: id, tickets_booked: 1 })
        .then((response) => response);

      let blocked = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        const activity = await db.query(
          "SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND wait_event_type = 'Lock' AND query LIKE $2",
          [schema, "%available_seats, organizer_id, date%"]
        );
        if (activity.rowCount) {
          blocked = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(blocked, true, "booking must wait for the locked event");
      const sql = field === "price"
        ? "UPDATE events SET price = $1 WHERE id = $2"
        : "UPDATE events SET date = $1 WHERE id = $2";
      await client.query(sql, [value, id]);
      await client.query("COMMIT");
      return await pending;
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  }

  it("enforces authentication, booking inventory, money and database integrity", async () => {
    const longPassword = "a".repeat(72) + "correct";
    const organizer = await request(app).post("/api/v1/auth/signup").send({
      name: "Organizer", email: "organizer@example.com", password: "pass", role: "organizer",
    });
    assert.equal(organizer.status, 201);
    const attendee = await request(app).post("/api/v1/auth/signup").send({
      name: "Attendee", email: "attendee@example.com", password: longPassword,
    });
    assert.equal(attendee.status, 201);
    assert.equal(attendee.body.data.role, "attendee");
    assert.equal("password" in attendee.body.data, false);
    assert.equal((await request(app).post("/api/v1/auth/login").send({
      email: "attendee@example.com", password: "a".repeat(72) + "wrong",
    })).status, 401);
    await db.query(
      "INSERT INTO users (name, email, password) VALUES ($1, $2, $3)",
      ["Legacy", "legacy@example.com", await bcrypt.hash("legacy-password", 8)]
    );
    assert.equal((await request(app).post("/api/v1/auth/login").send({
      email: "legacy@example.com", password: "legacy-password",
    })).status, 200);
    await db.query(
      "INSERT INTO users (name, email, password) VALUES ($1, $2, $3)",
      ["Legacy long", "legacy-long@example.com", await bcrypt.hash("a".repeat(72), 8)]
    );
    assert.equal((await request(app).post("/api/v1/auth/login").send({
      email: "legacy-long@example.com", password: "a".repeat(72) + "wrong",
    })).status, 401);
    assert.equal((await request(app).post("/api/v1/auth/login").send({
      email: "legacy-long@example.com", password: "a".repeat(72),
    })).status, 401);

    const organizerLogin = await request(app).post("/api/v1/auth/login").send({
      email: "organizer@example.com", password: "pass",
    });
    const attendeeLogin = await request(app).post("/api/v1/auth/login").send({
      email: "attendee@example.com", password: longPassword,
    });
    assert.equal(organizerLogin.status, 200);
    assert.equal(attendeeLogin.status, 200);
    organizerToken = organizerLogin.body.data.token;
    attendeeToken = attendeeLogin.body.data.token;

    assert.equal((await request(app).get("/api/v1/bookings")).status, 401);
    assert.equal((await request(app).get("/api/v1/events/2147483648")).status, 400);
    assert.equal((await request(app).patch("/api/v1/events/2147483647")
      .set("Authorization", attendeeToken).send({})).status, 404);

    const event = await request(app).post("/api/v1/events")
      .set("Authorization", `Bearer ${organizerToken}`).send({
        title: "Long event", description: "Test", category: "x".repeat(101),
        date: new Date(Date.now() + 86400000 * 10).toISOString(),
        location: "Dhaka", total_seats: 4, price: 9000000000.03,
      });
    assert.equal(event.status, 201);
    assert.equal(event.body.data.price, "9000000000.03");
    const id = event.body.data.id;
    assert.equal((await request(app).get(`/api/v1/events/${id}`)).body.data.organizer.id, organizer.body.data.id);
    assert.equal((await request(app).get("/api/v1/events?search=Long")).body.data.length, 1);
    assert.equal((await request(app).post("/api/v1/bookings")
      .set("Authorization", organizerToken).send({ event_id: id, tickets_booked: 1 })).status, 403);
    assert.equal((await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", attendeeToken).send({ title: "Not allowed" })).status, 403);

    const booking = await request(app).post("/api/v1/bookings")
      .set("Authorization", attendeeToken).send({ event_id: id, tickets_booked: 2 });
    assert.equal(booking.status, 201);
    assert.equal(booking.body.data.total_price, "18000000000.06");
    assert.equal((await request(app).get("/api/v1/bookings")
      .set("Authorization", attendeeToken)).body.data[0].event.id, id);
    assert.equal((await request(app).delete(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken)).status, 400);
    await assert.rejects(db.query("DELETE FROM events WHERE id = $1", [id]), { code: "23514" });

    const update = await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).send({ total_seats: 6, price: 1 });
    assert.equal(update.status, 200);
    assert.equal(update.body.data.available_seats, 4);
    assert.equal((await request(app).get("/api/v1/bookings")
      .set("Authorization", attendeeToken)).body.data[0].total_price, "18000000000.06");
    assert.equal((await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).send({ total_seats: 1 })).status, 400);

    const results = await Promise.all([
      request(app).patch(`/api/v1/bookings/${booking.body.data.id}/cancel`).set("Authorization", attendeeToken),
      request(app).patch(`/api/v1/bookings/${booking.body.data.id}/cancel`).set("Authorization", attendeeToken),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    assert.equal((await request(app).get(`/api/v1/events/${id}`)).body.data.available_seats, 6);

    const bookings = await Promise.all([
      request(app).post("/api/v1/bookings").set("Authorization", attendeeToken).send({ event_id: id, tickets_booked: 4 }),
      request(app).post("/api/v1/bookings").set("Authorization", attendeeToken).send({ event_id: id, tickets_booked: 4 }),
    ]);
    assert.deepEqual(bookings.map((result) => result.status).sort(), [201, 400]);
    const confirmed = bookings.find((result) => result.status === 201);
    assert.ok(confirmed);
    assert.equal((await request(app).patch(`/api/v1/bookings/${confirmed.body.data.id}/cancel`)
      .set("Authorization", attendeeToken)).status, 200);
    assert.equal((await request(app).delete(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken)).status, 200);
  });

  it("matches the endpoint contracts and authorization rules", async () => {
    const keys = (value: object) => Object.keys(value).sort();
    const userFields = ["id", "name", "email", "role", "created_at", "updated_at"].sort();
    const eventFields = [
      "id", "title", "description", "category", "date", "location", "total_seats",
      "available_seats", "price", "organizer_id", "created_at", "updated_at",
    ].sort();
    const bookingFields = [
      "id", "event_id", "attendee_id", "tickets_booked", "total_price",
      "status", "created_at", "updated_at",
    ].sort();
    const signup = async (name: string, role: "attendee" | "organizer") =>
      request(app).post("/api/v1/auth/signup").send({
        name, email: `${name}@example.com`, password: "password", role,
      });
    const login = async (name: string) =>
      request(app).post("/api/v1/auth/login").send({
        email: `${name}@example.com`, password: "password",
      });

    const organizer = await signup("contract-organizer", "organizer");
    const attendee = await signup("contract-attendee", "attendee");
    const otherOrganizer = await signup("contract-other", "organizer");
    assert.equal(organizer.status, 201);
    assert.equal(organizer.body.success, true);
    assert.equal(organizer.body.message, "User registered successfully");
    assert.deepEqual(keys(organizer.body), ["data", "message", "success"]);
    assert.deepEqual(keys(organizer.body.data), userFields);
    assert.equal(attendee.status, 201);
    assert.equal(otherOrganizer.status, 201);
    assert.equal((await signup("contract-organizer", "organizer")).status, 409);

    const organizerLogin = await login("contract-organizer");
    const attendeeLogin = await login("contract-attendee");
    const otherLogin = await login("contract-other");
    assert.equal(organizerLogin.status, 200);
    assert.equal(organizerLogin.body.message, "Login successful");
    assert.deepEqual(keys(organizerLogin.body.data), ["token", "user"]);
    assert.deepEqual(keys(organizerLogin.body.data.user), ["email", "id", "name", "role"]);
    const payload = jwt.verify(organizerLogin.body.data.token, "integration-test-secret");
    assert.equal(typeof payload, "object");
    if (typeof payload === "string") throw new Error("Expected an object JWT payload");
    assert.equal(payload.id, organizer.body.data.id);
    assert.equal(payload.role, "organizer");
    const wrongPassword = await request(app).post("/api/v1/auth/login")
      .send({ email: "contract-attendee@example.com", password: "wrong" });
    const missingEmail = await request(app).post("/api/v1/auth/login")
      .send({ email: "missing-contract@example.com", password: "wrong" });
    assert.equal(wrongPassword.status, 401);
    assert.equal(missingEmail.status, 401);
    assert.equal(wrongPassword.body.message, missingEmail.body.message);

    const token = organizerLogin.body.data.token as string;
    const attendeeAuth = attendeeLogin.body.data.token as string;
    const otherAuth = otherLogin.body.data.token as string;
    const expired = jwt.sign(
      { id: attendee.body.data.id, role: "attendee" },
      "integration-test-secret",
      { expiresIn: -1 }
    );
    for (const invalid of ["not-a-token", `Bearer ${expired}`]) {
      assert.equal((await request(app).get("/api/v1/bookings")
        .set("Authorization", invalid)).status, 401);
    }

    const input = {
      title: "Contract event", description: "Contract description", category: "test",
      date: new Date(Date.now() + 86400000 * 10).toISOString(),
      location: "Dhaka", total_seats: 5, price: 12.5,
    };
    assert.equal((await request(app).post("/api/v1/events")
      .set("Authorization", attendeeAuth).send(input)).status, 403);
    const created = await request(app).post("/api/v1/events")
      .set("Authorization", `Bearer ${token}`).send({ ...input, organizer_id: otherOrganizer.body.data.id });
    assert.equal(created.status, 201);
    assert.equal(created.body.message, "Event created successfully");
    assert.deepEqual(keys(created.body.data), eventFields);
    assert.equal(created.body.data.organizer_id, organizer.body.data.id);
    assert.equal(created.body.data.available_seats, 5);
    assert.equal(created.body.data.price, "12.50");
    const id = created.body.data.id as number;

    const listing = await request(app).get("/api/v1/events").query({ search: "CONTRACT EVENT" });
    assert.equal(listing.status, 200);
    assert.equal(listing.body.message, "Events retrieved successfully");
    assert.ok(listing.body.data.some((event: { id: number }) => event.id === id));
    const missingSearch = await request(app).get("/api/v1/events")
      .query({ search: "no-such-event-contract-test" });
    assert.deepEqual(missingSearch.body.data, []);
    const single = await request(app).get(`/api/v1/events/${id}`);
    assert.equal(single.status, 200);
    assert.equal(single.body.message, "Event retrieved successfully");
    assert.deepEqual(keys(single.body.data), [...eventFields, "organizer"].sort());
    assert.deepEqual(keys(single.body.data.organizer), ["email", "id", "name"]);

    assert.equal((await request(app).patch("/api/v1/events/2147483647")
      .set("Authorization", attendeeAuth).send({ title: "Missing" })).status, 404);
    assert.equal((await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", otherAuth).send({ title: "Forbidden" })).status, 403);
    assert.equal((await request(app).delete(`/api/v1/events/${id}`)
      .set("Authorization", otherAuth)).status, 403);
    assert.equal((await request(app).post("/api/v1/bookings")
      .set("Authorization", token).send({ event_id: id, tickets_booked: 1 })).status, 403);
    assert.equal((await request(app).post("/api/v1/bookings")
      .set("Authorization", attendeeAuth).send({ event_id: 2147483647, tickets_booked: 1 })).status, 404);

    const booked = await request(app).post("/api/v1/bookings")
      .set("Authorization", `Bearer ${attendeeAuth}`).send({ event_id: id, tickets_booked: 2 });
    assert.equal(booked.status, 201);
    assert.equal(booked.body.message, "Tickets booked successfully");
    assert.deepEqual(keys(booked.body.data), bookingFields);
    assert.equal(booked.body.data.attendee_id, attendee.body.data.id);
    assert.equal(booked.body.data.total_price, "25.00");
    const bookingId = booked.body.data.id as number;
    const history = await request(app).get("/api/v1/bookings").set("Authorization", attendeeAuth);
    assert.equal(history.status, 200);
    assert.equal(history.body.message, "Bookings retrieved successfully");
    assert.deepEqual(keys(history.body.data[0]), [
      "id", "event", "tickets_booked", "total_price", "status", "created_at",
    ].sort());
    assert.deepEqual(keys(history.body.data[0].event), ["date", "id", "location", "title"]);
    assert.deepEqual((await request(app).get("/api/v1/bookings")
      .set("Authorization", otherAuth)).body.data, []);
    assert.equal((await request(app).patch("/api/v1/bookings/2147483647/cancel")
      .set("Authorization", otherAuth)).status, 404);
    assert.equal((await request(app).patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set("Authorization", otherAuth)).status, 403);

    const updated = await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", token).send({ total_seats: 6 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.message, "Event updated successfully");
    assert.deepEqual(keys(updated.body.data), eventFields);
    assert.equal(updated.body.data.available_seats, 4);
    const cancelled = await request(app).patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set("Authorization", attendeeAuth);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.message, "Booking cancelled successfully");
    assert.deepEqual(keys(cancelled.body.data), bookingFields);
    assert.equal(cancelled.body.data.status, "cancelled");
    assert.equal((await request(app).patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set("Authorization", attendeeAuth)).status, 409);
    const deleted = await request(app).delete(`/api/v1/events/${id}`).set("Authorization", token);
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, {
      success: true, message: "Event deleted successfully", data: null,
    });
    assert.deepEqual((await request(app).get("/api/v1/bookings")
      .set("Authorization", attendeeAuth)).body.data, []);
  });

  it("returns field errors for invalid IDs and malformed URL encoding", async () => {
    for (const id of ["abc", "0", "2147483648", "%E0%A4"]) {
      const event = `/api/v1/events/${id}`;
      for (const call of [
        request(app).get(event),
        request(app).patch(event).set("Authorization", organizerToken).send({ price: 1 }),
        request(app).delete(event).set("Authorization", organizerToken),
        request(app).patch(`/api/v1/bookings/${id}/cancel`).set("Authorization", attendeeToken),
      ]) {
        const response = await call;
        assert.equal(response.status, 400);
        assert.deepEqual(response.body, {
          success: false,
          message: "Validation Error",
          errors: [{ field: "id", message: "Must be a positive integer" }],
        });
      }
    }
  });

  it("rejects malformed email addresses before registration or login", async () => {
    for (const action of ["signup", "login"]) {
      const response = await request(app).post(`/api/v1/auth/${action}`)
        .send({ name: "Test", email: "not-an-email", password: "pass" });
      assert.equal(response.status, 400);
      assert.equal(response.body.errors[0].field, "email");
    }
  });

  it("checks the timezone offset when creating and updating an event", async () => {
    const input = {
      title: "Timezone", description: "Test", category: "tech", location: "Dhaka",
      total_seats: 3, price: 1, date: "2035-06-05T15:00:00+06:00",
    };
    const create = (date: string) => request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).send({ ...input, date });
    const event = await create(input.date);
    assert.equal(event.status, 201);
    assert.equal(event.body.data.date, "2035-06-05T09:00:00.000Z");

    for (const date of ["2035-06-05T10:00:00+16:00", "2035-06-05T10:00:00-1600"]) {
      const update = request(app).patch(`/api/v1/events/${event.body.data.id}`)
        .set("Authorization", organizerToken).send({ date });
      for (const response of [await create(date), await update]) {
        assert.equal(response.status, 400);
        assert.equal(response.body.errors[0].field, "date");
      }
    }
  });

  it("preserves the exact price from the JSON number through booking and cancellation", async () => {
    const created = await request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).type("json").send(`{
        "title":"Concert", "description":"Music", "category":"music", "location":"Dhaka",
        "date":"${new Date(Date.now() + 86400000).toISOString()}",
        "total_seats":5, "price":100000000000000.01
      }`);
    assert.equal(created.status, 201);
    assert.equal(created.body.data.price, "100000000000000.01");
    const id = created.body.data.id;
    const book = () => request(app).post("/api/v1/bookings").set("Authorization", attendeeToken)
      .send({ event_id: id, tickets_booked: 2 });
    const first = await book();
    assert.equal(first.body.data.total_price, "200000000000000.02");
    const change = (price: string) => request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).type("json").send(`{"price":${price}}`);
    for (const price of ['"12.34"', "100000000000000.001", "1e-400", "-0.01"]) {
      const response = await change(price);
      assert.equal(response.status, 400);
      assert.equal(response.body.errors[0].field, "price");
    }
    const changed = await change("9007199254740993e-2");
    assert.equal(changed.body.data.price, "90071992547409.93");
    assert.equal((await book()).body.data.total_price, "180143985094819.86");
    const cancelled = await request(app).patch(`/api/v1/bookings/${first.body.data.id}/cancel`)
      .set("Authorization", attendeeToken);
    assert.equal(cancelled.body.data.total_price, "200000000000000.02");
    assert.equal((await change("1.2300")).body.data.price, "1.23");
  });

  it("keeps inventory and original totals consistent for direct SQL writes", async () => {
    const organizer = jwt.verify(organizerToken, "integration-test-secret") as jwt.JwtPayload;
    const attendee = jwt.verify(attendeeToken, "integration-test-secret") as jwt.JwtPayload;
    const event = await db.query(
      `INSERT INTO events (title, description, category, date, location, total_seats,
                           available_seats, price, organizer_id)
       VALUES ('Market', 'Test', 'local', NOW() + INTERVAL '1 day', 'Dhaka', 10, 2, 12.50, $1)
       RETURNING id, available_seats`, [organizer.id]
    );
    const id = event.rows[0].id;
    const seats = async () => (await db.query(
      "SELECT available_seats FROM events WHERE id = $1", [id]
    )).rows[0].available_seats;
    assert.equal(event.rows[0].available_seats, 10);

    const booking = await db.query(
      `INSERT INTO bookings (event_id, attendee_id, tickets_booked)
       VALUES ($1, $2, 2) RETURNING id, total_price`, [id, attendee.id]
    );
    const bookingId = booking.rows[0].id;
    assert.equal(booking.rows[0].total_price, "25.00");
    assert.equal(await seats(), 8);
    await assert.rejects(db.query("UPDATE events SET total_seats = 1 WHERE id = $1", [id]), { code: "23514" });
    await db.query("UPDATE events SET total_seats = 12, price = 20 WHERE id = $1", [id]);
    assert.equal(await seats(), 10);
    await assert.rejects(db.query(
      "UPDATE bookings SET total_price = 1 WHERE id = $1", [bookingId]
    ), { code: "23514" });
    const result = await db.query(
      "UPDATE bookings SET status = 'cancelled' WHERE id = $1 RETURNING total_price", [bookingId]
    );
    assert.equal(result.rows[0].total_price, "25.00");
    assert.equal(await seats(), 12);
    await db.query("DELETE FROM events WHERE id = $1", [id]);
    assert.equal((await db.query("SELECT id FROM bookings WHERE id = $1", [bookingId])).rowCount, 0);
  });

  it("uses the current price after waiting for a concurrent event update", async () => {
    const event = await request(app).post("/api/v1/events").set("Authorization", organizerToken).send({
      title: "Price change", description: "Test", category: "test",
      date: new Date(Date.now() + 86400000 * 10).toISOString(),
      location: "Dhaka", total_seats: 2, price: 10,
    });
    const booking = await bookAfterEventChange(event.body.data.id, "price", 20);
    assert.equal(booking.status, 201);
    assert.equal(booking.body.data.total_price, "20.00");
  });

  it("validates database-compatible dates and preserves exact monetary response formats", async () => {
    const body = {
      title: "Literal_%\\test", description: "Test", category: "test",
      date: new Date(Date.now() + 86400000 * 10).toISOString(),
      location: "Dhaka", total_seats: 2, price: 20,
    };
    const invalid = await request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).send({ ...body, date: "0000-01-01T00:00:00Z" });
    assert.equal(invalid.status, 400);

    const largePrice = await request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).send({ ...body, title: "Large price", price: 100000000000000 });
    assert.equal(largePrice.status, 201);
    assert.equal(largePrice.body.data.price, "100000000000000.00");

    const event = await request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).send(body);
    assert.equal(event.status, 201);
    const id = event.body.data.id;
    const invalidUpdate = await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).send({ date: "0000-01-01T00:00:00Z" });
    assert.equal(invalidUpdate.status, 400);
    const invalidText = await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).send({ title: "Test\0" });
    assert.equal(invalidText.status, 400);

    await db.query("UPDATE events SET price = $1::numeric WHERE id = $2", ["20", id]);
    assert.equal((await request(app).get(`/api/v1/events/${id}`)).body.data.price, "20.00");
    const list = await request(app).get("/api/v1/events");
    assert.equal(list.body.data.find((item: { id: number }) => item.id === id).price, "20.00");
    const updated = await request(app).patch(`/api/v1/events/${id}`)
      .set("Authorization", organizerToken).send({ location: "Updated" });
    assert.equal(updated.body.data.price, "20.00");

    const booking = await request(app).post("/api/v1/bookings")
      .set("Authorization", attendeeToken).send({ event_id: id, tickets_booked: 2 });
    assert.equal(booking.body.data.total_price, "40.00");
    await db.query("UPDATE bookings SET total_price = $1::numeric WHERE id = $2", ["40", booking.body.data.id]);
    const history = await request(app).get("/api/v1/bookings").set("Authorization", attendeeToken);
    assert.equal(history.body.data.find((item: { id: number }) => item.id === booking.body.data.id).total_price, "40.00");
    const cancelled = await request(app).patch(`/api/v1/bookings/${booking.body.data.id}/cancel`)
      .set("Authorization", attendeeToken);
    assert.equal(cancelled.body.data.total_price, "40.00");
  });

  it("searches for literal partial text, including SQL wildcard characters and spaces", async () => {
    for (const search of ["_", "%", "\\"]) {
      const response = await request(app).get("/api/v1/events").query({ search });
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data.map((event: { title: string }) => event.title), ["Literal_%\\test"]);
    }
    const response = await request(app).get("/api/v1/events").query({ search: " Literal " });
    assert.deepEqual(response.body.data, []);
  });

  it("rejects text that PostgreSQL cannot store or search", async () => {
    const invalidEmail = await request(app).post("/api/v1/auth/login")
      .send({ email: "test\0@example.com", password: "pass" });
    assert.equal(invalidEmail.status, 400);
    const invalidName = await request(app).post("/api/v1/auth/signup")
      .send({ name: "Test\0", email: "null@example.com", password: "pass" });
    assert.equal(invalidName.status, 400);
    const invalidEvent = await request(app).post("/api/v1/events")
      .set("Authorization", organizerToken).send({
        title: "Test\0", description: "Test", category: "test",
        date: new Date(Date.now() + 86400000 * 10).toISOString(),
        location: "Dhaka", total_seats: 2, price: 20,
      });
    assert.equal(invalidEvent.status, 400);
    const search = await request(app).get("/api/v1/events").query({ search: "\0" });
    assert.equal(search.status, 400);
  });

  it("rechecks the event date after waiting for a concurrent update", async () => {
    const event = await request(app).post("/api/v1/events").set("Authorization", organizerToken).send({
      title: "Date change", description: "Test", category: "test",
      date: new Date(Date.now() + 86400000 * 10).toISOString(),
      location: "Dhaka", total_seats: 2, price: 10,
    });
    const booking = await bookAfterEventChange(event.body.data.id, "date", "2000-01-01T00:00:00Z");
    assert.equal(booking.status, 400);
  });

  it("rejects bookings and cancellations after an event starts", async () => {
    const event = await request(app).post("/api/v1/events").set("Authorization", organizerToken).send({
      title: "Date rules", description: "Test", category: "test",
      date: new Date(Date.now() + 86400000 * 10).toISOString(),
      location: "Dhaka", total_seats: 2, price: 10,
    });
    const id = event.body.data.id;
    const booking = await request(app).post("/api/v1/bookings").set("Authorization", attendeeToken)
      .send({ event_id: id, tickets_booked: 1 });
    assert.equal(booking.status, 201);
    assert.equal((await request(app).patch(`/api/v1/events/${id}`).set("Authorization", organizerToken)
      .send({ date: "2000-01-01T00:00:00Z" })).status, 200);
    assert.equal((await request(app).post("/api/v1/bookings").set("Authorization", attendeeToken)
      .send({ event_id: id, tickets_booked: 1 })).status, 400);
    assert.equal((await request(app).patch(`/api/v1/bookings/${booking.body.data.id}/cancel`)
      .set("Authorization", attendeeToken)).status, 400);
  });
});
