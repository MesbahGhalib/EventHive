import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateCreateBooking } from "../src/modules/booking/booking.validation";
import { validPositiveId } from "../src/middleware/validation.middleware";

describe("booking validation", () => {
  it("requires positive PostgreSQL integer IDs and ticket counts", () => {
    assert.deepEqual(validateCreateBooking({ event_id: 1, tickets_booked: 2 }), []);
    assert.equal(validateCreateBooking({ event_id: 0, tickets_booked: 0 }).length, 2);
    assert.equal(validateCreateBooking({ event_id: 2147483648, tickets_booked: 1 }).length, 1);
    assert.equal(validPositiveId("2147483648"), null);
  });
});
