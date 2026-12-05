import { describe, expect, it } from "vitest";
import {
  SESSION_TTL_SECONDS, clearedSessionCookie, constantTimeEqual, createSessionToken, isAuthenticated,
  isValidSessionToken, nowSeconds, passwordMatches, readCookie, sessionCookie,
} from "../functions/lib/auth";

const SECRET = "test-secret";
const PASSWORD = "Test&Password";
const NOW = 1_800_000_000;

describe("constantTimeEqual", () => {
  it("accepts equal strings", () => expect(constantTimeEqual("abc", "abc")).toBe(true));
  it("rejects different strings", () => expect(constantTimeEqual("abc", "abd")).toBe(false));
  it("rejects different lengths", () => expect(constantTimeEqual("abc", "ab")).toBe(false));
});

describe("passwordMatches", () => {
  it("accepts the right password", async () => expect(await passwordMatches(PASSWORD, PASSWORD)).toBe(true));
  it("is case sensitive", async () => expect(await passwordMatches(PASSWORD.toLowerCase(), PASSWORD)).toBe(false));
  it("rejects everything when no password is configured", async () => expect(await passwordMatches("", "")).toBe(false));
});

describe("session tokens", () => {
  it("validates its own token", async () => {
    const token = await createSessionToken(SECRET, NOW);
    expect(await isValidSessionToken(token, SECRET, NOW)).toBe(true);
  });
  it("rejects an expired token", async () => {
    const token = await createSessionToken(SECRET, NOW);
    expect(await isValidSessionToken(token, SECRET, NOW + SESSION_TTL_SECONDS)).toBe(false);
  });
  it("rejects a token signed with another secret", async () => {
    const token = await createSessionToken("other", NOW);
    expect(await isValidSessionToken(token, SECRET, NOW)).toBe(false);
  });
  it("rejects a token with a forged expiry", async () => {
    const [, signature] = (await createSessionToken(SECRET, NOW)).split(".");
    expect(await isValidSessionToken(`${NOW + 10 * SESSION_TTL_SECONDS}.${signature}`, SECRET, NOW)).toBe(false);
  });
  it.each(["", "abc", "1.2.3", "notanumber.abc", "1.5"])("rejects malformed token %j", async (token) => {
    expect(await isValidSessionToken(token, SECRET, NOW)).toBe(false);
  });
  it("rejects everything when no secret is configured", async () => {
    const token = await createSessionToken(SECRET, NOW);
    expect(await isValidSessionToken(token, "", NOW)).toBe(false);
  });
});

describe("cookies", () => {
  it("reads a cookie among others", () => expect(readCookie("a=1; session=x.y; b=2", "session")).toBe("x.y"));
  it("returns null when absent", () => expect(readCookie("a=1", "session")).toBeNull());
  it("returns null without header", () => expect(readCookie(null, "session")).toBeNull());
  it("builds a secure session cookie", () => expect(sessionCookie("t")).toContain("HttpOnly; Secure"));
  it("builds an expiring cookie on logout", () => expect(clearedSessionCookie()).toContain("Max-Age=0"));
});

describe("isAuthenticated", () => {
  it("accepts a request with a valid cookie", async () => {
    const token = await createSessionToken(SECRET, NOW);
    const request = new Request("https://x/", { headers: { Cookie: `session=${token}` } });
    expect(await isAuthenticated(request, SECRET, NOW)).toBe(true);
  });
  it("rejects a request without cookie", async () => {
    expect(await isAuthenticated(new Request("https://x/"), SECRET, NOW)).toBe(false);
  });
});

it("nowSeconds returns epoch seconds", () => expect(nowSeconds()).toBe(Math.floor(Date.now() / 1000)));
