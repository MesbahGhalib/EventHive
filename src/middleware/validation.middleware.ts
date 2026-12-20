import { NextFunction, Request, Response } from "express";
import { AppError, invalidIdError } from "./error.middleware";

export type ValidationError = {
  field: string;
  message: string;
};

export function validDatabaseText(value: unknown): value is string {
  return typeof value === "string" && !value.includes("\0");
}

export function validateBody(
  validate: (body: Record<string, unknown>) => ValidationError[]
) {
  return (request: Request, _response: Response, next: NextFunction) => {
    const errors = validate(
      typeof request.body === "object" && request.body !== null
        ? (request.body as Record<string, unknown>)
        : {}
    );
    if (errors.length > 0) {
      throw new AppError(400, "Validation Error", errors);
    }
    next();
  };
}

export function validPositiveId(value: string | string[]): number | null {
  if (typeof value !== "string") return null;
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

export function requireId(value: string | string[]): number {
  const id = validPositiveId(value);
  if (id === null) throw invalidIdError();
  return id;
}
