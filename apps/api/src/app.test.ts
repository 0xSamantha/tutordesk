import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app";

describe("health endpoints", () => {
  it("returns liveness without touching auth", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.service).toBe("tutordesk-api");
  });

  it("returns JSON for unknown API routes", async () => {
    const response = await request(createApp()).get("/api/v1/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
