import { NextRequest, NextResponse } from "next/server";
import { insertSecurityEvent, isSupabaseConfigured } from "@/lib/supabaseRest";

const ALLOWED_EVENTS = new Set([
  "printer_fail",
  "void_spike",
  "cash_variance",
  "import_fail",
]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      tenantSlug?: string | null;
      isDemo?: boolean;
      eventType?: string;
      stage?: string;
      code?: string;
      meta?: Record<string, string | number | boolean | null | undefined>;
    };

    const slug = (body.tenantSlug || "").trim();
    if (body.isDemo || slug === "nile-grill") {
      return NextResponse.json({ ok: true, skippedDemo: true });
    }
    const eventType = String(body.eventType || "").trim();
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json({ ok: false, error: "Unsupported eventType" }, { status: 400 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: false, configured: false });
    }

    const sanitizedMeta: Record<string, string | number | boolean> = {};
    if (body.meta && typeof body.meta === "object") {
      for (const [k, v] of Object.entries(body.meta)) {
        if (/pass|pin|token|secret|key|phone|email|address/i.test(k)) continue;
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
          sanitizedMeta[k.slice(0, 40)] =
            typeof v === "string" ? v.slice(0, 200) : v;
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
