import { NextRequest, NextResponse } from "next/server";
import { fetchTenantState, insertSecurityEvent, isSupabaseConfigured } from "@/lib/supabaseRest";

const ALLOWED_EVENTS = new Set([
  "printer_fail",
  "void_spike",
  "cash_variance",
  "import_fail",
]);

const SLUG_RE = /^[a-z0-9-]{2,64}$/;
const TELEMETRY_COOLDOWN_MS = 15_000;
const TELEMETRY_WINDOW_MS = 60_000;
const TELEMETRY_MAX_PER_WINDOW = 6;
const telemetryRateMap = new Map<string, { lastAt: number; count: number; windowStart: number }>();

function checkTelemetryRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = telemetryRateMap.get(key);
  if (!entry) {
    telemetryRateMap.set(key, { lastAt: now, count: 1, windowStart: now });
    return true;
  }
  if (now - entry.lastAt < TELEMETRY_COOLDOWN_MS) {
    return false;
  }
  if (now - entry.windowStart > TELEMETRY_WINDOW_MS) {
    telemetryRateMap.set(key, { lastAt: now, count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= TELEMETRY_MAX_PER_WINDOW) {
    return false;
  }
  telemetryRateMap.set(key, { ...entry, lastAt: now, count: entry.count + 1 });
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (rawText.length > 4096) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }
    const body = JSON.parse(rawText) as {
      tenantSlug?: string | null;
      isDemo?: boolean;
      eventType?: string;
      stage?: string;
      code?: string;
      meta?: Record<string, string | number | boolean | null | undefined>;
    };

    const slug = (body.tenantSlug || "").trim().toLowerCase();
    if (body.isDemo || slug === "nile-grill") {
      return NextResponse.json({ ok: true, skippedDemo: true });
    }
    if (slug && (!SLUG_RE.test(slug) || slug === "__sofra_super_admin__")) {
      return NextResponse.json({ ok: false, error: "Invalid tenantSlug" }, { status: 400 });
    }
    const eventType = String(body.eventType || "").trim();
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json({ ok: false, error: "Unsupported eventType" }, { status: 400 });
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    if (!checkTelemetryRateLimit(`${ip}:${eventType}:${slug || "global"}`)) {
      return NextResponse.json({ ok: true, rateLimited: true }, { status: 202 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: false, configured: false });
    }

    if (slug) {
      const tenant = await fetchTenantState<{ restaurant?: { is_demo?: boolean } }>(slug);
      if (!tenant?.state?.restaurant || tenant.state.restaurant.is_demo) {
        return NextResponse.json({ ok: true, skippedDemo: true });
      }
    }

    const sanitizedMeta: Record<string, string | number | boolean> = {};
    if (body.meta && typeof body.meta === "object") {
      let keysCount = 0;
      for (const [k, v] of Object.entries(body.meta)) {
        if (keysCount >= 10) break;
        if (/pass|pin|token|secret|key|phone|email|address/i.test(k)) continue;
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
          sanitizedMeta[k.slice(0, 40)] =
            typeof v === "string" ? v.slice(0, 200) : v;
          keysCount++;
        }
      }
    }

    const details = JSON.stringify({
      stage: body.stage ? String(body.stage).slice(0, 60) : undefined,
      code: body.code ? String(body.code).slice(0, 60) : undefined,
      ...sanitizedMeta,
      ts: Date.now(),
    });

    const ok = await insertSecurityEvent({
      id: `tel-${eventType}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantSlug: slug || null,
      eventType,
      details,
      createdAt: Date.now(),
    });

    return NextResponse.json({ ok });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
