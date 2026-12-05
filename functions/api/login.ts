import { nowSeconds } from "../lib/auth";
import type { Env } from "../lib/env";
import { handleLogin } from "../lib/login";

export const onRequestPost: PagesFunction<Env> = ({ request, env }) => handleLogin(request, env, nowSeconds());
