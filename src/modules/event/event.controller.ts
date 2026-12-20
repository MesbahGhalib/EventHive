import { Request, Response } from "express";
import { requireId, validDatabaseText } from "../../middleware/validation.middleware";
import { AppError } from "../../middleware/error.middleware";
import type { NewEvent } from "./event.repository";
import { EventService } from "./event.service";

export class EventController {
  constructor(private service: EventService) {}

  create = async (request: Request, response: Response) => {
    const body = request.body as NewEvent;
    if (!request.user) throw new AppError(401, "Unauthorized");
    const event = await this.service.create(request.user.id, body);
    response.status(201).json({
      success: true,
      message: "Event created successfully",
      data: event,
    });
  };

  findAll = async (request: Request, response: Response) => {
    const search = request.query.search;
    if (search !== undefined && !validDatabaseText(search)) {
      throw new AppError(400, "Validation Error", [{ field: "search", message: "Invalid search text" }]);
    }
    const events = await this.service.findAll(search);
    response.status(200).json({
      success: true,
      message: "Events retrieved successfully",
      data: events,
    });
  };

  findById = async (request: Request, response: Response) => {
    const id = requireId(request.params.id);
    const event = await this.service.findById(id);
    response.status(200).json({
      success: true,
      message: "Event retrieved successfully",
      data: event,
    });
  };

  update = async (request: Request, response: Response) => {
    const id = requireId(request.params.id);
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
      data: event,
    });
  };

  delete = async (request: Request, response: Response) => {
    const id = requireId(request.params.id);
    if (!request.user) throw new AppError(401, "Unauthorized");
    await this.service.delete(id, request.user.id, request.user.role);
    response.status(200).json({
      success: true,
      message: "Event deleted successfully",
      data: null,
    });
  };
}
