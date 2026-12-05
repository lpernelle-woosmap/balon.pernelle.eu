// Builds thumbnails, display-size images and manifest.json for the given sections.
// Usage: npm run photos:prepare -- <slug> [<slug>...]
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import {
  BUILD_DIR, SOURCE_DIR, buildManifest, findSections, isPhotoFile, photoId, runPool,
  type PhotoEntry, type SectionConfig, type SectionManifest,
} from "./lib.ts";

const THUMB_SIZE = 600;
const MEDIUM_SIZE = 2048;

async function loadConfig(): Promise<SectionConfig[]> {
  return JSON.parse(await readFile(new URL("../sections.json", import.meta.url), "utf8"));
}

async function resizePhoto(src: string, dir: string, file: string): Promise<PhotoEntry> {
  const id = photoId(file);
  const image = sharp(src).rotate(); // apply EXIF orientation
  await image.clone().resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside" }).webp({ quality: 75 })
    .toFile(join(dir, "thumb", `${id}.webp`));
  const medium = await image.clone().resize(MEDIUM_SIZE, MEDIUM_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 }).toFile(join(dir, "medium", `${id}.webp`));
  return { id, file, width: medium.width, height: medium.height };
}

async function prepareSection(section: SectionConfig): Promise<SectionManifest> {
  const src = join(SOURCE_DIR, section.folder);
  const dir = join(BUILD_DIR, section.slug);
  const files = (await readdir(src)).filter(isPhotoFile).sort();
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

async function readBuiltSections(config: SectionConfig[]): Promise<SectionManifest[]> {
  const built = await Promise.all(config.map(async (c) => {
    const raw = await readFile(join(BUILD_DIR, c.slug, "section.json"), "utf8").catch(() => null);
    return raw ? (JSON.parse(raw) as SectionManifest) : null;
  }));
  return built.filter((s): s is SectionManifest => s !== null);
}

async function main(): Promise<void> {
  const config = await loadConfig();
  for (const section of findSections(config, process.argv.slice(2))) await prepareSection(section);
  const manifest = buildManifest(config, await readBuiltSections(config));
  await writeFile(join(BUILD_DIR, "manifest.json"), JSON.stringify(manifest));
  console.log(`manifest.json: ${manifest.sections.map((s) => s.slug).join(", ")}`);
}

await main();
