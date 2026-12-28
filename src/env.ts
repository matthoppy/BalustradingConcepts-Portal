/** Secrets are supplied by wrangler, not wrangler.jsonc. */
declare global {
  interface Env {
    SESSION_SECRET?: string;
    /** One-time token for the first admin. Write-only on Cloudflare. */
    SETUP_TOKEN?: string;
    XERO_CLIENT_ID?: string;
    XERO_CLIENT_SECRET?: string;
    XERO_REDIRECT_URI?: string;
    /** Shared with the website Pages function. Never printed or logged. */
    LEAD_INTAKE_TOKEN?: string;
    /** Shared with the website and SetOut, which send in the designs customers draw. Never printed or logged. */
    DESIGN_INTAKE_TOKEN?: string;
  }
}

/** Both hosts serve the same Worker. Cookies stay host-only, so the session is not sent to the public website. */
export const PRODUCTION_HOSTS = ["portal.balustrading.co.nz", "bcl-portal.vcwvk4sm9m.workers.dev"] as const;

export function isProduction(env: Env): boolean {
  return String(env.ENVIRONMENT) === "production";
}

export function requestHostname(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

export function isProductionHost(hostname: string): boolean {
  return (PRODUCTION_HOSTS as readonly string[]).includes(hostname.toLowerCase());
}

/** Production answers only on the custom domain and the workers.dev hostname. Local dev accepts any host. */
export function hostAllowed(url: string, env: Env): boolean {
  if (!isProduction(env)) return true;
  return isProductionHost(requestHostname(url));
}

/**
 * A browser Origin must match the host it is calling. Missing Origin is allowed
 * for non-browser clients. The public website is not an allowed origin.
 */
export function originAllowed(requestUrl: string, originHeader: string | undefined, env: Env): boolean {
  if (!originHeader) return true;
  let origin: URL;
  try {
    origin = new URL(originHeader);
  } catch {
    return false;
  }
  const request = new URL(requestUrl);
  if (origin.origin !== request.origin) return false;
  return hostAllowed(requestUrl, env);
}

/** Secure on production, including both public hosts. Local http stays usable. */
export function secureCookie(url: string, env: Env): boolean {
  if (isProduction(env)) return true;
  return new URL(url).protocol === "https:";
}

/** Dev-only fallback. Production must set SESSION_SECRET. */
export function sessionSecret(env: Env): string | null {
  const secret = env.SESSION_SECRET?.trim();
  if (secret) return secret;
  if (isProduction(env)) return null;
  return "dev-only-not-for-production";
}

export {};
