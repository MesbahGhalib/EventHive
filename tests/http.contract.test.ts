import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { it } from "node:test";
import request from "supertest";
import { app } from "../src/app";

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
