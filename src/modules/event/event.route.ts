import { Router } from "express";
import { authenticate, requireOrganizer } from "../../middleware/auth.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { EventController } from "./event.controller";
import { EventRepository } from "./event.repository";
import { EventService } from "./event.service";
import { validateCreateEvent } from "./event.validation";

const repository = new EventRepository();
const service = new EventService(repository);
const controller = new EventController(service);

export const eventRouter = Router();

eventRouter.post(
  "/",
  authenticate,
  requireOrganizer,
  validateBody(validateCreateEvent),
  controller.create
);
eventRouter.get("/", controller.findAll);
eventRouter.get("/:id", controller.findById);
eventRouter.patch(
  "/:id",
  authenticate,
  controller.update
);
eventRouter.delete(
  "/:id",
  authenticate,
  controller.delete
);
