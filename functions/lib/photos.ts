export const MANIFEST_KEY = "manifest.json";

// Segments must start with a word char or dash: no "..", no hidden files.
const SAFE_KEY = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/;

export function isSafeKey(key: string): boolean {
  return SAFE_KEY.test(key);
}

/** Builds the Content-Range header of a partial response. */
export function contentRange(range: R2Range, size: number): string {
  if ("suffix" in range) {
    const start = Math.max(size - range.suffix, 0);
    return `bytes ${start}-${size - 1}/${size}`;
  }
  const start = range.offset ?? 0;
  const end = range.length === undefined ? size - 1 : start + range.length - 1;
  return `bytes ${start}-${end}/${size}`;
}

function cacheControl(key: string): string {
  // Photos never change once published; the manifest does.
  return key === MANIFEST_KEY ? "private, no-cache" : "private, max-age=31536000, immutable";
}

/** Streams an R2 object, honouring Range and conditional (ETag) requests. */
export async function servePhoto(request: Request, bucket: R2Bucket, key: string): Promise<Response> {
  if (!isSafeKey(key)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(key, { range: request.headers, onlyIf: request.headers });
  if (object === null) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", cacheControl(key));
  headers.set("Accept-Ranges", "bytes");

  if (!("body" in object)) return new Response(null, { status: 304, headers });
  if (object.range && request.headers.has("Range")) {
    headers.set("Content-Range", contentRange(object.range, object.size));
    return new Response(object.body, { status: 206, headers });
  }
  return new Response(object.body, { status: 200, headers });
}
