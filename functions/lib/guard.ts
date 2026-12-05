import { isAuthenticated } from "./auth";

const PUBLIC_PATHS = new Set(["/api/login"]);
const LOGIN_PAGE = "/login.html";

/**
 * Decides whether a request may go through.
 * Returns null when allowed, otherwise the response to send instead:
 * 401 for data routes, a redirect to the login page for HTML pages.
 */
export async function guard(request: Request, secret: string, now: number): Promise<Response | null> {
  const url = new URL(request.url);
  if (PUBLIC_PATHS.has(url.pathname)) return null;
  if (await isAuthenticated(request, secret, now)) return null;
  if (url.pathname.startsWith("/photos/") || url.pathname.startsWith("/api/")) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.redirect(new URL(LOGIN_PAGE, url).toString(), 302);
}
