import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { before, it } from "node:test";
import type { Express } from "express";
import request from "supertest";

let app: Express;

before(async () => {
  // These requests finish before any database query.
  process.env.DATABASE_URL = "postgresql://localhost/eventhive_test";
  process.env.JWT_SECRET = "http-test-secret";
  ({ app } = await import("../src/app.js"));
});

it("lists the public events path and documentation at the deployment URL", async () => {
  const response = await request(app).get("/").expect(200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.events, "/api/v1/events");
  assert.equal(response.body.data.documentation, "https://github.com/MesbahGhalib/EventHive#api-reference");
});

it("includes the request user type when compiling the app entry", () => {
  execFileSync(process.execPath, [
    path.join(path.dirname(require.resolve("typescript/package.json")), "bin", "tsc"),
    "--ignoreConfig", "--noEmit", "--strict", "--esModuleInterop",
    "--module", "Node16", "--moduleResolution", "Node16",
    "--target", "ES2022", "--skipLibCheck", "src/app.ts",
  ]);
});

it("returns the validation error shape for malformed JSON", async () => {
  const response = await request(app)
    .post("/api/v1/auth/signup")
    .set("Content-Type", "application/json")
    .send('{"name":');

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, {
    success: false,
    message: "Validation Error",
    errors: [{ field: "body", message: "Invalid JSON body" }],
  });
});
