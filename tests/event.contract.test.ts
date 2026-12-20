import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateCreateEvent, validateUpdateEvent } from "../src/modules/event/event.validation";
import { readEventPrice } from "../src/modules/event/event.price";

const event = {
  title: "Test", description: "Test", category: "test",
  date: "2027-01-10T10:00:00.000Z", location: "Test",
  total_seats: 10, price: 10,
};

describe("event validation", () => {
  it("checks decimal places in the original JSON including exponent notation", () => {
    const validate = (price: string) =>
      validateUpdateEvent(JSON.parse(`{"price":${price}}`, readEventPrice));
    for (const price of ["0", "-0", "0.0000", "12.3400", "100e-4", "1.23e2", "100000000000000.01"]) {
      assert.deepEqual(validate(price), [], price);
    }
    for (const price of ['"1.00"', "true", "null", "{}", "-1", "1e-400", "12.3401", "0.010000000000000001"]) {
      assert.equal(validate(price)[0].field, "price", price);
    }
  });

  it("accepts valid prices with two decimal places, including large amounts", () => {
    assert.deepEqual(validateCreateEvent({ ...event, price: 9000000000.03 }), []);
    assert.deepEqual(validateCreateEvent({ ...event, price: 100000000000000 }), []);
    assert.deepEqual(validateCreateEvent({ ...event, price: 1e21 }), []);
    assert.ok(validateCreateEvent({ ...event, price: 10.123 }).some((error) => error.field === "price"));
    assert.ok(validateCreateEvent({ ...event, price: 1e-7 }).some((error) => error.field === "price"));
  });

  it("rejects impossible dates, oversized seat counts, and empty updates", () => {
    assert.ok(validateCreateEvent({ ...event, date: "2027-02-30T10:00:00Z" }).some((error) => error.field === "date"));
    assert.ok(validateCreateEvent({ ...event, date: "0000-01-01T00:00:00Z" }).some((error) => error.field === "date"));
    assert.ok(validateUpdateEvent({ date: "0000-01-01T00:00:00Z" }).some((error) => error.field === "date"));
    assert.ok(validateCreateEvent({ ...event, total_seats: 2147483648 }).some((error) => error.field === "total_seats"));
    assert.equal(validateUpdateEvent({}).length, 1);
  });
});
