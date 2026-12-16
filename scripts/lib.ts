import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const PHOTO_ROOT = process.env.PHOTO_ROOT ?? "/Volumes/Extreme SSD/perso/photo_wedding";
export const SOURCE_DIR = join(PHOTO_ROOT, "photos");
export const BUILD_DIR = join(PHOTO_ROOT, "build");
export const BUCKET = "balon-wedding-photos";
export const ACCOUNT_ID = "baa6d2f9903c5ed1e8d5a7d7c2d982c4";

export interface SectionConfig {
  folder: string;
  slug: string;
  title: string;
}

export interface PhotoEntry {
  /** File name without extension, used for thumb/medium keys. */
  id: string;
  /** Original file name. */
  file: string;
  width: number;
  height: number;
}

export interface SectionManifest {
  slug: string;
  title: string;
  photos: PhotoEntry[];
}

export interface Manifest {
  sections: SectionManifest[];
}

/** Photo ids removed from the gallery, by section slug (excluded.json). */
export type Exclusions = Record<string, string[]>;

/** Reads a JSON file at the repository root. */
export async function readRepoJson<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(new URL(`../${name}`, import.meta.url), "utf8")) as T;
}

export function isExcluded(excluded: Exclusions, slug: string, id: string): boolean {
  return excluded[slug]?.includes(id) ?? false;
}

/** Drops the excluded photos of a built section. */
export function withoutExcluded(section: SectionManifest, excluded: Exclusions): SectionManifest {
  return { ...section, photos: section.photos.filter((p) => !isExcluded(excluded, section.slug, p.id)) };
}

/** Keeps JPEG files, skipping hidden and macOS "._" resource-fork files. */
export function isPhotoFile(name: string): boolean {
  return !name.startsWith(".") && /\.jpe?g$/i.test(name);
}

export function photoId(file: string): string {
  return file.replace(/\.[^.]+$/, "");
}

export const keys = {
  thumb: (slug: string, id: string): string => `${slug}/thumb/${id}.webp`,
  medium: (slug: string, id: string): string => `${slug}/medium/${id}.webp`,
  original: (slug: string, file: string): string => `${slug}/original/${file}`,
};

/** Orders the built sections as in sections.json, ignoring those not built yet. */
export function buildManifest(config: SectionConfig[], built: SectionManifest[]): Manifest {
  const bySlug = new Map(built.map((s) => [s.slug, s]));
  return {
    sections: config.flatMap((c) => {
      const section = bySlug.get(c.slug);
      return section ? [{ ...section, title: c.title }] : [];
    }),
  };
}

export function findSections(config: SectionConfig[], slugs: string[]): SectionConfig[] {
  if (slugs.length === 0) throw new Error("Give at least one section slug.");
  return slugs.map((slug) => {
    const section = config.find((c) => c.slug === slug);
    if (!section) throw new Error(`Unknown section "${slug}". Known: ${config.map((c) => c.slug).join(", ")}`);
    return section;
  });
}

export function contentType(path: string): string {
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".json")) return "application/json";
  return "image/jpeg";
}

/** Runs tasks with at most `limit` in flight. */
export async function runPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const worker = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
