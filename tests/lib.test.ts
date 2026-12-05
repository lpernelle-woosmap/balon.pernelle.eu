import { describe, expect, it } from "vitest";
import { buildManifest, contentType, findSections, isPhotoFile, keys, photoId, runPool } from "../scripts/lib";

const config = [
  { folder: "A", slug: "a", title: "Alpha" },
  { folder: "B", slug: "b", title: "Beta" },
];
const built = (slug: string) => ({ slug, title: "old", photos: [] });

describe("isPhotoFile", () => {
  it.each(["DSC1.jpg", "x.JPEG"])("keeps %j", (name) => expect(isPhotoFile(name)).toBe(true));
  it.each(["._DSC1.jpg", ".DS_Store", "x.png", "x.mov"])("skips %j", (name) => expect(isPhotoFile(name)).toBe(false));
});

it("photoId strips the extension", () => expect(photoId("DSC1.jpg")).toBe("DSC1"));

it("keys match the paths served to the gallery", () => {
  expect([keys.thumb("s", "p"), keys.medium("s", "p"), keys.original("s", "p.jpg")])
    .toEqual(["s/thumb/p.webp", "s/medium/p.webp", "s/original/p.jpg"]);
});

describe("buildManifest", () => {
  it("follows the configured order", () => {
    expect(buildManifest(config, [built("b"), built("a")]).sections.map((s) => s.slug)).toEqual(["a", "b"]);
  });
  it("skips sections not built yet", () => {
    expect(buildManifest(config, [built("b")]).sections).toHaveLength(1);
  });
  it("uses the configured title", () => {
    expect(buildManifest(config, [built("a")]).sections[0].title).toBe("Alpha");
  });
});

describe("findSections", () => {
  it("returns the requested sections", () => expect(findSections(config, ["b"])[0].folder).toBe("B"));
  it("rejects an unknown slug", () => expect(() => findSections(config, ["z"])).toThrow(/Unknown section/));
  it("requires at least one slug", () => expect(() => findSections(config, [])).toThrow(/at least one/));
});

it.each([
  ["a.webp", "image/webp"], ["a.json", "application/json"], ["a.jpg", "image/jpeg"],
])("contentType(%j) is %j", (path, type) => expect(contentType(path)).toBe(type));

describe("runPool", () => {
  it("runs every task without exceeding the limit", async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool([1, 2, 3, 4, 5], 2, async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((r) => setTimeout(r, 5));
      done.push(n);
      running--;
    });
    expect([done.length, peak]).toEqual([5, 2]);
  });
  it("handles an empty list", async () => {
    await expect(runPool([], 3, async () => undefined)).resolves.toBeUndefined();
  });
});
