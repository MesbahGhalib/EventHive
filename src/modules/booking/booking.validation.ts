import { ValidationError } from "../../middleware/validation.middleware";

export function validateCreateBooking(body: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!Number.isInteger(body.event_id) || Number(body.event_id) <= 0 || Number(body.event_id) > 2147483647) {
    errors.push({ field: "event_id", message: "Event id must be a positive integer" });
  }
  if (!Number.isInteger(body.tickets_booked) || Number(body.tickets_booked) <= 0 || Number(body.tickets_booked) > 2147483647) {
    errors.push({ field: "tickets_booked", message: "Must be at least 1" });
  }
  return errors;
}
