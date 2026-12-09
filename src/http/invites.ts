import { timingSafeEqualString } from "./auth";

export const INVITE_DAYS = 7;

export function newInviteToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function hashInviteToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function inviteTokensMatch(storedHash: string, presentedHash: string): boolean {
  return timingSafeEqualString(storedHash, presentedHash);
}
