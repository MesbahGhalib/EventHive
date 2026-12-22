import express from "express";
import { errorMiddleware } from "./middleware/error.middleware";
import { authRouter } from "./modules/auth/auth.route";
import { eventRouter } from "./modules/event/event.route";
import { readEventPrice } from "./modules/event/event.price";
import { bookingRouter } from "./modules/booking/booking.route";

export const app = express();

app.use(express.json({ reviver: readEventPrice }));
app.get("/", (_request, response) => {
  response.json({
    success: true,
    message: "EventHive API",
    data: {
      events: "/api/v1/events",
      documentation: "https://github.com/MesbahGhalib/EventHive#api-reference",
    },
  });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/events", eventRouter);
app.use("/api/v1/bookings", bookingRouter);
app.use(errorMiddleware);

export default app;
