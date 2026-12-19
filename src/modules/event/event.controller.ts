import { Request, Response } from "express";
import { validDatabaseText, validPositiveId } from "../../middleware/validation.middleware";
import { AppError } from "../../middleware/error.middleware";
import { EventService } from "./event.service";

export class EventController {
  constructor(private service: EventService) {}

  create = async (request: Request, response: Response) => {
    const body = request.body as {
      title: string;
      description: string;
      category: string;
      date: string;
      location: string;
      total_seats: number;
      price: number;
    };
    if (!request.user) throw new AppError(401, "Unauthorized");
    const event = await this.service.create(request.user.id, body);
    response.status(201).json({
      success: true,
      message: "Event created successfully",
      data: this.formatEvent(event),
    });
  };

  findAll = async (request: Request, response: Response) => {
    const search = typeof request.query.search === "string"
      ? request.query.search
      : undefined;
    if (search !== undefined && !validDatabaseText(search)) {
      throw new AppError(400, "Validation Error", [{ field: "search", message: "Invalid search text" }]);
    }
    const events = await this.service.findAll(search);
    response.status(200).json({
      success: true,
      message: "Events retrieved successfully",
      data: events.map((event) => this.formatEvent(event)),
    });
  };

  findById = async (request: Request, response: Response) => {
    const id = validPositiveId(request.params.id);
    if (!id) throw new AppError(400, "Invalid event id");
    const event = await this.service.findById(id);
    if (!event) throw new AppError(404, "Event not found");
    response.status(200).json({
      success: true,
      message: "Event retrieved successfully",
      data: this.formatEvent(event),
    });
  };

  update = async (request: Request, response: Response) => {
    const id = validPositiveId(request.params.id);
    if (!id) throw new AppError(400, "Invalid event id");
    if (!request.user) throw new AppError(401, "Unauthorized");
    const event = await this.service.update(
      id,
      request.user.id,
      request.user.role,
      request.body
    );
    response.status(200).json({
      success: true,
      message: "Event updated successfully",
      data: this.formatEvent(event),
    });
  };

  delete = async (request: Request, response: Response) => {
    const id = validPositiveId(request.params.id);
    if (!id) throw new AppError(400, "Invalid event id");
    if (!request.user) throw new AppError(401, "Unauthorized");
    await this.service.delete(id, request.user.id, request.user.role);
    response.status(200).json({
      success: true,
      message: "Event deleted successfully",
      data: null,
    });
  };

  private formatEvent(event: {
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
    organizer?: { id: number; name: string; email: string };
    created_at: Date;
    updated_at: Date;
  }) {
    return {
      ...event,
      price: event.price,
    };
  }
}
