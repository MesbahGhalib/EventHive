import { validDatabaseText, ValidationError } from "../../middleware/validation.middleware";

function validDate(value: unknown): boolean {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year === 0) return false;
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  return calendar.getUTCFullYear() === year &&
    calendar.getUTCMonth() === month - 1 &&
    calendar.getUTCDate() === day;
}

function validPrice(value: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return false;
  }
  const [coefficient, exponent = "0"] = value.toString().split("e");
  const fractionalDigits = (coefficient.split(".")[1]?.length ?? 0) - Number(exponent);
  return fractionalDigits <= 2;
}

export function validateCreateEvent(body: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!validDatabaseText(body.title) || body.title.trim().length === 0) {
    errors.push({ field: "title", message: "Title is required" });
  }
  if (!validDatabaseText(body.description) || body.description.trim().length === 0) {
    errors.push({ field: "description", message: "Description is required" });
  }
  if (!validDatabaseText(body.category) || body.category.trim().length === 0) {
    errors.push({ field: "category", message: "Category is required" });
  }
  if (!validDate(body.date)) {
    errors.push({ field: "date", message: "Valid date is required" });
  }
  if (!validDatabaseText(body.location) || body.location.trim().length === 0) {
    errors.push({ field: "location", message: "Location is required" });
  }
  if (!Number.isInteger(body.total_seats) || Number(body.total_seats) <= 0 || Number(body.total_seats) > 2147483647) {
    errors.push({ field: "total_seats", message: "Must be greater than 0" });
  }
  if (!validPrice(body.price)) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) {
      errors.push({ field: "price", message: "Price must be 0 or greater" });
    } else {
      errors.push({ field: "price", message: "Price must have at most 2 decimal places" });
    }
  }
  return errors;
}

export function validateUpdateEvent(body: Record<string, unknown>): ValidationError[] {
  const allowed = ["title", "description", "category", "date", "location", "total_seats", "price"];
  const keys = Object.keys(body).filter((key) => allowed.includes(key));
  if (keys.length === 0) {
    return [{ field: "body", message: "At least one updatable field is required" }];
  }

  const errors: ValidationError[] = [];
  for (const key of ["title", "description", "category", "location"]) {
    if (key in body && (!validDatabaseText(body[key]) || body[key].trim().length === 0)) {
      errors.push({ field: key, message: `${key} must not be empty` });
    }
  }
  if ("date" in body && !validDate(body.date)) {
    errors.push({ field: "date", message: "Valid date is required" });
  }
  if (
    "total_seats" in body &&
    (!Number.isInteger(body.total_seats) || Number(body.total_seats) <= 0 || Number(body.total_seats) > 2147483647)
  ) {
    errors.push({ field: "total_seats", message: "Must be greater than 0" });
  }
  if (
    "price" in body &&
    !validPrice(body.price)
  ) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) {
      errors.push({ field: "price", message: "Price must be 0 or greater" });
    } else {
      errors.push({ field: "price", message: "Price must have at most 2 decimal places" });
    }
  }
  return errors;
}
