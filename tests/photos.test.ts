import { describe, expect, it, vi } from "vitest";
import { MANIFEST_KEY, contentRange, isSafeKey, servePhoto } from "../functions/lib/photos";

interface FakeObject {
  body?: string;
  size: number;
  range?: R2Range;
}

function bucket(object: FakeObject | null): R2Bucket {
  const value = object && {
    ...object,
    httpEtag: '"etag"',
    writeHttpMetadata: (headers: Headers) => headers.set("Content-Type", "image/webp"),
  };
  return { get: vi.fn().mockResolvedValue(value) } as unknown as R2Bucket;
}

const request = (headers: Record<string, string> = {}): Request =>
  new Request("https://site.test/photos/x", { headers });

describe("isSafeKey", () => {
  it.each(["manifest.json", "bien-entoures/thumb/DSC05487.webp", "a/a.zip"])("accepts %j", (key) => {
    expect(isSafeKey(key)).toBe(true);
  });
  it.each(["", "../secret", "a/../b", "a/.hidden", "a//b", "a b"])("rejects %j", (key) => {
    expect(isSafeKey(key)).toBe(false);
  });
});

describe("contentRange", () => {
  it("handles offset and length", () => expect(contentRange({ offset: 10, length: 5 }, 100)).toBe("bytes 10-14/100"));
  it("handles an open-ended range", () => expect(contentRange({ offset: 10 }, 100)).toBe("bytes 10-99/100"));
  it("handles a suffix range", () => expect(contentRange({ suffix: 20 }, 100)).toBe("bytes 80-99/100"));
  it("clamps a suffix larger than the file", () => expect(contentRange({ suffix: 200 }, 100)).toBe("bytes 0-99/100"));
});

describe("servePhoto", () => {
  it("rejects unsafe keys without reading the bucket", async () => {
    const photos = bucket(null);
    expect((await servePhoto(request(), photos, "../x")).status).toBe(404);
    expect(photos.get).not.toHaveBeenCalled();
  });
  it("answers 404 for a missing object", async () => {
    expect((await servePhoto(request(), bucket(null), "a/b.webp")).status).toBe(404);
  });
  it("serves a photo with long-lived private caching", async () => {
    const response = await servePhoto(request(), bucket({ body: "img", size: 3 }), "a/b.webp");
    expect([response.status, response.headers.get("Cache-Control")])
      .toEqual([200, "private, max-age=31536000, immutable"]);
  });
  it("never caches the manifest", async () => {
    const response = await servePhoto(request(), bucket({ body: "{}", size: 2 }), MANIFEST_KEY);
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
  });
  it("answers 304 when the ETag matches", async () => {
    const response = await servePhoto(request({ "If-None-Match": '"etag"' }), bucket({ size: 3 }), "a/b.webp");
    expect(response.status).toBe(304);
  });
  it("answers 206 with Content-Range for a range request", async () => {
    const photos = bucket({ body: "ab", size: 10, range: { offset: 0, length: 2 } });
    const response = await servePhoto(request({ Range: "bytes=0-1" }), photos, "a/b.zip");
    expect([response.status, response.headers.get("Content-Range")]).toEqual([206, "bytes 0-1/10"]);
  });
});
