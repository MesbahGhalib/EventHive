import { AppError } from "../../middleware/error.middleware";
import { EventRepository, EventRow } from "./event.repository";
import { validateUpdateEvent } from "./event.validation";

export class EventService {
  constructor(private repository: EventRepository) {}

  async create(
    organizerId: number,
    input: {
      title: string;
      description: string;
      category: string;
      date: string;
      location: string;
      total_seats: number;
      price: number;
    }
  ): Promise<EventRow> {
    return this.repository.create({
      ...input,
      title: input.title.trim(),
      description: input.description.trim(),
      category: input.category.trim(),
      location: input.location.trim(),
      organizer_id: organizerId,
    });
  }

  async findAll(search?: string): Promise<EventRow[]> {
    return this.repository.findAll(search);
  }

  async findById(id: number): Promise<Awaited<ReturnType<EventRepository["findById"]>>> {
    const event = await this.repository.findById(id);
    if (!event) throw new AppError(404, "Event not found");
    return event;
  }

  async update(
    id: number,
    userId: number,
    userRole: "attendee" | "organizer",
    input: unknown
  ): Promise<EventRow> {
    const event = await this.repository.findForUpdate(id);
    if (!event) throw new AppError(404, "Event not found");
    if (userRole !== "organizer") throw new AppError(403, "Forbidden");
    if (event.organizer_id !== userId) throw new AppError(403, "Forbidden");

    const body = typeof input === "object" && input !== null && !Array.isArray(input)
      ? input as Record<string, unknown>
      : {};
    const errors = validateUpdateEvent(body);
    if (errors.length) throw new AppError(400, "Validation Error", errors);

    const fields: Record<string, unknown> = {};
    for (const key of ["title", "description", "category", "date", "location", "total_seats", "price"]) {
      if (key in body) {
        fields[key] = typeof body[key] === "string" ? body[key].trim() : body[key];
      }
    }

    return this.repository.update(id, fields);
  }

  async delete(
    id: number,
    userId: number,
    userRole: "attendee" | "organizer"
  ): Promise<void> {
    const event = await this.repository.findForUpdate(id);
    if (!event) throw new AppError(404, "Event not found");
    if (userRole !== "organizer") throw new AppError(403, "Forbidden");
    if (event.organizer_id !== userId) throw new AppError(403, "Forbidden");
    if (await this.repository.hasConfirmedBookings(id)) {
      throw new AppError(400, "Event cannot be deleted because it has confirmed bookings");
    }
    await this.repository.delete(id);
  }
}
