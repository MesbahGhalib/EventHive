import { validDatabaseText, ValidationError } from "../../middleware/validation.middleware";

export function validateSignup(body: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!validDatabaseText(body.name) || body.name.trim().length === 0) {
    errors.push({ field: "name", message: "Name is required" });
  }
  if (!validDatabaseText(body.email) || body.email.trim().length === 0) {
    errors.push({ field: "email", message: "Email is required" });
  }
  if (typeof body.password !== "string" || body.password.length === 0) {
    errors.push({ field: "password", message: "Password is required" });
  }
  if (
    body.role !== undefined &&
    body.role !== "attendee" &&
    body.role !== "organizer"
  ) {
    errors.push({ field: "role", message: "Role must be attendee or organizer" });
  }
  return errors;
}

export function validateLogin(body: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!validDatabaseText(body.email) || body.email.trim().length === 0) {
    errors.push({ field: "email", message: "Email is required" });
  }
  if (typeof body.password !== "string" || body.password.length === 0) {
    errors.push({ field: "password", message: "Password is required" });
  }
  return errors;
}
