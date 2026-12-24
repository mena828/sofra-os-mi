import { NextResponse } from "next/server";
import {
  deleteTenantState,
  fetchAllTenants,
  fetchTenantState,
  isSupabaseConfigured,
  purgeStaleGpsPairs,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { PlanTier, RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface SecurityLogEntry {
  id: string;
  type: "login" | "failed_login" | "failed_pin";
  message: string;
  createdAt: number;
}

interface AdminConfig {
  username: string;
  password: string;
  ownerAvatarUrl?: string;
  settingsPin?: string;
  alertEmail?: string;
  notifyOnLogin?: boolean;
  lastFailedAlertAt?: number;
  securityLogs?: SecurityLogEntry[];
  paymentNumber?: string;
  walletNumber?: string;
  instapayHandle?: string;
  paymentName?: string;
  allowRegistrations?: boolean;
  platformAnnouncement?: string;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
  updatedAt: number;
}

const LOG_RETENTION_MS = 48 * 3600000;

function pruneSecurityLogs(logs?: SecurityLogEntry[]): SecurityLogEntry[] {
  const cutoff = Date.now() - LOG_RETENTION_MS;
  return (logs || []).filter((l) => l.createdAt >= cutoff).slice(0, 15);
}

function buildSecurityEmailHtml(opts: {
  badge: string;
  badgeColor: string;
  title: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
  isTest?: boolean;
}) {
  const rowsHtml = opts.details
    .map(
      (d) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #1f2430;color:#9ca3af;font-size:12px;font-weight:700;width:36%;">${d.label}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #1f2430;color:#ffffff;font-size:13px;font-weight:700;font-family:monospace,sans-serif;">${d.value}</td>
      </tr>`
    )
    .join("");

  const testBanner = opts.isTest
    ? `<div style="margin-bottom:18px;padding:12px 16px;border-radius:10px;background:#1e293b;border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:700;text-align:center;">
        🧪 تنبيه: هذه <u>رسالة تجريبية (Test)</u> لمعاينة شكل إشعارات الأمان الحقيقية التي ستصلك تلقائياً.
       </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background-color:#05070b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#f4f4f5;">
  <div style="max-width:560px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272a;background-color:#0b0e15;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
    <div style="padding:22px 24px;background:linear-gradient(135deg,#18130a 0%,#0b0e15 65%);border-bottom:1px solid #27272a;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="text-align:right;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${opts.badgeColor};color:#09090b;font-size:11px;font-weight:900;">
              ${opts.badge}
            </span>
            <h1 style="margin:10px 0 4px;font-size:20px;font-weight:900;color:#ffffff;">${opts.title}</h1>
            <p style="margin:0;font-size:12px;color:#fbbf24;font-weight:700;">SofraOS • مركز أمان لوحة تحكم المطور</p>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:24px;">
      ${testBanner}
      <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#e4e4e7;">
        ${opts.summary}
      </p>

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:12px;overflow:hidden;border:1px solid #1f2430;background-color:#07090e;margin-bottom:20px;">
        ${rowsHtml}
      </table>

      <div style="text-align:center;margin-top:8px;">
        <a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;padding:12px 26px;border-radius:12px;background:linear-gradient(90deg,#fbbf24,#f59e0b);color:#09090b;font-size:13px;font-weight:900;text-decoration:none;">
          فتح لوحة تحكم المطور ←
        </a>
      </div>
    </div>

    <div style="padding:14px 24px;border-top:1px solid #1f2430;background-color:#07090e;text-align:center;font-size:11px;color:#71717a;">
      © 2026 SofraOS Security • رسالة تلقائية مشفرة لحساب المالك Mena Emad
    </div>
  </div>
</body>
</html>`;
}

async function sendSecurityEmail(to: string, subject: string, html: string) {
  if (!to) return false;
  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) {
    try {
      const senderEmail = process.env.BREVO_SENDER_EMAIL || "minaemad4p@gmail.com";
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: "SofraOS Security | سُفرة", email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
      if (res.ok) return true;
    } catch {
      // fall through to Resend if configured
    }
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || "SofraOS Security <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface TenantPersisted {
  restaurant: RestaurantConfig;
  orders?: Array<{ total: number; status: string }>;
  menuItems?: unknown[];
  staffAccounts?: unknown[];
}

function getRecoveryKey(): string {
  return process.env.ADMIN_RECOVERY_KEY || "SOFRA-RECOVERY-2026";
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function getAdminConfig(): Promise<AdminConfig> {
  const defaults: AdminConfig = {
    username: process.env.ADMIN_DEFAULT_USER || "Mena_828",
    password: process.env.ADMIN_DEFAULT_PASS || "Sofa_Mina2026",
    gpsLockEnabled: false,
    recoveryRadiusMeters: 150,
    alertEmail: process.env.ADMIN_OWNER_EMAIL || "minaemad4p@gmail.com",
    notifyOnLogin: true,
    updatedAt: Date.now(),
  };
  const remote = await fetchTenantState<AdminConfig>(ADMIN_ROW_SLUG);
  if (remote?.state?.username && remote?.state?.password) {
    const merged = { ...defaults, ...remote.state };
    if (merged.username === "mena.admin") merged.username = defaults.username;
    if (merged.password === "SofraMaster2026") merged.password = defaults.password;
    return merged;
  }
  return defaults;
}

async function isAuthorized(req: Request): Promise<boolean> {
  const user = req.headers.get("x-admin-user") || "";
  const pass = req.headers.get("x-admin-pass") || "";
  const cfg = await getAdminConfig();
  return user === cfg.username && pass === cfg.password;
}

export async function GET(req: Request) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cfg = await getAdminConfig();
  const rows = await fetchAllTenants<TenantPersisted>();
  const restaurants = rows
    .filter((r) => r.slug !== ADMIN_ROW_SLUG && r.state?.restaurant)
    .map((r) => {
      const validOrders = (r.state.orders || []).filter((o) => o.status !== "rejected");
      const gmv = validOrders.reduce((s, o) => s + (o.total || 0), 0);
      const rowSizeKb =
        Math.round((Buffer.byteLength(JSON.stringify(r.state), "utf8") / 1024) * 10) / 10;
      return {
        slug: r.slug,
        nameAr: r.state.restaurant.nameAr,
        nameEn: r.state.restaurant.nameEn,
        city: r.state.restaurant.city,
        plan: r.state.restaurant.plan,
        subscriptionMonths: r.state.restaurant.subscriptionMonths ?? 1,
        subscriptionEndsAt: r.state.restaurant.subscriptionEndsAt ?? null,
        ownerEmail: r.state.restaurant.ownerEmail || "",
        ownerPhone: r.state.restaurant.ownerPhone || "",
        featureOverrides: r.state.restaurant.featureOverrides || {},
        isSuspended: Boolean(r.state.restaurant.isSuspended),
        isOpen: r.state.restaurant.isOpen,
        ordersCount: validOrders.length,
        gmv,
        itemsCount: (r.state.menuItems || []).length,
        staffCount: (r.state.staffAccounts || []).length,
        rowSizeKb,
        updatedAt: r.updated_at,
      };
    });

  return NextResponse.json({
    restaurants,
    adminSettings: {
      username: cfg.username,
      ownerAvatarUrl: cfg.ownerAvatarUrl || "",
      gpsLockEnabled: cfg.gpsLockEnabled,
      recoveryLat: cfg.recoveryLat,
      recoveryLng: cfg.recoveryLng,
      recoveryRadiusMeters: cfg.recoveryRadiusMeters,
      alertEmail: cfg.alertEmail || "",
      notifyOnLogin: Boolean(cfg.notifyOnLogin),
      hasCustomPin: Boolean(cfg.settingsPin && cfg.settingsPin !== "1024"),
      securityLogs: pruneSecurityLogs(cfg.securityLogs),
      paymentNumber: cfg.paymentNumber || "01282892924",
      walletNumber: cfg.walletNumber || "01064434517",
      instapayHandle: cfg.instapayHandle || "",
      paymentName: cfg.paymentName || "مينا عماد",
      allowRegistrations: cfg.allowRegistrations !== false,
      platformAnnouncement: cfg.platformAnnouncement || "",
    },
    health: {
      supabase: isSupabaseConfigured(),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      firebaseOtp: Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
      customRecoveryKeySet: Boolean(process.env.ADMIN_RECOVERY_KEY),
      emailAlertsConfigured: Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY),
    },
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const cfg = await getAdminConfig();

    if (body.action === "google-login") {
      const accessToken = String(body.accessToken || "").trim();
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!accessToken || !supabaseUrl || !supabaseKey) {
        return NextResponse.json({ ok: false, error: "جلسة Google غير صالحة" }, { status: 400 });
      }
      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!userRes.ok) {
        return NextResponse.json({ ok: false, error: "انتهت جلسة Google — أعد المحاولة" }, { status: 401 });
      }
      const supaUser = (await userRes.json()) as { email?: string };
      const verifiedEmail = (supaUser.email || "").trim().toLowerCase();
      const ownerEmails = new Set(
        [
          "minaemad4p@gmail.com",
          "minaemad4b@gmail.com",
          (process.env.ADMIN_OWNER_EMAIL || "").trim().toLowerCase(),
          (cfg.alertEmail || "").trim().toLowerCase(),
        ].filter(Boolean)
      );

      if (!verifiedEmail || !ownerEmails.has(verifiedEmail)) {
        const now = Date.now();
        const nextLogs = pruneSecurityLogs([
          ...(cfg.securityLogs || []),
          {
            id: `sec-${now}`,
            type: "failed_login",
            createdAt: now,
            message: `محاولة دخول بلوحة المطور عبر Google غير مصرح به: ${verifiedEmail || "unknown"}`,
          },
        ]);
        await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, securityLogs: nextLogs });
        if (cfg.alertEmail) {
          await sendSecurityEmail(
            cfg.alertEmail,
            "🚨 تنبيه أمني: محاولة دخول عبر Google غير مصرح بها | SofraOS",
            buildSecurityEmailHtml({
              badge: "تحذير أمني • UNAUTHORIZED GOOGLE",
              badgeColor: "#f43f5e",
              title: "محاولة دخول مرفوضة عبر حساب Google غير مالك",
              summary: `تم رصد محاولة دخول للوحة المطور باستخدام حساب Google غير مصرح به (${verifiedEmail || "غير معروف"}) وتم رفضها تلقائياً.`,
              details: [
                { label: "الحساب المستخدم", value: verifiedEmail || "غير معروف" },
                { label: "الإجراء", value: "رفض الدخول فوراً" },
                { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
              ],
            })
          );
        }
        return NextResponse.json(
          { ok: false, error: `الحساب (${verifiedEmail}) غير مصرح له بدخول لوحة المطور` },
          { status: 403 }
        );
      }

      const nextLogs = pruneSecurityLogs([
        ...(cfg.securityLogs || []),
        {
          id: `sec-${Date.now()}`,
          type: "login",
          createdAt: Date.now(),
          message: `دخول المطور بنجاح عبر Google (${verifiedEmail})`,
        },
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, securityLogs: nextLogs });
      if (cfg.notifyOnLogin && cfg.alertEmail) {
        await sendSecurityEmail(
          cfg.alertEmail,
          "🔓 تم تسجيل الدخول عبر Google — لوحة تحكم المطور | SofraOS",
          buildSecurityEmailHtml({
            badge: "دخول موثق • GOOGLE OWNER",
            badgeColor: "#10b981",
            title: "تم تسجيل الدخول للوحة المطور بحساب Google المالك",
            summary: `أهلاً <b>Mena Emad</b>، تم الدخول بنجاح إلى لوحة تحكم المطور عبر حسابك الموثق (${verifiedEmail}).`,
            details: [
              { label: "الحساب", value: verifiedEmail },
              { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
            ],
          })
        );
      }
      return NextResponse.json({ ok: true, username: cfg.username, token: cfg.password });
    }

    if (body.action === "login") {
      if (body.username === cfg.username && body.password === cfg.password) {
        const nextLogs = pruneSecurityLogs([
          {
            id: `log-${Date.now()}`,
            type: "login" as const,
            message: "تم تسجيل دخول المالك بنجاح إلى لوحة المطور",
            createdAt: Date.now(),
          },
          ...(cfg.securityLogs || []),
        ]);
        await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, securityLogs: nextLogs, updatedAt: Date.now() });
        if (cfg.notifyOnLogin && cfg.alertEmail) {
          await sendSecurityEmail(
            cfg.alertEmail,
            "🔔 تنبيه دخول — لوحة تحكم المطور | SofraOS",
            buildSecurityEmailHtml({
              badge: "دخول ناجح ✓",
              badgeColor: "#34d399",
              title: "تم تسجيل الدخول إلى لوحة تحكم المطور",
              summary: `أهلاً <b>Mena Emad</b>، نُعلمك أنه تم تسجيل الدخول بنجاح إلى لوحة تحكم المطور الخاصة بمنصة سُفرة.`,
              details: [
                { label: "الحساب", value: cfg.username },
                { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
                { label: "حالة الجلسة", value: "مصرح بها (Authorized)" },
              ],
            })
          );
        }
        return NextResponse.json({ ok: true });
      }

      // Failed login: send AT MOST ONE alert email per 6 hours even on 1,000,000 attempts
      const now = Date.now();
      const shouldEmail = Boolean(cfg.alertEmail) && now - (cfg.lastFailedAlertAt || 0) > 6 * 3600000;
      const nextLogs = pruneSecurityLogs([
        {
          id: `log-${now}`,
          type: "failed_login" as const,
          message: `محاولة دخول فاشلة باسم: "${String(body.username || "").slice(0, 32)}"`,
          createdAt: now,
        },
        ...(cfg.securityLogs || []),
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        securityLogs: nextLogs,
        ...(shouldEmail ? { lastFailedAlertAt: now } : {}),
        updatedAt: now,
      });
      if (shouldEmail && cfg.alertEmail) {
        await sendSecurityEmail(
          cfg.alertEmail,
          "🚨 تحذير أمان: محاولة دخول غير مصرح بها | SofraOS",
          buildSecurityEmailHtml({
            badge: "تحذير أمني 🚨",
            badgeColor: "#fb7185",
            title: "محاولة دخول فاشلة إلى لوحة المطور",
            summary:
              "رصد نظام الحماية محاولة دخول غير مصرح بها بكلمة مرور خاطئة. لن يتم إرسال رسائل متكررة لنفس الحادثة لمدة 6 ساعات لمنع الإزعاج.",
            details: [
              { label: "الاسم المُدخل", value: String(body.username || "غير معروف").slice(0, 32) },
              { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
              { label: "الإجراء", value: "تم حظر الدخول وتسجيل المحاولة" },
            ],
          })
        );
      }
      return NextResponse.json({ ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, { status: 401 });
    }

    if (body.action === "verify-pin") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const expectedPin = cfg.settingsPin || "1024";
      if (String(body.pin || "").trim() === expectedPin) {
        return NextResponse.json({ ok: true });
      }
      const now = Date.now();
      const shouldEmail = Boolean(cfg.alertEmail) && now - (cfg.lastFailedAlertAt || 0) > 6 * 3600000;
      const nextLogs = pruneSecurityLogs([
        {
          id: `log-${now}`,
          type: "failed_pin" as const,
          message: "محاولة إدخال PIN خاطئ لإعدادات المطور الآمن",
          createdAt: now,
        },
        ...(cfg.securityLogs || []),
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        securityLogs: nextLogs,
        ...(shouldEmail ? { lastFailedAlertAt: now } : {}),
        updatedAt: now,
      });
      if (shouldEmail && cfg.alertEmail) {
        await sendSecurityEmail(
          cfg.alertEmail,
          "🚨 تحذير أمان: محاولة فتح إعدادات المطور بـ PIN خاطئ | SofraOS",
          buildSecurityEmailHtml({
            badge: "تنبيه PIN 🚨",
            badgeColor: "#fbbf24",
            title: "محاولة إدخال PIN خاطئ في إعدادات المطور",
            summary:
              "تم رصد محاولة لإدخال كود الـ PIN الخاطئ لقسم «إعدادات المطور والأمان».",
            details: [
              { label: "القسم المستهدف", value: "إعدادات المطور والأمان" },
              { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
              { label: "الحماية", value: "قفل 30 ثانية بعد 3 محاولات" },
            ],
          })
        );
      }
      return NextResponse.json({ ok: false, error: "كود الـ PIN غير صحيح" }, { status: 401 });
    }

    if (body.action === "recover") {
      if ((body.recoveryKey || "").trim() !== getRecoveryKey()) {
        return NextResponse.json({ ok: false, error: "مفتاح الاسترداد السري غير صحيح" }, { status: 401 });
      }
      if (cfg.gpsLockEnabled && cfg.recoveryLat && cfg.recoveryLng) {
        if (typeof body.lat !== "number" || typeof body.lng !== "number") {
          return NextResponse.json(
            { ok: false, error: "يجب تفعيل الـ GPS للتحقق من موقع المالك قبل الاسترداد" },
            { status: 400 }
          );
        }
        const dist = haversineMeters(body.lat, body.lng, cfg.recoveryLat, cfg.recoveryLng);
        if (dist > cfg.recoveryRadiusMeters) {
          return NextResponse.json(
            { ok: false, error: `أنت خارج النطاق الجغرافي المسموح للاسترداد (${dist}م)` },
            { status: 403 }
          );
        }
      }
      const nextCfg: AdminConfig = {
        ...cfg,
        username: (body.newUsername || cfg.username).trim(),
        password: (body.newPassword || cfg.password).trim(),
        updatedAt: Date.now(),
      };
      await upsertTenantState(ADMIN_ROW_SLUG, nextCfg);
      return NextResponse.json({ ok: true, username: nextCfg.username });
    }

    if (body.action === "update-creds") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const nextCfg: AdminConfig = {
        ...cfg,
        username: (body.newUsername || cfg.username).trim(),
        password: (body.newPassword || cfg.password).trim(),
        ownerAvatarUrl: typeof body.ownerAvatarUrl === "string" ? body.ownerAvatarUrl : cfg.ownerAvatarUrl,
        settingsPin:
          typeof body.newPin === "string" && /^\d{4}$/.test(body.newPin.trim())
            ? body.newPin.trim()
            : cfg.settingsPin || "1024",
        alertEmail: typeof body.alertEmail === "string" ? body.alertEmail.trim() : cfg.alertEmail,
        notifyOnLogin: typeof body.notifyOnLogin === "boolean" ? body.notifyOnLogin : cfg.notifyOnLogin,
        paymentNumber: typeof body.paymentNumber === "string" ? body.paymentNumber.trim() : cfg.paymentNumber,
        walletNumber: typeof body.walletNumber === "string" ? body.walletNumber.trim() : cfg.walletNumber,
        instapayHandle: typeof body.instapayHandle === "string" ? body.instapayHandle.trim() : cfg.instapayHandle,
        paymentName: typeof body.paymentName === "string" ? body.paymentName.trim() : cfg.paymentName,
        allowRegistrations:
          typeof body.allowRegistrations === "boolean"
            ? body.allowRegistrations
            : cfg.allowRegistrations,
        platformAnnouncement:
          typeof body.platformAnnouncement === "string"
            ? body.platformAnnouncement.trim()
            : cfg.platformAnnouncement,
        securityLogs: body.clearLogs ? [] : pruneSecurityLogs(cfg.securityLogs),
        gpsLockEnabled: Boolean(body.gpsLockEnabled),
        recoveryLat: typeof body.recoveryLat === "number" ? body.recoveryLat : cfg.recoveryLat,
        recoveryLng: typeof body.recoveryLng === "number" ? body.recoveryLng : cfg.recoveryLng,
        recoveryRadiusMeters: Number(body.recoveryRadiusMeters) || cfg.recoveryRadiusMeters || 150,
        updatedAt: Date.now(),
      };
      await upsertTenantState(ADMIN_ROW_SLUG, nextCfg);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "test-email") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const targetEmail = (body.email || cfg.alertEmail || "").trim();
      if (!targetEmail) {
        return NextResponse.json({ ok: false, error: "أدخل الإيميل أولاً" }, { status: 400 });
      }
      if (!process.env.BREVO_API_KEY && !process.env.RESEND_API_KEY) {
        return NextResponse.json(
          { ok: false, error: "أضف BREVO_API_KEY أو RESEND_API_KEY في Vercel أولاً لتفعيل الإرسال الفعلي" },
          { status: 400 }
        );
      }
      const sent = await sendSecurityEmail(
        targetEmail,
        "🧪 [تجريبية] تنبيه دخول — لوحة تحكم المطور | SofraOS",
        buildSecurityEmailHtml({
          badge: "رسالة تجريبية • TEST",
          badgeColor: "#38bdf8",
          title: "تم تسجيل الدخول إلى لوحة تحكم المطور",
          summary: `أهلاً <b>Mena Emad</b>، نظام تنبيهات الأمان مربوط بنجاح! ده نفس الشكل الاحترافي اللي هيوصلك فوراً عند أي دخول أو محاولة اختراق.`,
          details: [
            { label: "الحساب", value: cfg.username },
            { label: "الإيميل المستلم", value: targetEmail },
            { label: "التاريخ والوقت", value: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) },
            { label: "الحالة", value: "تجربة ناجحة 100% ✓" },
          ],
          isTest: true,
        })
      );
      return NextResponse.json({
        ok: sent,
        error: sent ? undefined : "فشل الإرسال — تأكد من صحة BREVO_API_KEY أو RESEND_API_KEY",
      });
    }

    if (body.action === "compress-tenant") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const slug = String(body.slug || "").trim();
      if (!slug || slug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "Invalid slug" }, { status: 400 });
      }
      const existing = await fetchTenantState<
        TenantPersisted & { waiterCalls?: Array<{ resolved?: boolean }> }
      >(slug);
      if (!existing?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
      }
      const beforeKb =
        Math.round((Buffer.byteLength(JSON.stringify(existing.state), "utf8") / 1024) * 10) / 10;
      const orders = existing.state.orders || [];
      const active = orders.filter((o) => o.status !== "completed" && o.status !== "rejected");
      const archived = orders.filter((o) => o.status === "completed" || o.status === "rejected");
      const calls = existing.state.waiterCalls || [];
      const unresolvedCalls = calls.filter((c) => !c.resolved);
      const resolvedCalls = calls.filter((c) => c.resolved);

      const nextState = {
        ...existing.state,
        orders: [...active, ...archived.slice(0, 50)],
        waiterCalls: [...unresolvedCalls, ...resolvedCalls.slice(0, 3)],
      };
      await upsertTenantState(slug, nextState);
      const afterKb =
        Math.round((Buffer.byteLength(JSON.stringify(nextState), "utf8") / 1024) * 10) / 10;
      return NextResponse.json({ ok: true, beforeKb, afterKb });
    }

    if (body.action === "broadcast") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const nextAnnouncement = typeof body.announcement === "string" ? body.announcement.trim() : "";
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        platformAnnouncement: nextAnnouncement,
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true, platformAnnouncement: nextAnnouncement });
    }

    if (body.action === "cleanup-db") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const stats = await runDatabaseMaintenance();
      return NextResponse.json({ ok: true, stats });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      slug?: string;
      plan?: PlanTier;
      isOpen?: boolean;
      isSuspended?: boolean;
      featureOverrides?: RestaurantConfig["featureOverrides"];
      addMonths?: number;
      subscriptionMonths?: number;
      setDays?: number;
      adjustDays?: number;
    };
    if (!body.slug) {
      return NextResponse.json({ error: "Missing slug" }, { status: 400 });
    }
    const existing = await fetchTenantState<TenantPersisted>(body.slug);
    if (!existing?.state?.restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const prevRest = existing.state.restaurant;
    const effectivePlan = body.plan ?? prevRest.plan;
    let nextEndsAt: number | undefined = prevRest.subscriptionEndsAt;
    let nextMonths: number | undefined = prevRest.subscriptionMonths ?? 1;

    if (effectivePlan === "free") {
      // Starter plan is free/unlimited — remove any remaining days counter
      nextEndsAt = undefined;
      nextMonths = undefined;
    } else if (typeof body.setDays === "number" && !Number.isNaN(body.setDays)) {
      const clampedDays = Math.max(0, Math.round(body.setDays));
      nextEndsAt = Date.now() + clampedDays * 86400000;
      nextMonths = Math.max(0, Math.round(clampedDays / 30));
    } else if (typeof body.adjustDays === "number" && !Number.isNaN(body.adjustDays)) {
      const baseTime =
        typeof prevRest.subscriptionEndsAt === "number" && prevRest.subscriptionEndsAt > Date.now()
          ? prevRest.subscriptionEndsAt
          : Date.now();
      nextEndsAt = Math.max(Date.now(), baseTime + Math.round(body.adjustDays) * 86400000);
    } else if (typeof body.addMonths === "number" && body.addMonths > 0) {
      const baseTime =
        typeof prevRest.subscriptionEndsAt === "number" && prevRest.subscriptionEndsAt > Date.now()
          ? prevRest.subscriptionEndsAt
          : Date.now();
      nextEndsAt = baseTime + body.addMonths * 30 * 86400000;
      nextMonths = (prevRest.subscriptionMonths ?? 0) + body.addMonths;
    } else if (typeof body.subscriptionMonths === "number" && body.subscriptionMonths > 0) {
      nextMonths = body.subscriptionMonths;
      nextEndsAt = Date.now() + body.subscriptionMonths * 30 * 86400000;
    } else if (body.plan && !nextEndsAt) {
      nextMonths = 1;
      nextEndsAt = Date.now() + 30 * 86400000;
    }

    const nextRestaurant: RestaurantConfig = {
      ...prevRest,
      ...(body.plan ? { plan: body.plan } : {}),
      ...(typeof body.isOpen === "boolean" ? { isOpen: body.isOpen } : {}),
      ...(typeof body.isSuspended === "boolean" ? { isSuspended: body.isSuspended } : {}),
      ...(body.featureOverrides
        ? { featureOverrides: { ...(prevRest.featureOverrides || {}), ...body.featureOverrides } }
        : {}),
    };
    if (effectivePlan === "free") {
      delete nextRestaurant.subscriptionEndsAt;
      delete nextRestaurant.subscriptionMonths;
    } else if (typeof nextEndsAt === "number") {
      nextRestaurant.subscriptionEndsAt = nextEndsAt;
      nextRestaurant.subscriptionMonths = nextMonths;
    }

    const updatedState: TenantPersisted = {
      ...existing.state,
      restaurant: nextRestaurant,
    };
    const ok = await upsertTenantState(body.slug, updatedState);
    return NextResponse.json({ ok });
  } catch {
    return NextResponse.json({ error: "Failed to update restaurant" }, { status: 500 });
  }
}

async function runDatabaseMaintenance() {
  let deletedCorrupt = 0;
  let trimmedTenants = 0;
  try {
    await purgeStaleGpsPairs();
    const rows = await fetchAllTenants<TenantPersisted & { waiterCalls?: Array<{ resolved?: boolean }> }>();
    for (const r of rows) {
      if (r.slug === ADMIN_ROW_SLUG) continue;
      if (!r.state?.restaurant) {
        await deleteTenantState(r.slug);
        deletedCorrupt++;
        continue;
      }
      const orders = r.state.orders || [];
      const active = orders.filter((o) => o.status !== "completed" && o.status !== "rejected");
      const archived = orders.filter((o) => o.status === "completed" || o.status === "rejected");
      const calls = r.state.waiterCalls || [];
      const unresolvedCalls = calls.filter((c) => !c.resolved);
      const resolvedCalls = calls.filter((c) => c.resolved);

      if (archived.length > 80 || resolvedCalls.length > 5) {
        await upsertTenantState(r.slug, {
          ...r.state,
          orders: [...active, ...archived.slice(0, 80)],
          waiterCalls: [...unresolvedCalls, ...resolvedCalls.slice(0, 5)],
        });
        trimmedTenants++;
      }
    }
  } catch {
    // non-fatal background maintenance
  }
  return { deletedCorrupt, trimmedTenants };
}

export async function DELETE(req: Request) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");
  if (!slug || slug === ADMIN_ROW_SLUG) {
    return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
  }
  const ok = await deleteTenantState(slug);
  if (ok) {
    await runDatabaseMaintenance();
  }
  return NextResponse.json({ ok });
}
