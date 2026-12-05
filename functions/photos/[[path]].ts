import type { Env } from "../lib/env";
import { servePhoto } from "../lib/photos";

export const onRequestGet: PagesFunction<Env, "path"> = ({ request, env, params }) => {
  const path = Array.isArray(params.path) ? params.path.join("/") : params.path;
  return servePhoto(request, env.PHOTOS, path ?? "");
};
