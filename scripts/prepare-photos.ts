// Builds thumbnails, display-size images and manifest.json for the given sections.
// Photos listed in excluded.json are left out.
// Usage: npm run photos:prepare -- <slug> [<slug>...]
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import {
  BUILD_DIR, SOURCE_DIR, buildManifest, findSections, isExcluded, isPhotoFile, photoId, readRepoJson, runPool,
  withoutExcluded, type Exclusions, type PhotoEntry, type SectionConfig, type SectionManifest,
} from "./lib.ts";

const THUMB_SIZE = 600;
const MEDIUM_SIZE = 2048;

async function resizePhoto(src: string, dir: string, file: string): Promise<PhotoEntry> {
  const id = photoId(file);
  const image = sharp(src).rotate(); // apply EXIF orientation
  await image.clone().resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside" }).webp({ quality: 75 })
    .toFile(join(dir, "thumb", `${id}.webp`));
  const medium = await image.clone().resize(MEDIUM_SIZE, MEDIUM_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 }).toFile(join(dir, "medium", `${id}.webp`));
  return { id, file, width: medium.width, height: medium.height };
}

async function prepareSection(section: SectionConfig, excluded: Exclusions): Promise<SectionManifest> {
  const src = join(SOURCE_DIR, section.folder);
  const dir = join(BUILD_DIR, section.slug);
  const files = (await readdir(src)).filter(isPhotoFile)
    .filter((file) => !isExcluded(excluded, section.slug, photoId(file))).sort();
  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, "thumb"), { recursive: true });
  await mkdir(join(dir, "medium"), { recursive: true });

  const photos: PhotoEntry[] = [];
  await runPool(files, 4, async (file) => {
    photos.push(await resizePhoto(join(src, file), dir, file));
    process.stdout.write(`\r${section.slug}: ${photos.length}/${files.length}`);
  });
  photos.sort((a, b) => a.file.localeCompare(b.file));

  const manifest = { slug: section.slug, title: section.title, photos };
  await writeFile(join(dir, "section.json"), JSON.stringify(manifest));
  console.log(` done`);
  return manifest;
}

/** Reads the built sections, dropping photos excluded since they were built. */
async function readBuiltSections(config: SectionConfig[], excluded: Exclusions): Promise<SectionManifest[]> {
  const built = await Promise.all(config.map(async (c) => {
    const raw = await readFile(join(BUILD_DIR, c.slug, "section.json"), "utf8").catch(() => null);
    return raw ? (JSON.parse(raw) as SectionManifest) : null;
  }));
  return built.filter((s): s is SectionManifest => s !== null).map((s) => withoutExcluded(s, excluded));
}

async function main(): Promise<void> {
  const config = await readRepoJson<SectionConfig[]>("sections.json");
  const excluded = await readRepoJson<Exclusions>("excluded.json");
  for (const section of findSections(config, process.argv.slice(2))) await prepareSection(section, excluded);
  const manifest = buildManifest(config, await readBuiltSections(config, excluded));
  await writeFile(join(BUILD_DIR, "manifest.json"), JSON.stringify(manifest));
  console.log(`manifest.json: ${manifest.sections.map((s) => s.slug).join(", ")}`);
}

await main();
