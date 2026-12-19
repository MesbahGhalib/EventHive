import { Request, Response } from "express";
import { AppError } from "../../middleware/error.middleware";
import { validPositiveId } from "../../middleware/validation.middleware";
import { BookingService } from "./booking.service";

export class BookingController {
  constructor(private service: BookingService) {}

  create = async (request: Request, response: Response) => {
    if (!request.user) throw new AppError(401, "Unauthorized");
    const body = request.body as { event_id: number; tickets_booked: number };
    const booking = await this.service.create(
      body.event_id,
      request.user.id,
      body.tickets_booked
    );
    response.status(201).json({
      success: true,
      message: "Tickets booked successfully",
      data: this.formatBooking(booking),
    });
  };

  findHistory = async (request: Request, response: Response) => {
    if (!request.user) throw new AppError(401, "Unauthorized");
    const data = await this.service.findHistory(request.user.id);
    response.status(200).json({
      success: true,
      message: "Bookings retrieved successfully",
      data,
    });
  };

  cancel = async (request: Request, response: Response) => {
    const id = validPositiveId(request.params.id);
    if (!id) throw new AppError(400, "Invalid booking id");
    if (!request.user) throw new AppError(401, "Unauthorized");
    const booking = await this.service.cancel(id, request.user.id);
    response.status(200).json({
      success: true,
      message: "Booking cancelled successfully",
      data: this.formatBooking(booking),
    });
  };

  private formatBooking(booking: {
    id: number;
    event_id: number;
    attendee_id: number;
    tickets_booked: number;
    total_price: string;
    status: "confirmed" | "cancelled";
    created_at: Date;
    updated_at: Date;
  }) {
    return {
      id: booking.id,
      event_id: booking.event_id,
      attendee_id: booking.attendee_id,
      tickets_booked: booking.tickets_booked,
      total_price: booking.total_price,
      status: booking.status,
      created_at: booking.created_at,
      updated_at: booking.updated_at,
    };
  }
}
