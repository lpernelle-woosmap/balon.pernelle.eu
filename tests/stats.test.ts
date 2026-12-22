import { afterEach, describe, expect, it, vi } from "vitest";
import { Stats, describeVisitor, deviceType, handleView, originalPhoto, parsePhotoRef } from "../functions/lib/stats";

const NOW = 1_800_000_000;
const NOW_ISO = "2027-01-15T08:00:00.000Z";

/** Fake D1 database recording the statements it is asked to run. */
function fakeDb(run: () => Promise<unknown> = async () => undefined) {
  const bind = vi.fn(() => ({ run }));
  const prepare = vi.fn((_sql: string) => ({ bind }));
  return { db: { prepare } as unknown as D1Database, prepare, bind };
}

const viewRequest = (body: unknown): Request =>
  new Request("https://site.test/api/view", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

afterEach(() => vi.restoreAllMocks());

describe("deviceType", () => {
  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", "iPhone"],
    ["Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X)", "iPad"],
    ["Mozilla/5.0 (Linux; Android 16; Pixel 10)", "Android"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "Mac"],
    ["Mozilla/5.0 (X11; Linux x86_64)", "Linux"],
    ["curl/8.0", "Other"],
    [null, "Other"],
  ])("reads %j as %j", (userAgent, device) => expect(deviceType(userAgent)).toBe(device));
});

describe("describeVisitor", () => {
  it("uses the location attached by Cloudflare", () => {
    const request = new Request("https://site.test/", { headers: { "User-Agent": "x (iPhone; y)" } });
    Object.defineProperty(request, "cf", { value: { city: "Montpellier", country: "FR" } });
    expect(describeVisitor(request)).toEqual({ city: "Montpellier", country: "FR", device: "iPhone" });
  });
  it("leaves the location empty when there is none", () => {
    expect(describeVisitor(new Request("https://site.test/"))).toEqual({ city: null, country: null, device: "Other" });
  });
  it("ignores a location that is not text", () => {
    const request = new Request("https://site.test/");
    Object.defineProperty(request, "cf", { value: { city: 42, country: "" } });
    expect(describeVisitor(request)).toMatchObject({ city: null, country: null });
  });
});

describe("originalPhoto", () => {
  it("names the photo of an original", () => {
    expect(originalPhoto("ceremonie/original/DSC04754-2.jpg")).toEqual({ section: "ceremonie", photo: "DSC04754-2" });
  });
  it.each(["ceremonie/thumb/DSC04754.webp", "ceremonie/medium/DSC04754.webp", "manifest.json", ""])(
    "ignores %j", (key) => expect(originalPhoto(key)).toBeNull(),
  );
});

describe("parsePhotoRef", () => {
  it("reads a valid reference", async () => {
    expect(await parsePhotoRef(viewRequest({ section: "ceremonie", photo: "DSC04754" })))
      .toEqual({ section: "ceremonie", photo: "DSC04754" });
  });
  it.each([
    ["a body that is not JSON", "not json"],
    ["a JSON null", "null"],
    ["a missing photo", { section: "ceremonie" }],
    ["a photo that is not text", { section: "ceremonie", photo: 12 }],
    ["an unsafe section", { section: "../x", photo: "DSC04754" }],
    ["a name that is too long", { section: "ceremonie", photo: "a".repeat(65) }],
  ])("rejects %s", async (_label, body) => expect(await parsePhotoRef(viewRequest(body))).toBeNull());
});

describe("handleView", () => {
  it("records a valid view", async () => {
    const record = vi.fn();
    await handleView(viewRequest({ section: "ceremonie", photo: "DSC04754" }), record);
    expect(record).toHaveBeenCalledWith({ section: "ceremonie", photo: "DSC04754" });
  });
  it("answers 204 to a valid view", async () => {
    expect((await handleView(viewRequest({ section: "a", photo: "b" }), vi.fn())).status).toBe(204);
  });
  it("answers 400 to an invalid view", async () => {
    expect((await handleView(viewRequest({}), vi.fn())).status).toBe(400);
  });
  it("records nothing for an invalid view", async () => {
    const record = vi.fn();
    await handleView(viewRequest({}), record);
    expect(record).not.toHaveBeenCalled();
  });
});

describe("Stats", () => {
  it("stores a login with its time, location and device", async () => {
    const { db, prepare, bind } = fakeDb();
    await new Stats(db).recordLogin({ city: "Montpellier", country: "FR", device: "iPhone" }, NOW);
    expect([prepare.mock.calls[0][0], bind.mock.calls[0]])
      .toEqual([expect.stringContaining("INSERT INTO logins"), [NOW_ISO, "Montpellier", "FR", "iPhone"]]);
  });
  it("stores a photo event with its kind", async () => {
    const { db, prepare, bind } = fakeDb();
    await new Stats(db).recordPhotoEvent("save", { section: "ceremonie", photo: "DSC04754" }, NOW);
    expect([prepare.mock.calls[0][0], bind.mock.calls[0]])
      .toEqual([expect.stringContaining("INSERT INTO photo_events"), [NOW_ISO, "save", "ceremonie", "DSC04754"]]);
  });
  it("swallows a database failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db } = fakeDb(async () => { throw new Error("D1 down"); });
    await expect(new Stats(db).recordLogin({ city: null, country: null, device: "Other" }, NOW)).resolves.toBeUndefined();
  });
  it("logs a database failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db } = fakeDb(async () => { throw new Error("D1 down"); });
    await new Stats(db).recordPhotoEvent("open", { section: "a", photo: "b" }, NOW);
    expect(log).toHaveBeenCalledOnce();
  });
  it("survives a missing database binding", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stats = new Stats(undefined as unknown as D1Database);
    await expect(stats.recordPhotoEvent("open", { section: "a", photo: "b" }, NOW)).resolves.toBeUndefined();
  });
});
