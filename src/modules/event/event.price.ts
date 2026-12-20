import type { ValidationError } from "../../middleware/validation.middleware";

// Read the original JSON digits before a JavaScript number can round away cents.
export class EventPrice {
  private readonly digits: string;
  readonly decimalPlaces: number;

  constructor(source: string) {
    const [coefficient, exponent = "0"] = source.toLowerCase().split("e");
    const [whole, fraction = ""] = coefficient.replace(/^-/, "").split(".");
    const digits = whole + fraction;
    let end = digits.length;
    while (end > 0 && digits[end - 1] === "0") end--;

    this.digits = digits.slice(0, end) || "0";
    this.decimalPlaces = end === 0 ? 0 : end - whole.length - Number(exponent);
  }

  toPostgres(): string {
    return `${this.digits}e${-this.decimalPlaces}`;
  }
}

export function readEventPrice(key: string, value: unknown, context?: { source?: string }) {
  if (key !== "price" || typeof value !== "number") return value;
  if (!Number.isFinite(value) || value < 0) return null;
  return new EventPrice(context?.source ?? String(value));
}

export function priceError(value: unknown): ValidationError | null {
  const price = readEventPrice("price", value);
  if (!(price instanceof EventPrice)) {
    return { field: "price", message: "Price must be 0 or greater" };
  }

  if (price.decimalPlaces > 2) {
    return { field: "price", message: "Price must have at most 2 decimal places" };
  }
  return null;
}
