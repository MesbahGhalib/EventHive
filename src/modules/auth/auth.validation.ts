import { validDatabaseText, ValidationError } from "../../middleware/validation.middleware";

function validEmail(value: string): boolean {
  const [local, domain, extra] = value.split("@");
  if (!local || !domain || extra !== undefined || /\s/.test(value)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;

  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) =>
    /^[a-z0-9-]+$/i.test(label) && !label.startsWith("-") && !label.endsWith("-")
  );
}

export function validateLogin(body: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!validDatabaseText(body.email) || body.email.trim().length === 0) {
    errors.push({ field: "email", message: "Email is required" });
  } else if (!validEmail(body.email.trim())) {
    errors.push({ field: "email", message: "Enter a valid email address" });
  }
  if (typeof body.password !== "string" || body.password.length === 0) {
    errors.push({ field: "password", message: "Password is required" });
  }
  return errors;
}

export function validateSignup(body: Record<string, unknown>): ValidationError[] {
  const errors = validateLogin(body);
  if (!validDatabaseText(body.name) || body.name.trim().length === 0) {
    errors.unshift({ field: "name", message: "Name is required" });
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
