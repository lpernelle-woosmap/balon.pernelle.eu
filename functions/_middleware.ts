import { nowSeconds } from "./lib/auth";
import type { Env } from "./lib/env";
import { guard } from "./lib/guard";

// Runs only for the routes listed in public/_routes.json.
export const onRequest: PagesFunction<Env> = async (context) => {
  const denied = await guard(context.request, context.env.SESSION_SECRET, nowSeconds());
  return denied ?? context.next();
};
