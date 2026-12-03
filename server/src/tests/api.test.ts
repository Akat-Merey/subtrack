import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.ts";

// These tests do not need the database: they check that protected routes reject requests without a login.
const app = createApp();

describe("API access rules", () => {
  it("answers the health check", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
  });

  it.each(["/api/dashboard", "/api/clients", "/api/payroll", "/api/checkin/sessions"])("rejects %s without a login", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects a forged token", async () => {
    const res = await request(app).get("/api/dashboard").set("Cookie", "subtrack_token=not-a-real-token");
    expect(res.status).toBe(401);
  });

  it("validates the login form", async () => {
    const res = await request(app).post("/api/auth/login").set("X-Requested-With", "subtrack").send({ email: "not-an-email", password: "" });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty("email");
  });
});
