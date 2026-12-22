import { describe, expect, it, vi } from "vitest";
import { isValidSessionToken } from "../functions/lib/auth";
import type { Env } from "../functions/lib/env";
import { handleLogin, handleLogout } from "../functions/lib/login";

const NOW = 1_800_000_000;
const env = { SITE_PASSWORD: "Test&Password", SESSION_SECRET: "secret" } as Env;

function loginRequest(password?: string): Request {
  const body = new FormData();
  if (password !== undefined) body.set("password", password);
  return new Request("https://site.test/api/login", { method: "POST", body });
}

describe("handleLogin", () => {
  it("sets a valid session cookie and redirects home on success", async () => {
    const response = await handleLogin(loginRequest(` ${env.SITE_PASSWORD} `), env, NOW);
    expect(response.headers.get("Location")).toBe("https://site.test/");
    const token = /session=([^;]+)/.exec(response.headers.get("Set-Cookie") ?? "")?.[1] ?? "";
    expect(await isValidSessionToken(token, env.SESSION_SECRET, NOW)).toBe(true);
  });
  it("redirects back with an error on a wrong password", async () => {
    const response = await handleLogin(loginRequest("nope"), env, NOW);
    expect(response.headers.get("Location")).toBe("https://site.test/login.html?error=1");
  });
  it("does not set a cookie on failure", async () => {
    const response = await handleLogin(loginRequest(), env, NOW);
    expect(response.headers.get("Set-Cookie")).toBeNull();
  });
  it("reports a successful login", async () => {
    const onSuccess = vi.fn();
    await handleLogin(loginRequest(env.SITE_PASSWORD), env, NOW, onSuccess);
    expect(onSuccess).toHaveBeenCalledOnce();
  });
  it("does not report a failed login", async () => {
    const onSuccess = vi.fn();
    await handleLogin(loginRequest("nope"), env, NOW, onSuccess);
    expect(onSuccess).not.toHaveBeenCalled();
  });
  it("handles a body that is not a form", async () => {
    const request = new Request("https://site.test/api/login", { method: "POST", body: "{}" });
    expect((await handleLogin(request, env, NOW)).status).toBe(303);
  });
});

it("handleLogout clears the cookie", () => {
  const response = handleLogout(new Request("https://site.test/api/logout"));
  expect(response.headers.get("Set-Cookie")).toContain("Max-Age=0");
});
