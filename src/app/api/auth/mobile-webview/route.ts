import { NextResponse } from "next/server";
import { findTenantByEmailOrSlug } from "@/lib/supabaseRest";
import { verifySessionToken } from "@/lib/security";
import { RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface TenantPersisted {
  restaurant?: RestaurantConfig;
  [key: string]: unknown;
}

function sanitizeRedirectPath(raw: string | null): string {
  const value = (raw || "").trim();
  if (!value) return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/dashboard";
  }
  if (/[\r\n]/.test(value)) return "/dashboard";
  return value;
}

function decodeSlugFromToken(token: string): string | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const slug = decoded.split("|")[0]?.trim().toLowerCase() || "";
    if (!slug || slug === ADMIN_ROW_SLUG || !SLUG_RE.test(slug)) {
      return null;
    }
    return slug;
  } catch {
    return null;
  }
}

function buildExpiredRedirect(reqUrl: string): NextResponse {
  const expiredUrl = new URL("/login?mobile_expired=1", reqUrl);
  const res = NextResponse.redirect(expiredUrl, 302);
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return res;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const token = (url.searchParams.get("token") || "").trim();
    const safeRedirect = sanitizeRedirectPath(url.searchParams.get("redirect"));

    if (!token) {
      return buildExpiredRedirect(req.url);
    }

    const candidateSlug = decodeSlugFromToken(token);
    if (!candidateSlug) {
      return buildExpiredRedirect(req.url);
    }

    const match = await findTenantByEmailOrSlug<TenantPersisted>(candidateSlug);
    if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
      return buildExpiredRedirect(req.url);
    }

    const serverVer = Number(match.state.restaurant.sessionVersion) || 1;
    const valid = verifySessionToken(`sofra_session=${token}`, match.slug, serverVer);
    if (!valid) {
      return buildExpiredRedirect(req.url);
    }

    const target = new URL(safeRedirect, req.url);
    if (target.origin !== url.origin) {
      target.pathname = "/dashboard";
      target.search = "";
    }
    target.searchParams.set("slug", match.slug);
    target.searchParams.set("mobile_app", "1");

    const res = NextResponse.redirect(target, 302);
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    res.cookies.set("sofra_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });
    return res;
  } catch {
    return buildExpiredRedirect(req.url);
  }
}
