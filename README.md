# EventHive API

Anyone can [browse events](https://eventhive-api-delta.vercel.app/api/v1/events) and search by title or description. Sign in to reserve tickets, check your bookings or cancel before an event starts. Organizers can also manage their own events.

EventHive uses Express 5, TypeScript and PostgreSQL. When two people try to book the last seat, the first transaction locks the event. The second checks availability again after the lock is released.

## Final Submission Checklist

- [x] **GitHub Repo (Public)** — <https://github.com/MesbahGhalib/EventHive>
- [x] **Live Deployment (Public)** — <https://eventhive-api-delta.vercel.app>
- [x] **Interview Video (Public)** — <https://youtu.be/Rg941gxEtL8>

## Run it locally

You'll need Node.js 22 or 24 and an empty PostgreSQL database. The examples use a database named `eventhive`.

```sh
git clone https://github.com/MesbahGhalib/EventHive.git
cd EventHive
npm ci
```

Copy [`.env.example`](.env.example) to `.env` in the project root. Set `DATABASE_URL` to your connection string and choose a random secret for signing tokens. You can leave the last two settings at their defaults.

```dotenv
DATABASE_URL=postgresql://user:password@localhost:5432/eventhive
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=7d
PORT=3000
```

```sh
npm run migrate
npm run dev
```

Open [localhost:3000/api/v1/events](http://localhost:3000/api/v1/events). On a fresh database you'll get an empty list.

```json
{
  "success": true,
  "message": "Events retrieved successfully",
  "data": []
}
```

## Try a booking

Use two accounts for this example. An organizer can book tickets for someone else's event, but can't book their own.

All paths below start with `/api/v1`. Send request bodies as `application/json`. The IDs in the examples are for a fresh database. Use the IDs you get back from the API.

### Create an organizer account

`POST /auth/signup`

```json
{
  "name": "Nadia Rahman",
  "email": "nadia@example.com",
  "password": "example-password",
  "role": "organizer"
}
```

Signup returns `201` with the user's `id`, `name`, `email`, `role`, `created_at` and `updated_at`. For the second account, use a different email and leave out `role`. It defaults to `attendee`.

### Sign in

`POST /auth/login`

```json
{
  "email": "nadia@example.com",
  "password": "example-password"
}
```

Use `data.token` from the login response for protected requests. `data.user` contains your `id`, `name`, `email` and `role`. Both header formats work.

```http
Authorization: Bearer <token>
```

```http
Authorization: <token>
```

### Schedule a photo walk

`POST /events` with the organizer's token

```json
{
  "title": "Old Dhaka Photo Walk",
  "description": "Bring a phone or camera. We'll walk from the park to Sadarghat.",
  "category": "photography",
  "date": "2027-11-12T07:00:00+06:00",
  "location": "Bahadur Shah Park, Dhaka",
  "total_seats": 12,
  "price": 250
}
```

Pick a future date if you're following along. The API takes the organizer's ID from the token and starts with all 12 seats available. Send the price as a number with up to two decimal places. Use `0` for a free event.

The `201` response shows the start time in UTC and the ticket price as a string.

```json
{
  "success": true,
  "message": "Event created successfully",
  "data": {
    "id": 1,
    "title": "Old Dhaka Photo Walk",
    "description": "Bring a phone or camera. We'll walk from the park to Sadarghat.",
    "category": "photography",
    "date": "2027-11-12T01:00:00.000Z",
    "location": "Bahadur Shah Park, Dhaka",
    "total_seats": 12,
    "available_seats": 12,
    "price": "250.00",
    "organizer_id": 1,
    "created_at": "2027-10-01T09:00:00.000Z",
    "updated_at": "2027-10-01T09:00:00.000Z"
  }
}
```

### Reserve two seats

Sign in with the attendee account and use its token for `POST /bookings`.

```json
{
  "event_id": 1,
  "tickets_booked": 2
}
```

The server calculates the total using the ticket price at the time of booking.

```json
{
  "success": true,
  "message": "Tickets booked successfully",
  "data": {
    "id": 1,
    "event_id": 1,
    "attendee_id": 2,
    "tickets_booked": 2,
    "total_price": "500.00",
    "status": "confirmed",
    "created_at": "2027-10-01T09:15:00.000Z",
    "updated_at": "2027-10-01T09:15:00.000Z"
  }
}
```

`GET /events/1` should now show 10 seats left. To release both seats, send `PATCH /bookings/1/cancel` with the attendee's token and no body. Use the **booking ID** here, even when it happens to match the event ID.

## API reference

Use `https://eventhive-api-delta.vercel.app` as the base URL. The tables below show the full paths. Successful responses include `success`, `message` and `data`. Dates are in UTC and prices are strings with two decimal places.

### Accounts

| Method and path | Access | Success | Common errors |
| --- | --- | --- | --- |
| `POST /api/v1/auth/signup` | Public | `201` User registered | `400` Invalid fields, `409` Email already registered |
| `POST /api/v1/auth/login` | Public | `200` Token and user details | `400` Invalid fields, `401` Incorrect email or password |

### Events

| Method and path | Access | Success | Common errors |
| --- | --- | --- | --- |
| `GET /api/v1/events` | Public | `200` Events, newest first | `400` Invalid search parameter |
| `GET /api/v1/events/:id` | Public | `200` Event with organizer details | `400` Invalid ID, `404` Event missing |
| `POST /api/v1/events` | Organizer | `201` New event | `400` Invalid fields, `403` Attendee account |
| `PATCH /api/v1/events/:id` | Event owner | `200` Updated event | `400` Invalid ID, empty update, invalid fields or capacity below tickets sold, `403` Wrong owner, `404` Event missing |
| `DELETE /api/v1/events/:id` | Event owner | `200` with `data: null` | `400` Invalid ID or confirmed bookings, `403` Wrong owner, `404` Event missing |

`GET /api/v1/events?search=dhaka` matches part of the title or description, ignoring case. An empty search result returns `data: []`. A single event also includes `organizer` with the organizer's `id`, `name` and `email`.

For an update, send only the fields you want to change. You can edit `title`, `description`, `category`, `date`, `location`, `total_seats` and `price`.

```json
{
  "total_seats": 16,
  "price": 300
}
```

You can't reduce capacity below the number of confirmed tickets. With two tickets still booked, raising capacity to 16 leaves 14 seats available. The original booking stays at `"500.00"`. The next person pays `"300.00"` per ticket.

You can delete an event once it has no confirmed bookings. Deleting the event also removes its cancelled bookings.

### Bookings

| Method and path | Access | Success | Common errors |
| --- | --- | --- | --- |
| `POST /api/v1/bookings` | Signed in | `201` Confirmed booking | `400` Invalid fields, insufficient seats or event started, `403` Own event, `404` Event missing |
| `GET /api/v1/bookings` | Signed in | `200` Your bookings, newest first | `401` Missing or invalid token |
| `PATCH /api/v1/bookings/:id/cancel` | Booking owner | `200` Cancelled booking | `400` Invalid ID or event started, `403` Wrong owner, `404` Booking missing, `409` Already cancelled |

Booking history includes confirmed and cancelled bookings. Each entry has `id`, `tickets_booked`, `total_price`, `status`, `created_at` and an `event` object with `id`, `title`, `date` and `location`. If you haven't booked anything, the list is empty.

Cancellation returns the original booking with `status` set to `cancelled` and a new `updated_at` timestamp.

### Errors

Every protected route returns `401` for a missing, expired or invalid token. A `400` validation error points to the field that needs fixing. Here's what happens if you request zero tickets.

```json
{
  "success": false,
  "message": "Validation Error",
  "errors": [
    { "field": "tickets_booked", "message": "Must be at least 1" }
  ]
}
```

When there aren't enough seats, the API returns `400` with the message `"Insufficient available seats for this event"`.

## Tests and builds

`npm test` runs the unit and HTTP tests. To include the PostgreSQL tests, create a separate test database and set `TEST_DATABASE_URL` in your shell. The suite creates a temporary schema and drops it when the tests finish.

```sh
TEST_DATABASE_URL=postgresql://user:password@localhost:5432/eventhive_test npm test
```

In PowerShell, set the variable before running the tests.

```powershell
$env:TEST_DATABASE_URL = "postgresql://user:password@localhost:5432/eventhive_test"
npm test
```

Run `npm run typecheck` to check the TypeScript types. To run the compiled server, use `npm run build` followed by `npm start`.

## Deployment and upgrades

The [live API](https://eventhive-api-delta.vercel.app) runs on Vercel with PostgreSQL on Neon. For a new deployment, set `DATABASE_URL`, `JWT_SECRET` and `JWT_EXPIRES_IN` in the project settings. Run the migrations against the target database before serving requests.

Install the Vercel CLI and sign in once with `npm i -g vercel` and `vercel login`. From the project root, run both commands below for each release.

```sh
npm run build
vercel --prod
```

Vercel routes every request to `dist/server.js`. This file comes from the local build and isn't checked into Git. The ESM bundle uses `createRequire`. The `postbuild` script rebuilds the separate CommonJS file without that ESM import.

Stop the old server before running `npm run migrate` and start the updated build once the migrations finish. [Migration 005](src/migrations/005_booking_inventory.sql) moves seat adjustments and booking totals into PostgreSQL. Older versions of the API try to update the seat count themselves.

Accounts created before the switch to SHA-256 prehashing need a password reset if the old password was 72 UTF-8 bytes or longer.
