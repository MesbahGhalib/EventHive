import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateLogin, validateSignup } from "../src/modules/auth/auth.validation";

describe("authentication validation", () => {
  it("checks email format consistently at signup and login", () => {
    for (const validate of [validateSignup, validateLogin]) {
      const user = { name: "Test", password: "pass" };
      assert.deepEqual(validate({ ...user, email: " user+tag@mail.example.com " }), []);
      for (const email of ["plain", "a b@example.com", "a@@example.com", "a@.com", "a@ex..com"]) {
        assert.equal(validate({ ...user, email })[0].field, "email");
      }
    }
  });

  it("accepts supported roles and rejects an invalid role", () => {
    const body = {
      name: "Sarah Connor",
      email: "sarah@eventhive.com",
      password: "securePassword123",
    };
    assert.deepEqual(validateSignup({ ...body, role: "organizer" }), []);
    assert.ok(validateSignup({ ...body, role: "admin" }).some((error) => error.field === "role"));
  });

  it("requires a password without imposing an arbitrary length limit", () => {
    assert.deepEqual(validateSignup({
      name: "Test", email: "test@example.com", password: "pass",
    }), []);
    assert.equal(validateLogin({ email: "", password: "" }).length, 2);
  });
});
