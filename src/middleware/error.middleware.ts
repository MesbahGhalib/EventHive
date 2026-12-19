import { NextFunction, Request, Response } from "express";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public errors?: Array<{ field: string; message: string }>
  ) {
    super(message);
  }
}

export function errorMiddleware(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
) {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    response.status(400).json({
      success: false,
      message: "Validation Error",
      errors: [{ field: "body", message: "Invalid JSON body" }],
    });
    return;
  }

  if (error instanceof AppError) {
    const body: {
      success: false;
      message: string;
      errors?: Array<{ field: string; message: string }>;
    } = {
      success: false,
      message: error.message,
    };
    if (error.errors) body.errors = error.errors;
    response.status(error.statusCode).json(body);
    return;
  }

  console.error(error);
  response.status(500).json({
    success: false,
    message: "Internal Server Error",
  });
}
