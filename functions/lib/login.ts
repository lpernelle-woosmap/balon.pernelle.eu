import { clearedSessionCookie, createSessionToken, passwordMatches, sessionCookie } from "./auth";
import type { Env } from "./env";

function redirect(request: Request, path: string, cookie?: string): Response {
  const headers = new Headers({ Location: new URL(path, request.url).toString() });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/** Handles the login form: sets the session cookie or sends back to the form with an error. */
export async function handleLogin(request: Request, env: Env, now: number): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const password = form?.get("password");
  if (typeof password !== "string" || !(await passwordMatches(password.trim(), env.SITE_PASSWORD))) {
    return redirect(request, "/login.html?error=1");
  }
  return redirect(request, "/", sessionCookie(await createSessionToken(env.SESSION_SECRET, now)));
}

export function handleLogout(request: Request): Response {
  return redirect(request, "/login.html", clearedSessionCookie());
}
