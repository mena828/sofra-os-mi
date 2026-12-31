import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchAllTenants,
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import {
  createTerminalToken,
  sanitizeTenantState,
  verifySessionToken,
  verifyTerminalToken,
} from "@/lib/security";
import { isAuthorizedSuperAdmin } from "@/lib/adminAuth";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";
import { sendSofraEmail } from "@/lib/mailer";
import {
  maskEmailAddress,
  PairedTerminalRecord,
  TEMP_MANAGER_IDLE_MS,
  TerminalPairingCodeRecord,
  TerminalScreen,
} from "@/lib/terminalPairing";
import { RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const PAIRING_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface TenantWithTerminals {
  restaurant: RestaurantConfig;
  terminalPairingCodes?: TerminalPairingCodeRecord[];
  pairedTerminals?: PairedTerminalRecord[];
  [key: string]: unknown;
}

function getOtpSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.RESEND_API_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sofra-otp-fallback-secret"
  );
}

function hashPairingCode(code: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${code.trim()}`).digest("hex");
}

function verifyPairingCodeHash(code: string, salt: string, expectedHex: string): boolean {
  const actualHex = hashPairingCode(code, salt);
  if (actualHex.length !== expectedHex.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actualHex), Buffer.from(expectedHex));
}

function signManagerOtp(slug: string, email: string, code: string, expiresAt: number): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`mgr-otp|${slug.trim().toLowerCase()}|${email.trim().toLowerCase()}|${code.trim()}|${expiresAt}`)
    .digest("hex");
}

function verifyStoredManagerPinServer(enteredPin: string, storedMgr: string): boolean {
  const clean = enteredPin.trim();
  const stored = storedMgr.trim();
  if (!clean || !stored) return false;
  if (stored.startsWith("sha256$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    const actualHex = crypto.createHash("sha256").update(`${salt}:${clean}`).digest("hex");
    return (
      actualHex.length === expectedHex.length &&
      crypto.timingSafeEqual(Buffer.from(actualHex), Buffer.from(expectedHex))
    );
  }
  const a = Buffer.from(clean);
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function normalizeScreens(raw: unknown): TerminalScreen[] {
  if (!Array.isArray(raw)) return ["pos"];
  const unique = Array.from(
    new Set(
      raw.filter((s): s is TerminalScreen => s === "pos" || s === "kds" || s === "queue")
    )
  );
  return unique.length > 0 ? unique : ["pos"];
}

function checkIsActivePairedTerminal(
  state: TenantWithTerminals,
  token: string | null | undefined,
  expectedSlug: string
): PairedTerminalRecord | null {
  const verified = verifyTerminalToken(token, expectedSlug);
  if (!verified) return null;
  const terminals = Array.isArray(state.pairedTerminals) ? state.pairedTerminals : [];
  const match = terminals.find((t) => t.id === verified.terminalId && !t.revoked);
  return match || null;
}

export async function POST(req: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: false, error: "قاعدة البيانات غير مهيأة" }, { status: 503 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      slug?: string;
      label?: string;
      deviceLabel?: string;
      allowedScreens?: unknown;
      code?: string;
      terminalId?: string;
      codeId?: string;
      token?: string;
      managerPin?: string;
      otpCode?: string;
      otpToken?: string;
      expiresAt?: number;
    };

    const action = (body.action || "").trim();
    const cookieHeader = req.headers.get("cookie");
    const headerTermToken = req.headers.get("x-sofra-terminal-token");

    // 1. LIST active codes & paired terminals (Owner / Super Admin)
    if (action === "list") {
      const slug = (body.slug || "").trim().toLowerCase();
      if (!slug || slug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      if (slug === "nile-grill") {
        return NextResponse.json({ ok: true, isDemo: true, activeCodes: [], terminals: [] });
      }
      const isOwner = verifySessionToken(cookieHeader, slug);
      const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
      if (!isOwner && !isAdmin) {
        return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 401 });
      }
      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state) {
        return NextResponse.json({ ok: true, activeCodes: [], terminals: [] });
      }
      const now = Date.now();
      const activeCodes = (Array.isArray(remote.state.terminalPairingCodes)
        ? remote.state.terminalPairingCodes
        : []
      )
        .filter((c) => !c.used && c.expiresAt > now)
        .map((c) => ({
          id: c.id,
          label: c.label,
          allowedScreens: c.allowedScreens,
          expiresAt: c.expiresAt,
          createdAt: c.createdAt,
        }));
      const terminals = (Array.isArray(remote.state.pairedTerminals)
        ? remote.state.pairedTerminals
        : []
      ).map((t) => ({
        id: t.id,
        label: t.label,
        allowedScreens: t.allowedScreens,
        deviceLabel: t.deviceLabel,
        pairedAt: t.pairedAt,
        lastSeenAt: t.lastSeenAt,
        revoked: Boolean(t.revoked),
        revokedAt: t.revokedAt,
      }));
      return NextResponse.json({ ok: true, activeCodes, terminals });
    }

    // 2. GENERATE 6-digit one-time pairing code (valid 10 minutes)
    if (action === "generate-code") {
      const slug = (body.slug || "").trim().toLowerCase();
      if (!slug || slug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      if (slug === "nile-grill") {
        return NextResponse.json(
          { ok: false, error: "ربط الأجهزة غير مطلوب في الوضع التجريبي (nile-grill)" },
          { status: 400 }
        );
      }
      const isOwner = verifySessionToken(cookieHeader, slug);
      const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
      if (!isOwner && !isAdmin) {
        return NextResponse.json({ ok: false, error: "غير مصرح — سجل دخول المدير أولاً" }, { status: 401 });
      }

      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }

      const now = Date.now();
      const label = (body.label || "محطة كاشير").trim().slice(0, 60) || "محطة كاشير";
      const allowedScreens = normalizeScreens(body.allowedScreens);
      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(8).toString("hex");
      const record: TerminalPairingCodeRecord = {
        id: `tcode-${now}-${crypto.randomBytes(3).toString("hex")}`,
        salt,
        codeHash: hashPairingCode(code, salt),
        label,
        allowedScreens,
        expiresAt: now + PAIRING_CODE_TTL_MS,
        used: false,
        createdAt: now,
      };

      const prevCodes = Array.isArray(remote.state.terminalPairingCodes)
        ? remote.state.terminalPairingCodes.filter((c) => !c.used && c.expiresAt > now)
        : [];
      const nextCodes = [record, ...prevCodes].slice(0, 15);

      const saved = await upsertTenantState(
        slug,
        { ...remote.state, terminalPairingCodes: nextCodes },
        remote.updatedAt
      );
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كود الربط" }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        id: record.id,
        code,
        label: record.label,
        allowedScreens: record.allowedScreens,
        expiresAt: record.expiresAt,
      });
    }

    // 3. REVOKE paired terminal or cancel active pairing code (Owner / Super Admin)
    if (action === "revoke") {
      const slug = (body.slug || "").trim().toLowerCase();
      if (!slug || slug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      const isOwner = verifySessionToken(cookieHeader, slug);
      const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
      if (!isOwner && !isAdmin) {
        return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 401 });
      }
      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const now = Date.now();
      let nextCodes = Array.isArray(remote.state.terminalPairingCodes)
        ? remote.state.terminalPairingCodes
        : [];
      let nextTerminals = Array.isArray(remote.state.pairedTerminals)
        ? remote.state.pairedTerminals
        : [];

      if (body.codeId) {
        nextCodes = nextCodes.filter((c) => c.id !== body.codeId);
      }
      if (body.terminalId) {
        nextTerminals = nextTerminals.map((t) =>
          t.id === body.terminalId ? { ...t, revoked: true, revokedAt: now } : t
        );
      }

      const saved = await upsertTenantState(
        slug,
        {
          ...remote.state,
          terminalPairingCodes: nextCodes,
          pairedTerminals: nextTerminals,
        },
        remote.updatedAt
      );
      return NextResponse.json({ ok: saved });
    }

    // 4. PAIR a new terminal device using the 6-digit one-time code
    if (action === "pair") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const rl = checkMultiWindowRateLimit([
        { key: `pair:ip:min:${ip}`, windowMs: 60_000, maxRequests: 12 },
        { key: `pair:ip:hr:${ip}`, windowMs: 3_600_000, maxRequests: 40 },
      ]);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: `تم تجاوز الحد المسموح لمحاولات الربط — انتظر ${rl.retryAfterSec} ثانية`,
          },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }

      const cleanCode = (body.code || "").replace(/\D/g, "").trim();
      if (!/^\d{6}$/.test(cleanCode)) {
        return NextResponse.json(
          { ok: false, error: "أدخل كود الربط المكون من 6 أرقام" },
          { status: 400 }
        );
      }

      const all = await fetchAllTenants<TenantWithTerminals>();
      const now = Date.now();
      let matchedTenant: { slug: string; state: TenantWithTerminals; updated_at: string } | null = null;
      let matchedCode: TerminalPairingCodeRecord | null = null;

      for (const row of all) {
        if (!row.slug || row.slug === ADMIN_ROW_SLUG || row.slug === "nile-grill") continue;
        if (row.state?.restaurant?.is_demo) continue;
        const codes = Array.isArray(row.state?.terminalPairingCodes)
          ? row.state.terminalPairingCodes
          : [];
        const hit = codes.find(
          (c) => !c.used && c.expiresAt > now && verifyPairingCodeHash(cleanCode, c.salt, c.codeHash)
        );
        if (hit) {
          matchedTenant = row;
          matchedCode = hit;
          break;
        }
      }

      if (!matchedTenant || !matchedCode) {
        return NextResponse.json(
          { ok: false, error: "كود الربط غير صحيح أو منتهي الصلاحية أو مستخدم بالفعل" },
          { status: 401 }
        );
      }

      const terminalId = `term-${now}-${crypto.randomBytes(4).toString("hex")}`;
      const deviceLabel = (body.deviceLabel || "").trim().slice(0, 80) || undefined;
      const newTerminal: PairedTerminalRecord = {
        id: terminalId,
        label: matchedCode.label || "محطة كاشير",
        allowedScreens: normalizeScreens(matchedCode.allowedScreens),
        deviceLabel,
        pairedAt: now,
        lastSeenAt: now,
        revoked: false,
      };

      const nextCodes = (matchedTenant.state.terminalPairingCodes || []).map((c) =>
        c.id === matchedCode!.id
          ? { ...c, used: true, usedAt: now, usedByTerminalId: terminalId }
          : c
      );
      const prevTerminals = Array.isArray(matchedTenant.state.pairedTerminals)
        ? matchedTenant.state.pairedTerminals
        : [];
      const nextTerminals = [newTerminal, ...prevTerminals].slice(0, 30);

      const saved = await upsertTenantState(
        matchedTenant.slug,
        {
          ...matchedTenant.state,
          terminalPairingCodes: nextCodes,
          pairedTerminals: nextTerminals,
        },
        matchedTenant.updated_at
      );
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر إتمام الربط — حاول مرة أخرى" }, { status: 500 });
      }

      const token = createTerminalToken(
        matchedTenant.slug,
        newTerminal.id,
        newTerminal.allowedScreens
      );

      return NextResponse.json({
        ok: true,
        token,
        terminalId: newTerminal.id,
        slug: matchedTenant.slug,
        restaurantName: matchedTenant.state.restaurant?.nameAr || matchedTenant.slug,
        label: newTerminal.label,
        allowedScreens: newTerminal.allowedScreens,
        pairedAt: newTerminal.pairedAt,
      });
    }

    // 5. VERIFY terminal token is still active (not revoked)
    if (action === "verify-token") {
      const rawToken = (body.token || headerTermToken || "").trim();
      const verified = verifyTerminalToken(rawToken, body.slug);
      if (!verified) {
        return NextResponse.json({ ok: false, revoked: true, error: "رمز المحطة غير صالح" }, { status: 401 });
      }
      const remote = await fetchTenantState<TenantWithTerminals>(verified.slug);
      if (!remote?.state) {
        return NextResponse.json({ ok: false, revoked: true, error: "المطعم غير موجود" }, { status: 404 });
      }
      const match = (remote.state.pairedTerminals || []).find(
        (t) => t.id === verified.terminalId && !t.revoked
      );
      if (!match) {
        return NextResponse.json({ ok: false, revoked: true, error: "تم إلغاء ربط هذه المحطة من لوحة المدير" }, { status: 401 });
      }
      return NextResponse.json({
        ok: true,
        terminalId: match.id,
        slug: verified.slug,
        restaurantName: remote.state.restaurant?.nameAr || verified.slug,
        label: match.label,
        allowedScreens: match.allowedScreens,
      });
    }

    // 6. UNPAIR verification (Manager PIN required before wiping local token)
    if (action === "unpair-verify") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const rawToken = (body.token || headerTermToken || "").trim();
      const slug = (body.slug || "").trim().toLowerCase();
      const pin = (body.managerPin || "").trim();
      if (!slug || !pin) {
        return NextResponse.json({ ok: false, error: "أدخل رمز المدير أولاً" }, { status: 400 });
      }
      const unpairRl = checkMultiWindowRateLimit([
        { key: `unpair:ip:min:${ip}`, windowMs: 60_000, maxRequests: 8 },
        { key: `unpair:slug:15m:${slug}`, windowMs: 15 * 60_000, maxRequests: 20 },
      ]);
      if (!unpairRl.allowed) {
        return NextResponse.json(
          { ok: false, error: `محاولات كثيرة — انتظر ${unpairRl.retryAfterSec} ثانية` },
          { status: 429, headers: { "Retry-After": String(unpairRl.retryAfterSec) } }
        );
      }
      if (slug === "nile-grill") {
        if (pin !== "202600") {
          return NextResponse.json({ ok: false, error: "رمز المدير غير صحيح" }, { status: 401 });
        }
        return NextResponse.json({ ok: true });
      }
      if (pin === "202600") {
        return NextResponse.json(
          { ok: false, error: "غير مسموح باستخدام الرمز التجريبي 202600 لمطعم حقيقي" },
          { status: 403 }
        );
      }
      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const storedMgr = String(remote.state.restaurant.managerPasscode || "").trim();
      if (!storedMgr) {
        return NextResponse.json(
          { ok: false, error: "لم يتم تعيين رمز المدير لهذا المطعم بعد — ادخل من لوحة المدير لإلغاء الربط" },
          { status: 403 }
        );
      }
      if (!verifyStoredManagerPinServer(pin, storedMgr)) {
        return NextResponse.json({ ok: false, error: "رمز المدير غير صحيح" }, { status: 401 });
      }
      // Mark terminal as revoked server-side if token matches
      const match = checkIsActivePairedTerminal(remote.state, rawToken, slug);
      if (match) {
        const now = Date.now();
        const nextTerminals = (remote.state.pairedTerminals || []).map((t) =>
          t.id === match.id ? { ...t, revoked: true, revokedAt: now } : t
        );
        await upsertTenantState(
          slug,
          { ...remote.state, pairedTerminals: nextTerminals },
          remote.updatedAt
        ).catch(() => {});
      }
      return NextResponse.json({ ok: true });
    }

    // 7. REQUEST temporary Manager Mode OTP (verifies Manager PIN FIRST, then emails Owner's Gmail)
    if (action === "request-manager-otp") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const slug = (body.slug || "").trim().toLowerCase();
      const rawToken = (body.token || headerTermToken || "").trim();
      const pin = (body.managerPin || "").trim();

      if (!slug || !pin) {
        return NextResponse.json({ ok: false, error: "أدخل رمز المدير أولاً" }, { status: 400 });
      }
      if (slug === "nile-grill") {
        if (pin !== "202600") {
          return NextResponse.json({ ok: false, error: "رمز المدير التجريبي غير صحيح (202600)" }, { status: 401 });
        }
        return NextResponse.json({
          ok: true,
          skipOtp: true,
          elevatedUntil: Date.now() + TEMP_MANAGER_IDLE_MS,
        });
      }
      if (pin === "202600") {
        return NextResponse.json(
          { ok: false, error: "غير مسموح باستخدام الرمز التجريبي 202600 لمطعم حقيقي" },
          { status: 403 }
        );
      }

      const rl = checkMultiWindowRateLimit([
        { key: `mgr-otp:ip:min:${ip}`, windowMs: 60_000, maxRequests: 6 },
        { key: `mgr-otp:slug:hr:${slug}`, windowMs: 3_600_000, maxRequests: 10 },
      ]);
      if (!rl.allowed) {
        return NextResponse.json(
          { ok: false, error: `انتظر ${rl.retryAfterSec} ثانية قبل طلب كود جديد` },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }

      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }

      const isOwner = verifySessionToken(cookieHeader, slug);
      const isTerminal = Boolean(checkIsActivePairedTerminal(remote.state, rawToken, slug));
      if (!isOwner && !isTerminal) {
        return NextResponse.json({ ok: false, error: "جهاز غير مصرح له" }, { status: 401 });
      }

      const storedMgr = String(remote.state.restaurant.managerPasscode || "").trim();
      if (!storedMgr) {
        return NextResponse.json(
          { ok: false, error: "لم يتم تعيين رمز المدير بعد — ادخل بحساب المدير من Google لتعيينه" },
          { status: 403 }
        );
      }
      if (!verifyStoredManagerPinServer(pin, storedMgr)) {
        return NextResponse.json({ ok: false, error: "رمز المدير غير صحيح" }, { status: 401 });
      }

      const ownerEmail = String(remote.state.restaurant.ownerEmail || "").trim().toLowerCase();
      if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        return NextResponse.json(
          { ok: false, error: "لا يوجد بريد إلكتروني مسجل لصاحب المطعم لاستلام كود التأكيد" },
          { status: 400 }
        );
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const otpToken = signManagerOtp(slug, ownerEmail, code, expiresAt);
      const maskedEmail = maskEmailAddress(ownerEmail);

      const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background-color:#05070B;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#F4F4F5;">
  <div style="max-width:520px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272A;background-color:#0B0E15;">
    <div style="height:3px;background:linear-gradient(90deg,#10B981,#F59E0B);"></div>
    <div style="padding:24px;">
      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(245,158,11,0.18);color:#FBBF24;font-size:11px;font-weight:900;">
        دخول مدير مؤقت • Temporary Manager Mode
      </span>
      <h2 style="margin:12px 0 8px;font-size:18px;font-weight:900;color:#FFFFFF;">
        كود تأكيد فتح لوحة المدير — ${remote.state.restaurant.nameAr}
      </h2>
      <p style="margin:0 0 18px;font-size:13px;color:#D4D4D8;line-height:1.7;">
        تم طلب تفعيل <strong>وضع المدير المؤقت (5 دقائق)</strong> من شاشة الكاشير. أدخل الكود التالي للمتابعة:
      </p>
      <div style="text-align:center;margin:16px 0;">
        <span style="display:inline-block;padding:14px 30px;border-radius:14px;border:1px solid #FBBF24;background:#07090E;font-family:monospace;font-size:30px;font-weight:900;letter-spacing:10px;color:#FBBF24;">
          ${code}
        </span>
      </div>
      <p style="margin:14px 0 0;font-size:11px;color:#A1A1AA;line-height:1.6;">
        إذا لم تطلب أنت فتح وضع المدير، لا تشارك هذا الكود مع أي موظف.
      </p>
    </div>
  </div>
</body>
</html>`;

      const sent = await sendSofraEmail({
        to: ownerEmail,
        subject: `🔐 كود وضع المدير المؤقت في سُفرة: ${code}`,
        html,
      });
      if (!sent) {
        return NextResponse.json(
          { ok: false, error: "تعذر إرسال كود التأكيد إلى بريد المدير — حاول مرة أخرى" },
          { status: 500 }
        );
      }

      return NextResponse.json({
        ok: true,
        otpToken,
        expiresAt,
        maskedEmail,
      });
    }

    // 8. VERIFY temporary Manager Mode (PIN + Gmail OTP)
    if (action === "verify-manager-elevation") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const slug = (body.slug || "").trim().toLowerCase();
      const rawToken = (body.token || headerTermToken || "").trim();
      const pin = (body.managerPin || "").trim();
      const otpCode = (body.otpCode || "").replace(/\D/g, "").trim();
      const otpToken = (body.otpToken || "").trim();
      const expiresAt = Number(body.expiresAt || 0);

      if (!slug || !pin || !/^\d{6}$/.test(otpCode) || !otpToken || !expiresAt) {
        return NextResponse.json({ ok: false, error: "بيانات التحقق غير مكتملة" }, { status: 400 });
      }
      const elevRl = checkMultiWindowRateLimit([
        { key: `mgr-elev:ip:min:${ip}`, windowMs: 60_000, maxRequests: 6 },
        { key: `mgr-elev:slug:15m:${slug}`, windowMs: 15 * 60_000, maxRequests: 15 },
      ]);
      if (!elevRl.allowed) {
        return NextResponse.json(
          { ok: false, error: `محاولات كثيرة — انتظر ${elevRl.retryAfterSec} ثانية` },
          { status: 429, headers: { "Retry-After": String(elevRl.retryAfterSec) } }
        );
      }
      if (Date.now() > expiresAt) {
        return NextResponse.json(
          { ok: false, error: "انتهت صلاحية كود التأكيد — اطلب كوداً جديداً" },
          { status: 400 }
        );
      }
      const remote = await fetchTenantState<TenantWithTerminals>(slug);
      if (!remote?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const isOwner = verifySessionToken(cookieHeader, slug);
      const isTerminal = Boolean(checkIsActivePairedTerminal(remote.state, rawToken, slug));
      if (!isOwner && !isTerminal) {
        return NextResponse.json({ ok: false, error: "جهاز غير مصرح له" }, { status: 401 });
      }
      const storedMgr = String(remote.state.restaurant.managerPasscode || "").trim();
      if (!storedMgr || !verifyStoredManagerPinServer(pin, storedMgr)) {
        return NextResponse.json({ ok: false, error: "رمز المدير غير صحيح" }, { status: 401 });
      }
      const ownerEmail = String(remote.state.restaurant.ownerEmail || "").trim().toLowerCase();
      const expectedOtp = signManagerOtp(slug, ownerEmail, otpCode, expiresAt);
      const otpValid =
        expectedOtp.length === otpToken.length &&
        crypto.timingSafeEqual(Buffer.from(expectedOtp), Buffer.from(otpToken));
      if (!otpValid) {
        return NextResponse.json({ ok: false, error: "كود التأكيد غير صحيح" }, { status: 401 });
      }

      return NextResponse.json({
        ok: true,
        slug,
        elevatedUntil: Date.now() + TEMP_MANAGER_IDLE_MS,
        state: sanitizeTenantState(remote.state as Record<string, unknown>, true),
      });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "حدث خطأ في السيرفر" }, { status: 500 });
  }
}
