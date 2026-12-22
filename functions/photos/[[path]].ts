import { nowSeconds } from "../lib/auth";
import type { Env } from "../lib/env";
import { servePhoto } from "../lib/photos";
import { Stats, originalPhoto } from "../lib/stats";

export const onRequestGet: PagesFunction<Env, "path"> = async ({ request, env, params, waitUntil }) => {
  const path = (Array.isArray(params.path) ? params.path.join("/") : params.path) ?? "";
  const response = await servePhoto(request, env.PHOTOS, path);
  // A full original is only fetched by the "save" button: count it as a saved photo.
  const saved = response.status === 200 ? originalPhoto(path) : null;
  if (saved) waitUntil(new Stats(env.STATS).recordPhotoEvent("save", saved, nowSeconds()));
  return response;
};
