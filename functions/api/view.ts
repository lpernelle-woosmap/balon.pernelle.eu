import { nowSeconds } from "../lib/auth";
import type { Env } from "../lib/env";
import { Stats, handleView } from "../lib/stats";

// Called by the gallery when a photo has been looked at in the viewer.
export const onRequestPost: PagesFunction<Env> = ({ request, env, waitUntil }) =>
  handleView(request, (ref) => waitUntil(new Stats(env.STATS).recordPhotoEvent("open", ref, nowSeconds())));
