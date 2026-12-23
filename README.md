# EventHive API

EventHive is a ticket booking API built with Express 5, TypeScript and PostgreSQL. Anyone can [browse events](https://eventhive-api-delta.vercel.app/api/v1/events). Sign in to book tickets or cancel a reservation. Organizers can also publish events, set ticket prices and adjust the number of seats.

## Final Submission Checklist

- [x] [GitHub repository](https://github.com/MesbahGhalib/EventHive)
- [x] [Live deployment](https://eventhive-api-delta.vercel.app)
- [x] [Interview video](https://youtu.be/Rg941gxEtL8) (JWT authentication and role-based access control)

## Run it locally

Use Node.js 22 or 24 and an empty PostgreSQL database.

```sh
git clone https://github.com/MesbahGhalib/EventHive.git
cd EventHive
npm ci
```

Copy [`.env.example`](.env.example) to `.env` in the project root. Replace the database URL and choose a random secret for signing tokens. This example uses a local database named `eventhive`.

```dotenv
DATABASE_URL=postgresql://user:password@localhost:5432/eventhive
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=7d
PORT=3000
```

Run the migrations, then start the server.

```sh
npm run migrate
npm run dev
```

Open [localhost:3000/api/v1/events](http://localhost:3000/api/v1/events). You should see `"data": []` until you create your first event.

The live API runs on Vercel with PostgreSQL on Neon. Run `npm run build` before `vercel --prod` so Vercel picks up the latest `dist/server.js`.

## API reference

Use `http://localhost:3000` for the examples below. The same paths work on the live API at `https://eventhive-api-delta.vercel.app`. Send request bodies as `application/json`.

Successful responses contain `success`, `message` and `data`. Use the IDs your server returns when you try the examples.

### Accounts

| Request | Success | Errors |
| --- | --- | --- |
| `POST /api/v1/auth/signup` | `201` New account | `400` Invalid fields, `409` Email already registered |
| `POST /api/v1/auth/login` | `200` Token and user details | `400` Invalid fields, `401` Incorrect email or password |

Both routes are public. To try the booking flow, create two accounts. Start with the organizer.

```json
{
  "name": "Nadia Rahman",
  "email": "nadia@example.com",
  "password": "example-password",
  "role": "organizer"
}
```

The response includes `id`, `name`, `email`, `role`, `created_at` and `updated_at`. Sign up again with a different email and leave out `role`. It defaults to `attendee`.

Log in as the organizer to create an event.

```json
{
  "email": "nadia@example.com",
  "password": "example-password"
}
```

Login returns a JWT in `data.token` and your `id`, `name`, `email` and `role` in `data.user`.

Send `Authorization: Bearer <token>` or `Authorization: <token>` on protected routes. A missing, expired or invalid token returns `401`.

### Events

| Request | Access | Success | Errors |
| --- | --- | --- | --- |
| `GET /api/v1/events` | Public | `200` Events, newest first | `400` Invalid search parameter |
| `GET /api/v1/events/:id` | Public | `200` Event and organizer | `400` Invalid ID, `404` Event not found |
| `POST /api/v1/events` | Organizer | `201` New event | `400` Invalid fields, `403` Attendee account |
| `PATCH /api/v1/events/:id` | Event owner | `200` Updated event | `400` Invalid ID, empty update or invalid fields, `403` Wrong owner, `404` Event not found |
| `DELETE /api/v1/events/:id` | Event owner | `200` with `data: null` | `400` Invalid ID or confirmed bookings, `403` Wrong owner, `404` Event not found |

[`GET /api/v1/events?search=dhaka`](https://eventhive-api-delta.vercel.app/api/v1/events?search=dhaka) finds events with “dhaka” anywhere in the title or description, ignoring case. If nothing matches, you get `data: []`.

#### Create an event

All seven fields are required. Use a positive integer for `total_seats` and a price of `0` or more with up to two decimal places.

```json
{
  "title": "Old Dhaka Photo Walk",
  "description": "Meet at the park gate at 7 am. We'll walk to Sadarghat.",
  "category": "photography",
  "date": "2027-11-12T07:00:00+06:00",
  "location": "Bahadur Shah Park, Dhaka",
  "total_seats": 12,
  "price": 250
}
```

The API takes `organizer_id` from the token. The `201` response shows all 12 seats available, the start time in UTC and the price as a string.

```json
{
  "success": true,
  "message": "Event created successfully",
  "data": {
    "id": 1,
    "title": "Old Dhaka Photo Walk",
    "description": "Meet at the park gate at 7 am. We'll walk to Sadarghat.",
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

`GET /api/v1/events/1` also includes the organizer's `id`, `name` and `email` under `data.organizer`.

#### Change or delete an event

Only the organizer who created an event can edit or delete it. Send at least one of `title`, `description`, `category`, `date`, `location`, `total_seats` or `price` in a `PATCH` request.

To add four seats to the photo walk, send this body to `PATCH /api/v1/events/1`.

```json
{ "total_seats": 16 }
```

With two tickets sold, that leaves 14 seats available. Setting `total_seats` below the number of confirmed tickets returns `400`. Price changes apply only to new bookings.

You can delete an event once it has no confirmed bookings. Deleting it also removes its cancelled bookings.

### Bookings

| Request | Access | Success | Errors |
| --- | --- | --- | --- |
| `POST /api/v1/bookings` | Signed in | `201` Confirmed booking | `400` Invalid fields, too few seats or event already started, `403` Own event, `404` Event not found |
| `GET /api/v1/bookings` | Signed in | `200` Your bookings, newest first | `401` Missing or invalid token |
| `PATCH /api/v1/bookings/:id/cancel` | Booking owner | `200` Cancelled booking | `400` Invalid ID or event already started, `403` Wrong owner, `404` Booking not found, `409` Already cancelled |

#### Reserve two tickets

Sign in as the attendee and use that token to book the photo walk. Set `event_id` to the ID returned when you created the event. Both `event_id` and `tickets_booked` must be positive integers.

```json
{ "event_id": 1, "tickets_booked": 2 }
```

The two tickets cost 250 each, so the API reserves two seats and returns `"500.00"` as the total. If you use the organizer's token for their own event, you'll get `403`. Organizers can book other people's events.

```json
{
  "success": true,
  "message": "Tickets booked successfully",
  "data": {
    "id": 7,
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

#### Find or cancel a booking

`GET /api/v1/bookings` returns your confirmed and cancelled bookings. Each entry includes `id`, `tickets_booked`, `total_price`, `status`, `created_at` and an `event` object with `id`, `title`, `date` and `location`. An account with no bookings gets `data: []`.

Use the **booking ID** to cancel. Here the booking ID is `7`, so send `PATCH /api/v1/bookings/7/cancel` with the attendee's token and no body.

Cancellation frees both seats and returns the booking with `status` set to `cancelled` and a new `updated_at` timestamp. You can only book or cancel before the event starts.

### Validation errors

If you send `"tickets_booked": 0`, the API returns `400` and identifies the field you need to change.

```json
{
  "success": false,
  "message": "Validation Error",
  "errors": [
    { "field": "tickets_booked", "message": "Must be at least 1" }
  ]
}
```

If you request more seats than are available, the API returns `400` with the message `"Insufficient available seats for this event"`.
