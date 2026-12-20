/// <reference path="../types/express.d.ts" />
import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "./error.middleware";

export function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction
) {
  const header = request.header("Authorization");
  if (!header) {
    throw new AppError(401, "Unauthorized");
  }

  const token = header.startsWith("Bearer ")
    ? header.slice(7).trim()
    : header.trim();

  if (!token) {
    throw new AppError(401, "Unauthorized");
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret) as JwtPayload;
    if (
      typeof payload.id !== "number" ||
      !Number.isInteger(payload.id) || payload.id < 1 || payload.id > 2147483647 ||
      (payload.role !== "attendee" && payload.role !== "organizer")
    ) {
      throw new AppError(401, "Unauthorized");
    }
    request.user = { id: payload.id, role: payload.role };
    next();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(401, "Unauthorized");
  }
}

export function requireOrganizer(
  request: Request,
  _response: Response,
  next: NextFunction
) {
  if (!request.user || request.user.role !== "organizer") {
    throw new AppError(403, "Forbidden");
  }
  next();
}
