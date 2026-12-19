import { Router } from "express";
import { validateBody } from "../../middleware/validation.middleware";
import { AuthController } from "./auth.controller";
import { AuthRepository } from "./auth.repository";
import { AuthService } from "./auth.service";
import { validateLogin, validateSignup } from "./auth.validation";

const repository = new AuthRepository();
const service = new AuthService(repository);
const controller = new AuthController(service);

export const authRouter = Router();

authRouter.post(
  "/signup",
  validateBody(validateSignup),
  controller.signup
);
authRouter.post(
  "/login",
  validateBody(validateLogin),
  controller.login
);
