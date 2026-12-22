import { nowSeconds } from "../lib/auth";
import type { Env } from "../lib/env";
import { handleLogin } from "../lib/login";
import { Stats, describeVisitor } from "../lib/stats";

export const onRequestPost: PagesFunction<Env> = ({ request, env, waitUntil }) => {
  const now = nowSeconds();
  return handleLogin(request, env, now, () => {
    waitUntil(new Stats(env.STATS).recordLogin(describeVisitor(request), now));
  });
};
