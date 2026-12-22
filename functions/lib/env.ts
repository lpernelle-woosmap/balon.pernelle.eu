/** Bindings and secrets available to the Pages Functions. */
export interface Env {
  PHOTOS: R2Bucket;
  /** Visit statistics (logins, photos opened and saved). */
  STATS: D1Database;
  /** Shared password given to the guests. */
  SITE_PASSWORD: string;
  /** Random key used to sign session cookies. */
  SESSION_SECRET: string;
}
