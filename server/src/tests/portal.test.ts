import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.ts";
import { newPortalToken } from "../services/portal.ts";

// The client app is opened without a staff login; the personal token in the link is the key.
const app = createApp();

describe("client app links", () => {
  it("makes long random tokens that fit in a URL", () => {
    const a = newPortalToken();
    const b = newPortalToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(a).not.toBe(b);
  });

  it.each(["short", "has spaces in it", "../../etc/passwd"])("rejects a malformed link %s without asking the database", async (token) => {
    const res = await request(app).get(`/api/portal/${encodeURIComponent(token)}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("INVALID_LINK");
  });

  it("does not let another website book a class for the client", async () => {
    const res = await request(app).post("/api/portal/abcdefgh12345678/bookings").set("Origin", "https://evil.example").send({ sessionId: 1 });
    expect(res.status).toBe(403);
  });

  it("does not open staff pages with a client link", async () => {
    const res = await request(app).get("/api/clients").set("Cookie", "subtrack_token=abcdefgh12345678");
    expect(res.status).toBe(401);
  });
});
