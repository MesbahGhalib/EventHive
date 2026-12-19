import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { BookingController } from "./booking.controller";
import { BookingRepository } from "./booking.repository";
import { BookingService } from "./booking.service";
import { validateCreateBooking } from "./booking.validation";

const repository = new BookingRepository();
const service = new BookingService(repository);
const controller = new BookingController(service);

export const bookingRouter = Router();

bookingRouter.post(
  "/",
  authenticate,
  validateBody(validateCreateBooking),
  controller.create
);
bookingRouter.get("/", authenticate, controller.findHistory);
bookingRouter.patch("/:id/cancel", authenticate, controller.cancel);
