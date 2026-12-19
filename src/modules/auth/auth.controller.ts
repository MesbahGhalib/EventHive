import { Request, Response } from "express";
import { AuthService } from "./auth.service";

export class AuthController {
  constructor(private service: AuthService) {}

  signup = async (request: Request, response: Response) => {
    const body = request.body as {
      name: string;
      email: string;
      password: string;
      role?: "attendee" | "organizer";
    };
    const user = await this.service.signup(
      body.name.trim(),
      body.email.trim(),
      body.password,
      body.role || "attendee"
    );
    response.status(201).json({
      success: true,
      message: "User registered successfully",
      data: user,
    });
  };

  login = async (request: Request, response: Response) => {
    const body = request.body as { email: string; password: string };
    const data = await this.service.login(body.email.trim(), body.password);
    response.status(200).json({
      success: true,
      message: "Login successful",
      data,
    });
  };
}
