import { describe, expect, it } from "vitest";
import { createSessionToken } from "../functions/lib/auth";
import { guard } from "../functions/lib/guard";

const SECRET = "test-secret";
const NOW = 1_800_000_000;

async function authedRequest(path: string): Promise<Request> {
  const token = await createSessionToken(SECRET, NOW);
  return new Request(`https://site.test${path}`, { headers: { Cookie: `session=${token}` } });
}

describe("guard", () => {
  it("lets the login endpoint through", async () => {
    expect(await guard(new Request("https://site.test/api/login"), SECRET, NOW)).toBeNull();
  });
  it("lets an authenticated request through", async () => {
    expect(await guard(await authedRequest("/"), SECRET, NOW)).toBeNull();
  });
  it("answers 401 for photos without session", async () => {
    const response = await guard(new Request("https://site.test/photos/manifest.json"), SECRET, NOW);
    expect(response?.status).toBe(401);
  });
  it("answers 401 for api routes without session", async () => {
    const response = await guard(new Request("https://site.test/api/logout"), SECRET, NOW);
    expect(response?.status).toBe(401);
  });
  it("redirects pages to the login page", async () => {
    const response = await guard(new Request("https://site.test/"), SECRET, NOW);
    expect(response?.headers.get("Location")).toBe("https://site.test/login.html");
  });
});
