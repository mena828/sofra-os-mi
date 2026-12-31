import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { verifySessionToken } from "@/lib/security";
import { isAuthorizedSuperAdmin } from "@/lib/adminAuth";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";
import { publishRealtimeConfigEvent } from "@/lib/realtimeBus";
import { PosApprovalCodeRecord, ShiftTimelineEvent } from "@/lib/types";

const SLUG_RE = /^[a-z0-9-]{2,64}$/;
const CODE_TTL_MS = 120 * 1000; // 2 minutes

function hashApprovalCode(salt: string, code: string): string {
  return crypto.createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "generate" | "verify";
      slug?: string;
      code?: string;
      protectedAction?: "cancel_after_prep" | "comp" | "discount";
      orderId?: string;
      orderNumber?: number;
      reason?: string;
      customerPhone?: string;
      actorName?: string;
      createdBy?: string;
    };

    const slug = (body.slug || "").trim().toLowerCase();
    const action = body.action;
    if (!slug || !action) {
      return NextResponse.json({ ok: false, error: "بيانات ناقصة" }, { status: 400 });
    }
    if (!SLUG_RE.test(slug) || slug === "__sofra_super_admin__") {
      return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
    }

    if (slug === "nile-grill") {
      return NextResponse.json(
        { ok: false, error: "كود الموافقة السحابي متاح للمطاعم المفعّلة فقط" },
        { status: 403 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { ok: false, error: "خدمة المزامنة السحابية غير مهيأة" },
        { status: 503 }
      );
    }

    const existing = await fetchTenantState<Record<string, unknown>>(slug);
    if (!existing?.state) {
      return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
    }

    const now = Date.now();
    const prevCodes: PosApprovalCodeRecord[] = Array.isArray(existing.state.posApprovalCodes)
      ? (existing.state.posApprovalCodes as PosApprovalCodeRecord[])
      : [];
    // Prune records older than 15 minutes
    const activeCodes = prevCodes.filter((c) => now - c.createdAt < 15 * 60 * 1000);

    if (action === "generate") {
      const cookieHeader = req.headers.get("cookie");
      const isOwner = verifySessionToken(cookieHeader, slug);
      const isSuperAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);

      if (!isOwner && !isSuperAdmin) {
        return NextResponse.json(
          { ok: false, error: "يجب تسجيل الدخول كمدير/مالك لتوليد كود الموافقة" },
          { status: 401 }
        );
      }

      const plainCode = String(crypto.randomInt(1000, 10000));
      const salt = crypto.randomBytes(8).toString("hex");
      const hash = hashApprovalCode(salt, plainCode);
      const expiresAt = now + CODE_TTL_MS;

      const record: PosApprovalCodeRecord = {
        id: `pac-${now}-${crypto.randomBytes(3).toString("hex")}`,
        salt,
        hash,
        expiresAt,
        used: false,
        createdAt: now,
        createdBy: body.createdBy || "المدير",
      };

      const nextState = {
        ...existing.state,
        posApprovalCodes: [record, ...activeCodes].slice(0, 20),
      };

      const saved = await upsertTenantState(slug, nextState, existing.updatedAt);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ الكود" }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        code: plainCode,
        expiresAt,
        ttlSeconds: 120,
      });
    }

    if (action === "verify") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const rl = checkMultiWindowRateLimit([
        { key: `pos-appr:ip:min:${ip}`, windowMs: 60_000, maxRequests: 5 },
        { key: `pos-appr:slug:15m:${slug}`, windowMs: 15 * 60_000, maxRequests: 15 },
      ]);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: `تم تجاوز الحد المسموح لمحاولات كود الموافقة — انتظر ${rl.retryAfterSec} ثانية`,
          },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }
      const entered = (body.code || "").trim();
      if (!/^\d{4}$/.test(entered)) {
        return NextResponse.json(
          { ok: false, error: "أدخل كود موافقة مكون من 4 أرقام" },
          { status: 400 }
        );
      }

      let matchedId: string | null = null;
      for (const rec of activeCodes) {
        if (rec.used || rec.expiresAt <= now) continue;
        const candidateHash = hashApprovalCode(rec.salt, entered);
        const a = Buffer.from(candidateHash, "hex");
        const b = Buffer.from(rec.hash, "hex");
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          matchedId = rec.id;
          break;
        }
      }

      if (!matchedId) {
        return NextResponse.json(
          {
            ok: false,
            error: "الكود غير صحيح أو منتهي الصلاحية (دقيقتين) أو تم استخدامه بالفعل",
          },
          { status: 403 }
        );
      }

      const atIso = new Date(now).toISOString();
      const updatedCodes = activeCodes.map((rec) =>
        rec.id === matchedId
          ? {
              ...rec,
              used: true,
              usedAt: now,
              usedForAction: body.protectedAction || "cancel_after_prep",
              usedForOrderId: body.orderId || "",
            }
          : rec
      );

      const prevTimeline: ShiftTimelineEvent[] = Array.isArray(existing.state.shiftTimeline)
        ? (existing.state.shiftTimeline as ShiftTimelineEvent[])
        : [];
      const timelineEntry: ShiftTimelineEvent = {
        id: `tl-${now}-${crypto.randomBytes(3).toString("hex")}`,
        action: body.protectedAction || "cancel_after_prep",
        orderId: body.orderId || "",
        orderNumber: body.orderNumber,
        reason: body.reason || "موافقة بكود لمرة واحدة",
        customerPhone: body.customerPhone,
        approvedBy: "one_time_code",
        actorName: body.actorName || "الكاشير",
        atIso,
        needsReview: false,
      };

      const nextState = {
        ...existing.state,
        posApprovalCodes: updatedCodes,
        shiftTimeline: [timelineEntry, ...prevTimeline].slice(0, 150),
      };

      const saved = await upsertTenantState(slug, nextState, existing.updatedAt);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر تفعيل الكود" }, { status: 500 });
      }

      await publishRealtimeConfigEvent("pos_governance", slug);
      return NextResponse.json({
        ok: true,
        approvedBy: "one_time_code",
        atIso,
      });
    }

    return NextResponse.json({ ok: false, error: "إجراء غير مدعوم" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "خطأ في الخادم" }, { status: 500 });
  }
}
