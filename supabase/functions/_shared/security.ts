/**
 * Shared security helpers for ALOS Supabase Edge Functions (Deno runtime).
 * - Constant-time secret comparison prevents timing side-channels.
 * - Origin allowlist avoids wildcard CORS responses on authenticated endpoints.
 */

export function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const requestOrigin = req.headers.get("Origin") ?? "";
  const allowedList = (
    Deno.env.get("ALLOWED_ORIGINS") ??
    Deno.env.get("NEXT_PUBLIC_APP_URL") ??
    ""
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const allowOrigin =
    requestOrigin && allowedList.includes(requestOrigin)
      ? requestOrigin
      : allowedList[0] ?? "";

  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (allowOrigin) {
    headers["Access-Control-Allow-Origin"] = allowOrigin;
  }
  return headers;
}

export function isAuthorizedServiceCall(
  req: Request,
  serviceRoleKey: string,
  cronSecret?: string
): { isServiceCall: boolean; bearerToken: string } {
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  const cronHeader = (req.headers.get("x-cron-secret") ?? "").trim();

  const serviceMatch =
    Boolean(serviceRoleKey) && timingSafeEqual(bearerToken, serviceRoleKey);
  const cronMatch =
    Boolean(cronSecret) && timingSafeEqual(cronHeader, cronSecret!);

  return {
    isServiceCall: serviceMatch || cronMatch,
    bearerToken,
  };
}

export function jsonResponse(
  req: Request,
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}
