import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hostAllowed, originAllowed, secureCookie } from "../src/env";

const production = { ENVIRONMENT: "production", SESSION_SECRET: "test-session-secret-value" } as unknown as Env;

describe("production hosts", () => {
  it("allows the custom domain and workers.dev, and keeps the cookie secure", () => {
    expect(hostAllowed("https://portal.balustrading.co.nz/app/login", production)).toBe(true);
    expect(hostAllowed("https://bcl-portal.vcwvk4sm9m.workers.dev/app/login", production)).toBe(true);
    expect(hostAllowed("https://balustrading.co.nz/app/login", production)).toBe(false);
    expect(hostAllowed("http://example.com/app/login", { ENVIRONMENT: "development" } as unknown as Env)).toBe(true);
    expect(secureCookie("https://portal.balustrading.co.nz/app", production)).toBe(true);
    expect(secureCookie("https://bcl-portal.vcwvk4sm9m.workers.dev/app", production)).toBe(true);
    expect(secureCookie("http://localhost:8787/app", { ENVIRONMENT: "development" } as unknown as Env)).toBe(false);
  });

  it("rejects another site's origin on either host", () => {
    const portal = "https://portal.balustrading.co.nz/app/login";
    expect(originAllowed(portal, "https://portal.balustrading.co.nz", production)).toBe(true);
    expect(originAllowed(portal, "https://balustrading.co.nz", production)).toBe(false);
    expect(originAllowed(portal, undefined, production)).toBe(true);
    const workers = "https://bcl-portal.vcwvk4sm9m.workers.dev/app/login";
    expect(originAllowed(workers, "https://bcl-portal.vcwvk4sm9m.workers.dev", production)).toBe(true);
    expect(originAllowed(workers, "https://portal.balustrading.co.nz", production)).toBe(false);
  });

  it("blocks a production request on an unknown host before it touches the database", async () => {
    const blocked = await app.request("https://example.com/app/login", {}, production);
    expect(blocked.status).toBe(421);
    const crossSite = await app.request(
      "https://portal.balustrading.co.nz/app/login",
      { method: "POST", headers: { origin: "https://balustrading.co.nz" } },
      production,
    );
    expect(crossSite.status).toBe(403);
  });
});
