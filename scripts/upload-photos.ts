// Uploads the prepared files of the given sections, plus manifest.json, to the private R2 bucket.
// Photos listed in excluded.json are left out, even if they were prepared before being excluded.
// Usage: npm run photos:upload -- <slug> [<slug>...]
import { execFile } from "node:child_process";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  ACCOUNT_ID, BUCKET, BUILD_DIR, SOURCE_DIR, contentType, findSections, keys, readRepoJson, runPool, withoutExcluded,
  type Exclusions, type Manifest, type SectionConfig, type SectionManifest,
} from "./lib.ts";

const run = promisify(execFile);
// wrangler refuses larger objects (photos are ~10 MiB, far below).
const WRANGLER_MAX_BYTES = 300 * 1024 * 1024;

interface Upload {
  key: string;
  path: string;
}

function sectionUploads(section: SectionConfig, manifest: SectionManifest): Upload[] {
  const dir = join(BUILD_DIR, section.slug);
  return manifest.photos.flatMap((p) => [
    { key: keys.thumb(section.slug, p.id), path: join(dir, "thumb", `${p.id}.webp`) },
    { key: keys.medium(section.slug, p.id), path: join(dir, "medium", `${p.id}.webp`) },
    { key: keys.original(section.slug, p.file), path: join(SOURCE_DIR, section.folder, p.file) },
  ]);
}

async function upload({ key, path }: Upload): Promise<void> {
  if ((await stat(path)).size > WRANGLER_MAX_BYTES) {
    throw new Error(`${key} is over 300 MiB: wrangler cannot upload it.`);
  }
  await run("npx", ["wrangler", "r2", "object", "put", `${BUCKET}/${key}`, "--file", path,
    "--content-type", contentType(path), "--remote"], { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID } });
}

/** Rewrites the built manifest without the excluded photos and returns its path. */
async function refreshManifest(excluded: Exclusions): Promise<string> {
  const path = join(BUILD_DIR, "manifest.json");
  const manifest: Manifest = JSON.parse(await readFile(path, "utf8"));
  await writeFile(path, JSON.stringify({ sections: manifest.sections.map((s) => withoutExcluded(s, excluded)) }));
  return path;
}

async function main(): Promise<void> {
  const config = await readRepoJson<SectionConfig[]>("sections.json");
  const excluded = await readRepoJson<Exclusions>("excluded.json");
  const uploads: Upload[] = [];
  for (const section of findSections(config, process.argv.slice(2))) {
    const manifest: SectionManifest = JSON.parse(await readFile(join(BUILD_DIR, section.slug, "section.json"), "utf8"));
    uploads.push(...sectionUploads(section, withoutExcluded(manifest, excluded)));
  }
  let done = 0;
  await runPool(uploads, 6, async (item) => {
    await upload(item);
    process.stdout.write(`\r${++done}/${uploads.length} uploaded`);
  });
  // Manifest last, so guests never see photos that are not uploaded yet.
  await upload({ key: "manifest.json", path: await refreshManifest(excluded) });
  console.log("\nmanifest.json uploaded");
}

await main();
