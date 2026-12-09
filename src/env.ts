/** Secrets are supplied by wrangler, not wrangler.jsonc. */
declare global {
  interface Env {
    SESSION_SECRET?: string;
    /** One-time token for the first admin. Write-only on Cloudflare. */
    SETUP_TOKEN?: string;
    XERO_CLIENT_ID?: string;
    XERO_CLIENT_SECRET?: string;
    XERO_REDIRECT_URI?: string;
  }
}

export function isProduction(env: Env): boolean {
  return String(env.ENVIRONMENT) === "production";
}

/** Dev-only fallback. Production must set SESSION_SECRET. */
export function sessionSecret(env: Env): string | null {
  const secret = env.SESSION_SECRET?.trim();
  if (secret) return secret;
  if (isProduction(env)) return null;
  return "dev-only-not-for-production";
}

export {};
