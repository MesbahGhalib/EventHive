import { AppError } from "../../middleware/error.middleware";
import { BookingRepository, BookingRow } from "./booking.repository";

export class BookingService {
  constructor(private repository: BookingRepository) {}

  async create(eventId: number, attendeeId: number, tickets: number): Promise<BookingRow> {
    return this.repository.create(eventId, attendeeId, tickets);
  }

  async findHistory(attendeeId: number) {
    return this.repository.findHistory(attendeeId);
  }

  async cancel(id: number, userId: number): Promise<BookingRow> {
    const booking = await this.repository.findById(id);
    if (!booking) throw new AppError(404, "Booking not found");
    if (booking.attendee_id !== userId) {
      throw new AppError(403, "Booking belongs to another user");
    }
    if (booking.status === "cancelled") {
      throw new AppError(409, "Booking is already cancelled");
    }
    if (new Date(booking.event_date).getTime() <= Date.now()) {
      throw new AppError(400, "A booking cannot be cancelled after the event has started");
    }
    return this.repository.cancel(id, booking.event_id, booking.tickets_booked);
  }
}
