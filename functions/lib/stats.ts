// Visit statistics kept in D1: who logged in (coarsely) and which photos are opened or saved.

export type PhotoEventKind = "open" | "save";

export interface PhotoRef {
  section: string;
  photo: string;
}

/** Coarse description of a visitor: no IP address, no raw User-Agent. */
export interface Visitor {
  city: string | null;
  country: string | null;
  device: string;
}

// Section slugs and photo ids, as in the manifest.
const NAME = /^[\w-]{1,64}$/;
const ORIGINAL_KEY = /^([\w-]{1,64})\/original\/([\w-]{1,64})\.[A-Za-z]+$/;

const DEVICES: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "Mac"],
  [/Linux/, "Linux"],
];

/** Device family read from the User-Agent header. */
export function deviceType(userAgent: string | null): string {
  return DEVICES.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1] ?? "Other";
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** Uses the location Cloudflare attaches to the request, when there is one. */
export function describeVisitor(request: Request): Visitor {
  const cf = (request.cf ?? {}) as { city?: unknown; country?: unknown };
  return { city: text(cf.city), country: text(cf.country), device: deviceType(request.headers.get("User-Agent")) };
}

/** The photo an R2 key is the original of; null for thumbnails, display sizes and the manifest. */
export function originalPhoto(key: string): PhotoRef | null {
  const match = ORIGINAL_KEY.exec(key);
  return match ? { section: match[1], photo: match[2] } : null;
}

function isName(value: unknown): value is string {
  return typeof value === "string" && NAME.test(value);
}

/** Reads the photo reported by the gallery; null when the body is not a valid reference. */
export async function parsePhotoRef(request: Request): Promise<PhotoRef | null> {
  const body = (await request.json().catch(() => null)) as { section?: unknown; photo?: unknown } | null;
  return body && isName(body.section) && isName(body.photo) ? { section: body.section, photo: body.photo } : null;
}

/** Handles the gallery's "this photo was looked at" beacon. */
export async function handleView(request: Request, record: (ref: PhotoRef) => void): Promise<Response> {
  const ref = await parsePhotoRef(request);
  if (!ref) return new Response("Bad request", { status: 400 });
  record(ref);
  return new Response(null, { status: 204 });
}

function isoTime(nowSeconds: number): string {
  return new Date(nowSeconds * 1000).toISOString();
}

/** Writes statistics to D1. Failures are logged and swallowed: statistics must never break the site. */
export class Stats {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  recordLogin(visitor: Visitor, now: number): Promise<void> {
    return this.insert("INSERT INTO logins (at, city, country, device) VALUES (?, ?, ?, ?)",
      [isoTime(now), visitor.city, visitor.country, visitor.device]);
  }

  recordPhotoEvent(kind: PhotoEventKind, ref: PhotoRef, now: number): Promise<void> {
    return this.insert("INSERT INTO photo_events (at, kind, section, photo) VALUES (?, ?, ?, ?)",
      [isoTime(now), kind, ref.section, ref.photo]);
  }

  private async insert(sql: string, values: (string | null)[]): Promise<void> {
    try {
      await this.db.prepare(sql).bind(...values).run();
    } catch (error) {
      console.error("Statistics not recorded:", error);
    }
  }
}
