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

export function invalidIdError() {
  return new AppError(400, "Validation Error", [
    { field: "id", message: "Must be a positive integer" },
  ]);
}

export function errorMiddleware(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
) {
  if (error instanceof URIError && "status" in error && error.status === 400) {
    error = invalidIdError();
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    error = new AppError(400, "Validation Error", [
      { field: "body", message: "Invalid JSON body" },
    ]);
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
