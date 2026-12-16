import { PROD_HOSTS } from "@/lib/buildInfo";

/**
 * Returns the correct Supabase OTP redirect URL for the current environment.
 *
 * SINGLE SOURCE OF TRUTH — every `signInWithOtp` in the app builds its
 * `emailRedirectTo` through this function (AGENTS.md §1, One Code Path).
 * Supabase only honours a redirect matching Auth → URL Configuration →
 * Redirect URLs; anything else silently falls back to the Site URL, which is
 * how a link sent from one host can land on a completely different one.
 *
 * ORIGIN GUARD — only origins we know are on the allowlist may appear in an
 * email: production, *.vercel.app, *.freethebrains.com, localhost. Any other
 * host (a stale preview, a deprecated deployment) collapses to production,
 * which is always allowed there and runs the same invite-recovery code
 * (`useProInviteRedirect`). Fail loud: a collapsed link is logged.
 *
 * PATH NOTE — allowlist entries match the FULL URL, so a pathless entry
 * (https://*.vercel.app) does NOT cover https://host/pro/join; the pathed
 * form (https://*.vercel.app/**) must exist too. Live allowlist state is
 * documented in docs/PRO_B2B_PLAN.md.
 */
const PRODUCTION_ORIGIN = "https://app.freethebrains.com";

const TRUSTED_HOSTS = new Set(["localhost", "127.0.0.1"]);
const TRUSTED_SUFFIXES = [".vercel.app", ".freethebrains.com"];

function isTrustedAuthHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    TRUSTED_HOSTS.has(host) ||
    PROD_HOSTS.has(host) ||
    TRUSTED_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

export function getOtpRedirectUrl(path: string = "/join"): string {
  if (typeof window === "undefined") return `${PRODUCTION_ORIGIN}${path}`;

  const { origin, hostname } = window.location;
  if (!isTrustedAuthHost(hostname)) {
    console.warn(
      `[FB-DEBUG] getOtpRedirectUrl: host "${hostname}" is not on the Supabase redirect allowlist — sending "${path}" to production instead.`
    );
    return `${PRODUCTION_ORIGIN}${path}`;
  }
  return `${origin}${path}`;
}
