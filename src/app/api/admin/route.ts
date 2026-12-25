import { NextResponse } from "next/server";
import { sendSofraEmail } from "@/lib/mailer";
import {
  DEV_WHATSAPP,
  INSTAPAY_NUMBER,
  OWNER_NAME_AR,
  OWNER_NAME_EN,
} from "@/lib/contacts";
import {
  decideBillingRequestInTable,
  deleteTenantState,
  fetchAllTenants,
  fetchBillingRequestById,
  fetchTenantState,
  insertSecurityEvent,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  listBillingRequestsFromTable,
  purgeStaleGpsPairs,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { deleteCloudinaryAsset, extractCloudinaryPublicId } from "@/lib/cloudinary";
import {
  escapeHtml,
  extractRequestTelemetry,
  formatTelemetrySummaryText,
  renderTelemetryEmailBlockHtml,
  RequestTelemetry,
} from "@/lib/requestTelemetry";
import { formatPlanDisplayName, normalizePlanTier, PlanTier, RestaurantConfig } from "@/lib/types";
import {
  AbuseLogEntry,
  AffiliateRep,
  AuditLogEntry,
  BillingRequest,
  DEFAULT_KILL_SWITCHES,
  DEFAULT_LANDING_CMS,
  DEFAULT_PLATFORM_PLANS,
  KillSwitches,
  LandingCmsConfig,
  PlatformCoupon,
  PlatformPlansMap,
  SupportTicket,
  TenantArchiveEntry,
} from "@/lib/superAdminTypes";
import { evaluateSubscriptionLifecycle, getQuotaStatus } from "@/lib/planLifecycle";
import { notifyOwnerError } from "@/lib/errorAlert";
import { getAiRouterHealth, testAllAiProviders } from "@/lib/aiRouter";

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
  announcementType?: "feature" | "maintenance";
  graceDays?: number;
  platformPlans?: PlatformPlansMap;
  killSwitches?: KillSwitches;
  coupons?: PlatformCoupon[];
  billingRequests?: BillingRequest[];
  supportTickets?: SupportTicket[];
  affiliates?: AffiliateRep[];
  auditLogs?: AuditLogEntry[];
  abuseLogs?: AbuseLogEntry[];
  archivedTenants?: TenantArchiveEntry[];
  landingCms?: LandingCmsConfig;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
  updatedAt: number;
}

const LOG_RETENTION_MS = 48 * 3600000;
const ADMIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;
const ADMIN_MAX_FAILS = 5;
const FAILED_ALERT_DEDUP_MS = 15 * 60 * 1000;

interface IpRateEntry {
  count: number;
  firstFailAt: number;
  lockedUntil: number;
}

const adminIpFailures = new Map<string, IpRateEntry>();
const adminIpAlertCooldown = new Map<string, number>();

function checkAdminIpLockout(ip: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = adminIpFailures.get(ip);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
  }
  if (now - entry.firstFailAt > ADMIN_FAIL_WINDOW_MS) {
    adminIpFailures.delete(ip);
  }
  return { locked: false, retryAfterSec: 0 };
}

function recordAdminIpFailure(ip: string): { locked: boolean; retryAfterSec: number; count: number } {
  const now = Date.now();
  const existing = adminIpFailures.get(ip);
  if (!existing || now - existing.firstFailAt > ADMIN_FAIL_WINDOW_MS) {
    const next: IpRateEntry = { count: 1, firstFailAt: now, lockedUntil: 0 };
    adminIpFailures.set(ip, next);
    return { locked: false, retryAfterSec: 0, count: 1 };
  }
  const nextCount = existing.count + 1;
  const lockedUntil = nextCount >= ADMIN_MAX_FAILS ? now + ADMIN_LOCKOUT_MS : 0;
  adminIpFailures.set(ip, { ...existing, count: nextCount, lockedUntil });
  return {
    locked: lockedUntil > now,
    retryAfterSec: lockedUntil > now ? Math.ceil(ADMIN_LOCKOUT_MS / 1000) : 0,
    count: nextCount,
  };
}

function clearAdminIpFailures(ip: string): void {
  adminIpFailures.delete(ip);
}

function shouldSendFailedAlertForIp(ip: string, cfgLastFailedAlertAt?: number): boolean {
  const now = Date.now();
  const lastIpAlert = adminIpAlertCooldown.get(ip) || 0;
  if (now - lastIpAlert < FAILED_ALERT_DEDUP_MS) return false;
  if (cfgLastFailedAlertAt && now - cfgLastFailedAlertAt < FAILED_ALERT_DEDUP_MS) return false;
  adminIpAlertCooldown.set(ip, now);
  return true;
}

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
  telemetry?: RequestTelemetry;
  isTest?: boolean;
}) {
  const rowsHtml = opts.details
    .map(
      (d) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #1f2430;color:#9ca3af;font-size:12px;font-weight:700;width:36%;">${escapeHtml(d.label)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #1f2430;color:#ffffff;font-size:13px;font-weight:700;font-family:monospace,sans-serif;">${escapeHtml(d.value)}</td>
      </tr>`
    )
    .join("");

  const testBanner = opts.isTest
    ? `<div style="margin-bottom:18px;padding:12px 16px;border-radius:10px;background:#1e293b;border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:700;text-align:center;">
        🧪 تنبيه: هذه <u>رسالة تجريبية (Test)</u> لمعاينة شكل إشعارات الأمان الحقيقية التي ستصلك تلقائياً.
       </div>`
    : "";

  const telemetryBlock = opts.telemetry ? renderTelemetryEmailBlockHtml(opts.telemetry) : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background-color:#05070b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#f4f4f5;">
  <div style="max-width:600px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272a;background-color:#0b0e15;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
    <div style="padding:22px 24px;background:linear-gradient(135deg,#18130a 0%,#0b0e15 65%);border-bottom:1px solid #27272a;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="text-align:right;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${escapeHtml(opts.badgeColor)};color:#09090b;font-size:11px;font-weight:900;">
              ${escapeHtml(opts.badge)}
            </span>
            <h1 style="margin:10px 0 4px;font-size:20px;font-weight:900;color:#ffffff;">${escapeHtml(opts.title)}</h1>
            <p style="margin:0;font-size:12px;color:#fbbf24;font-weight:700;">SofraOS • مركز أمان لوحة تحكم المطور</p>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:24px;">
      ${testBanner}
      <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#e4e4e7;">
        ${escapeHtml(opts.summary)}
      </p>

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:12px;overflow:hidden;border:1px solid #1f2430;background-color:#07090e;margin-bottom:12px;">
        ${rowsHtml}
      </table>

      ${telemetryBlock}

      <div style="text-align:center;margin-top:18px;">
        <a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;padding:12px 26px;border-radius:12px;background:linear-gradient(90deg,#fbbf24,#f59e0b);color:#09090b;font-size:13px;font-weight:900;text-decoration:none;">
          فتح لوحة تحكم المطور ←
        </a>
      </div>
    </div>

    <div style="padding:14px 24px;border-top:1px solid #1f2430;background-color:#07090e;text-align:center;font-size:11px;color:#71717a;">
      © 2026 SofraOS Security • رسالة تلقائية مشفرة لحساب المالك ${escapeHtml(OWNER_NAME_EN)}
    </div>
  </div>
</body>
</html>`;
}

async function sendSecurityEmail(to: string, subject: string, html: string) {
  try {
    return await sendSofraEmail({
      to,
      subject,
      html,
      senderName: "SofraOS Security | سُفرة",
    });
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
  const graceDays = typeof cfg.graceDays === "number" ? cfg.graceDays : 3;
  const platformPlans = cfg.platformPlans || DEFAULT_PLATFORM_PLANS;
  const killSwitches = { ...DEFAULT_KILL_SWITCHES, ...(cfg.killSwitches || {}) };
  const rows = await fetchAllTenants<TenantPersisted>();
  const restaurants = rows
    .filter(
      (r) =>
        r.slug !== ADMIN_ROW_SLUG &&
        r.slug !== "nile-grill" &&
        r.state?.restaurant &&
        !(r.state.restaurant as { is_demo?: boolean }).is_demo
    )
    .map((r) => {
      const validOrders = (r.state.orders || []).filter((o) => o.status !== "rejected");
      const gmv = validOrders.reduce((s, o) => s + (o.total || 0), 0);
      const rowSizeKb =
        Math.round((Buffer.byteLength(JSON.stringify(r.state), "utf8") / 1024) * 10) / 10;
      const lifecycle = evaluateSubscriptionLifecycle(r.state.restaurant, graceDays);
      const quotaStatus = getQuotaStatus(r.state.restaurant.plan, r.state.restaurant.usage, platformPlans);
      const itemsCount = (r.state.menuItems || []).length;
      const tableCount = r.state.restaurant.tableCount || 0;
      const starterRule = platformPlans.free;
      const atStarterLimit =
        r.state.restaurant.plan === "free" &&
        (itemsCount >= starterRule.maxItems || tableCount >= starterRule.maxTables);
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
        tableCount,
        branches: r.state.restaurant.branches || [],
        ordersCount: validOrders.length,
        gmv,
        itemsCount,
        staffCount: (r.state.staffAccounts || []).length,
        rowSizeKb,
        updatedAt: r.updated_at,
        lifecycle,
        quotaStatus,
        atStarterLimit,
        directNotice: r.state.restaurant.directNotice || null,
      };
    });

  const mrr = restaurants.reduce((sum, r) => {
    if (r.isSuspended) return sum;
    const normPlan = normalizePlanTier(r.plan);
    if (normPlan === "growth") return sum + (platformPlans.growth?.monthlyPrice ?? 499);
    if (normPlan === "business") return sum + (platformPlans.business?.monthlyPrice ?? 1199);
    return sum;
  }, 0);

  const tableBillingRequests = await listBillingRequestsFromTable(100);
  const tableIds = new Set(tableBillingRequests.map((b) => b.id));
  const legacyBillingRequests = (cfg.billingRequests || [])
    .filter((b) => !tableIds.has(b.id))
    .map((b) => ({
      ...b,
      targetPlan: normalizePlanTier(b.targetPlan),
      isLegacy: true,
    }));
  const billingRequests = [...tableBillingRequests, ...legacyBillingRequests]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 100);

  const totalRevenueApproved = billingRequests
    .filter((b) => b.status === "approved")
    .reduce((s, b) => s + (b.amountEgp || 0), 0);

  const planWeight = { business: 3, growth: 2, free: 1 };
  const supportTickets = [...(cfg.supportTickets || [])].sort(
    (a, b) => (planWeight[b.plan] || 1) - (planWeight[a.plan] || 1) || b.createdAt - a.createdAt
  );

  const nowTs = Date.now();
  const archivedTenants = (cfg.archivedTenants || []).filter((a) => a.expiresAt > nowTs);

  return NextResponse.json({
    restaurants,
    finance: {
      mrr,
      totalRevenueApproved,
      pendingBillingCount: billingRequests.filter((b) => b.status === "pending").length,
      expiringSoonCount: restaurants.filter((r) => r.lifecycle.expiringSoon && !r.lifecycle.inGracePeriod).length,
      inGraceCount: restaurants.filter((r) => r.lifecycle.inGracePeriod).length,
    },
    billingRequests,
    coupons: cfg.coupons || [],
    supportTickets,
    affiliates: cfg.affiliates || [],
    auditLogs: (cfg.auditLogs || []).slice(0, 80),
    abuseLogs: (cfg.abuseLogs || []).slice(0, 60),
    archivedTenants,
    platformPlans,
    killSwitches,
    graceDays,
    landingCms: { ...DEFAULT_LANDING_CMS, ...(cfg.landingCms || {}) },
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
      paymentNumber: cfg.paymentNumber || INSTAPAY_NUMBER,
      walletNumber: cfg.walletNumber || DEV_WHATSAPP,
      instapayHandle: cfg.instapayHandle || "",
      paymentName: cfg.paymentName || OWNER_NAME_AR,
      allowRegistrations: cfg.allowRegistrations !== false,
      platformAnnouncement: cfg.platformAnnouncement || "",
      announcementType: cfg.announcementType || "feature",
    },
    health: {
      supabase: isSupabaseConfigured(),
      serviceRoleConfigured: isServiceRoleConfigured(),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      firebaseOtp: Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
      customRecoveryKeySet: Boolean(process.env.ADMIN_RECOVERY_KEY),
      emailAlertsConfigured: Boolean(
        (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) ||
          process.env.BREVO_API_KEY ||
          process.env.RESEND_API_KEY
      ),
      aiProviders: getAiRouterHealth(),
    },
  });
}

export async function POST(req: Request) {
  try {
    const telemetry = extractRequestTelemetry(req, "/api/admin");
    const body = await req.json();
    const cfg = await getAdminConfig();
    const alertRecipient =
      cfg.alertEmail ||
      process.env.OWNER_ALERT_EMAIL ||
      process.env.ADMIN_OWNER_EMAIL ||
      process.env.GMAIL_USER ||
      "";

    if (
      body.action === "google-login" ||
      body.action === "login" ||
      body.action === "verify-pin"
    ) {
      const lockState = checkAdminIpLockout(telemetry.ip);
      if (lockState.locked) {
        await insertSecurityEvent({
          id: `sec-lock-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_login_locked",
          details: `action=${String(body.action)} | status=429_LOCKED | retryAfter=${lockState.retryAfterSec}s | ${formatTelemetrySummaryText(telemetry)}`,
        });
        return NextResponse.json(
          {
            ok: false,
            error: `تم إيقاف محاولات الدخول مؤقتاً من هذا العنوان لمدة ${Math.ceil(lockState.retryAfterSec / 60)} دقيقة بسبب تكرار المحاولات الفاشلة.`,
          },
          { status: 429, headers: { "Retry-After": String(lockState.retryAfterSec) } }
        );
      }
    }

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
        const failState = recordAdminIpFailure(telemetry.ip);
        const shouldEmail = Boolean(alertRecipient) && shouldSendFailedAlertForIp(telemetry.ip, cfg.lastFailedAlertAt);
        const nextLogs = pruneSecurityLogs([
          ...(cfg.securityLogs || []),
          {
            id: `sec-${now}`,
            type: "failed_login",
            createdAt: now,
            message: `محاولة دخول بلوحة المطور عبر Google غير مصرح به: ${verifiedEmail || "unknown"} (${telemetry.ip})`,
          },
        ]);
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...cfg,
          securityLogs: nextLogs,
          ...(shouldEmail ? { lastFailedAlertAt: now } : {}),
        });
        await insertSecurityEvent({
          id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_google_login_failed",
          details: `status=FAILED_UNAUTHORIZED_GOOGLE | email=${verifiedEmail || "unknown"} | failCount=${failState.count} | ${formatTelemetrySummaryText(telemetry)}`,
          createdAt: now,
        });
        if (shouldEmail && alertRecipient) {
          await sendSecurityEmail(
            alertRecipient,
            "🚨 تنبيه أمني: محاولة دخول عبر Google غير مصرح بها | SofraOS",
            buildSecurityEmailHtml({
              badge: "تحذير أمني • UNAUTHORIZED GOOGLE",
              badgeColor: "#f43f5e",
              title: "محاولة دخول مرفوضة عبر حساب Google غير مالك",
              summary: `تم رصد محاولة دخول للوحة المطور باستخدام حساب Google غير مصرح به (${verifiedEmail || "غير معروف"}) وتم رفضها تلقائياً.`,
              details: [
                { label: "الحالة", value: "فاشلة / مرفوضة (403)" },
                { label: "السبب", value: "حساب Google غير مدرج في قائمة المالك" },
                { label: "الحساب المستخدم", value: verifiedEmail || "غير معروف" },
                { label: "عدد المحاولات من نفس IP", value: String(failState.count) },
              ],
              telemetry,
            })
          );
        }
        return NextResponse.json(
          { ok: false, error: `الحساب (${verifiedEmail}) غير مصرح له بدخول لوحة المطور` },
          { status: 403 }
        );
      }

      const now = Date.now();
      clearAdminIpFailures(telemetry.ip);
      const nextLogs = pruneSecurityLogs([
        ...(cfg.securityLogs || []),
        {
          id: `sec-${now}`,
          type: "login",
          createdAt: now,
          message: `دخول المطور بنجاح عبر Google (${verifiedEmail}) • ${telemetry.ip}`,
        },
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, securityLogs: nextLogs });
      await insertSecurityEvent({
        id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: null,
        eventType: "admin_google_login_success",
        details: `status=SUCCESS_GOOGLE | email=${verifiedEmail} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      if (cfg.notifyOnLogin && alertRecipient) {
        await sendSecurityEmail(
          alertRecipient,
          "🔓 تم تسجيل الدخول عبر Google — لوحة تحكم المطور | SofraOS",
          buildSecurityEmailHtml({
            badge: "دخول موثق • GOOGLE OWNER",
            badgeColor: "#10b981",
            title: "تم تسجيل الدخول للوحة المطور بحساب Google المالك",
            summary: `أهلاً ${OWNER_NAME_EN}، تم الدخول بنجاح إلى لوحة تحكم المطور عبر حسابك الموثق (${verifiedEmail}).`,
            details: [
              { label: "الحالة", value: "ناجحة (Authorized via Google)" },
              { label: "السبب / الطريقة", value: "Google OAuth Owner Verification" },
              { label: "الحساب", value: verifiedEmail },
            ],
            telemetry,
          })
        );
      }
      return NextResponse.json({ ok: true, username: cfg.username, token: cfg.password });
    }

    if (body.action === "login") {
      if (body.username === cfg.username && body.password === cfg.password) {
        const now = Date.now();
        clearAdminIpFailures(telemetry.ip);
        const nextLogs = pruneSecurityLogs([
          {
            id: `log-${now}`,
            type: "login" as const,
            message: `تم تسجيل دخول المالك بنجاح إلى لوحة المطور (${telemetry.ip})`,
            createdAt: now,
          },
          ...(cfg.securityLogs || []),
        ]);
        await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, securityLogs: nextLogs, updatedAt: now });
        await insertSecurityEvent({
          id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_login_success",
          details: `status=SUCCESS | username=${cfg.username} | ${formatTelemetrySummaryText(telemetry)}`,
          createdAt: now,
        });
        if (cfg.notifyOnLogin && alertRecipient) {
          await sendSecurityEmail(
            alertRecipient,
            "🔔 تنبيه دخول — لوحة تحكم المطور | SofraOS",
            buildSecurityEmailHtml({
              badge: "دخول ناجح ✓",
              badgeColor: "#34d399",
              title: "تم تسجيل الدخول إلى لوحة تحكم المطور",
              summary: `أهلاً ${OWNER_NAME_EN}، نُعلمك أنه تم تسجيل الدخول بنجاح إلى لوحة تحكم المطور الخاصة بمنصة سُفرة.`,
              details: [
                { label: "الحالة", value: "ناجحة (Authorized)" },
                { label: "السبب / الطريقة", value: "تطابق اسم المستخدم وكلمة المرور" },
                { label: "الحساب", value: cfg.username },
              ],
              telemetry,
            })
          );
        }
        return NextResponse.json({ ok: true });
      }

      const now = Date.now();
      const enteredUser = String(body.username || "").slice(0, 32);
      const failState = recordAdminIpFailure(telemetry.ip);
      const shouldEmail = Boolean(alertRecipient) && shouldSendFailedAlertForIp(telemetry.ip, cfg.lastFailedAlertAt);
      const nextLogs = pruneSecurityLogs([
        {
          id: `log-${now}`,
          type: "failed_login" as const,
          message: `محاولة دخول فاشلة باسم: "${enteredUser}" (${telemetry.ip})`,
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
      await insertSecurityEvent({
        id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: null,
        eventType: "admin_login_failed",
        details: `status=FAILED | enteredUser=${enteredUser || "unknown"} | failCount=${failState.count} | locked=${failState.locked} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      if (shouldEmail && alertRecipient) {
        await sendSecurityEmail(
          alertRecipient,
          "🚨 تحذير أمان: محاولة دخول غير مصرح بها | SofraOS",
          buildSecurityEmailHtml({
            badge: "تحذير أمني 🚨",
            badgeColor: "#fb7185",
            title: "محاولة دخول فاشلة إلى لوحة المطور",
            summary:
              "رصد نظام الحماية محاولة دخول غير مصرح بها بكلمة مرور خاطئة. يتم تطبيق حظر مؤقت بعد 5 محاولات وتهدئة التنبيهات المتكررة لنفس الـ IP لمدة 15 دقيقة.",
            details: [
              { label: "الحالة", value: failState.locked ? "فاشلة + حظر مؤقت (429)" : "فاشلة (401)" },
              { label: "السبب", value: "اسم المستخدم أو كلمة المرور غير صحيحة" },
              { label: "الاسم المُدخل", value: enteredUser || "غير معروف" },
              { label: "عدد المحاولات من نفس IP", value: String(failState.count) },
            ],
            telemetry,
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
        clearAdminIpFailures(telemetry.ip);
        return NextResponse.json({ ok: true });
      }
      const now = Date.now();
      const failState = recordAdminIpFailure(telemetry.ip);
      const shouldEmail = Boolean(alertRecipient) && shouldSendFailedAlertForIp(telemetry.ip, cfg.lastFailedAlertAt);
      const nextLogs = pruneSecurityLogs([
        {
          id: `log-${now}`,
          type: "failed_pin" as const,
          message: `محاولة إدخال PIN خاطئ لإعدادات المطور الآمن (${telemetry.ip})`,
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
      await insertSecurityEvent({
        id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: null,
        eventType: "admin_pin_failed",
        details: `status=FAILED_PIN | failCount=${failState.count} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      if (shouldEmail && alertRecipient) {
        await sendSecurityEmail(
          alertRecipient,
          "🚨 تحذير أمان: محاولة فتح إعدادات المطور بـ PIN خاطئ | SofraOS",
          buildSecurityEmailHtml({
            badge: "تنبيه PIN 🚨",
            badgeColor: "#fbbf24",
            title: "محاولة إدخال PIN خاطئ في إعدادات المطور",
            summary:
              "تم رصد محاولة لإدخال كود الـ PIN الخاطئ لقسم «إعدادات المطور والأمان».",
            details: [
              { label: "الحالة", value: "فاشلة (401)" },
              { label: "السبب", value: "كود الـ PIN غير صحيح" },
              { label: "القسم المستهدف", value: "إعدادات المطور والأمان" },
              { label: "عدد المحاولات من نفس IP", value: String(failState.count) },
            ],
            telemetry,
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
          summary: `أهلاً <b>${OWNER_NAME_EN}</b>، نظام تنبيهات الأمان مربوط بنجاح! ده نفس الشكل الاحترافي اللي هيوصلك فوراً عند أي دخول أو محاولة اختراق.`,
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
      const nextType = body.announcementType === "maintenance" ? "maintenance" : "feature";
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "broadcast",
        details: nextAnnouncement ? `بث عام (${nextType}): ${nextAnnouncement}` : "مسح البث العام",
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        platformAnnouncement: nextAnnouncement,
        announcementType: nextType,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true, platformAnnouncement: nextAnnouncement, announcementType: nextType });
    }

    if (body.action === "approve-billing" || body.action === "reject-billing") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const reqId = String(body.id || "").trim();
      const rejectReason = String(body.rejectReason || "").trim();
      const isApprove = body.action === "approve-billing";

      const tableRow = await fetchBillingRequestById(reqId);
      const billingList = [...(cfg.billingRequests || [])];
      const legacyIdx = billingList.findIndex((b) => b.id === reqId);

      const target: BillingRequest | null = tableRow
        ? { ...tableRow }
        : legacyIdx >= 0
          ? { ...billingList[legacyIdx], isLegacy: true }
          : null;

      if (!target) {
        return NextResponse.json({ error: "Billing request not found" }, { status: 404 });
      }
      if (target.status !== "pending") {
        return NextResponse.json({ error: "تم البت في هذا الطلب مسبقاً" }, { status: 409 });
      }

      const normalizedPlan = normalizePlanTier(target.targetPlan);
      const publicIdToDelete =
        target.screenshotPublicId ||
        extractCloudinaryPublicId(target.screenshotUrl || target.screenshotTempDataUrl);

      // 1. Commit decision cleanly first & purge stored screenshot URL / Base64
      if (tableRow) {
        const decided = await decideBillingRequestInTable({
          id: reqId,
          status: isApprove ? "approved" : "rejected",
          rejectReason: !isApprove && rejectReason ? rejectReason : null,
          reviewedBy: cfg.username,
        });
        if (!decided) {
          return NextResponse.json({ error: "تعذر حفظ قرار المراجعة" }, { status: 500 });
        }
      }

      if (legacyIdx >= 0) {
        const legacyUpdated: BillingRequest = {
          ...billingList[legacyIdx],
          targetPlan: normalizedPlan,
          status: isApprove ? "approved" : "rejected",
          reviewedBy: cfg.username,
          reviewedAt: Date.now(),
        };
        delete legacyUpdated.screenshotTempDataUrl;
        delete legacyUpdated.screenshotUrl;
        delete legacyUpdated.screenshotPublicId;
        if (!isApprove && rejectReason) legacyUpdated.rejectReason = rejectReason;
        billingList[legacyIdx] = legacyUpdated;
      }

      // 2. Best-effort Cloudinary cleanup after decision is committed (never fail/rollback decision)
      if (publicIdToDelete) {
        try {
          await deleteCloudinaryAsset(publicIdToDelete);
        } catch {
          // Best-effort cleanup only
        }
      }

      let updatedCoupons = cfg.coupons || [];
      if (isApprove && target.couponCode) {
        updatedCoupons = updatedCoupons.map((c) =>
          c.code.toUpperCase() === target.couponCode?.toUpperCase()
            ? { ...c, usedCount: (c.usedCount || 0) + 1 }
            : c
        );
      }

      if (isApprove) {
        const tenant = await fetchTenantState<TenantPersisted>(target.tenantSlug);
        if (tenant?.state?.restaurant) {
          const prevRest = tenant.state.restaurant;
          const base =
            prevRest.subscriptionEndsAt && prevRest.subscriptionEndsAt > Date.now()
              ? prevRest.subscriptionEndsAt
              : Date.now();
          const addDays = (target.months || 1) * 30;
          await upsertTenantState(target.tenantSlug, {
            ...tenant.state,
            restaurant: {
              ...prevRest,
              plan: normalizedPlan,
              isSuspended: false,
              subscriptionMonths: (prevRest.subscriptionMonths || 0) + (target.months || 1),
              subscriptionEndsAt: base + addDays * 86400000,
              directNotice: {
                message: `🎉 تم اعتماد تحويلك وتفعيل باقة ${formatPlanDisplayName(normalizedPlan, true)} لمدة ${target.months || 1} شهر بنجاح!`,
                createdAt: Date.now(),
              },
            },
          });
        }
      } else {
        const tenant = await fetchTenantState<TenantPersisted>(target.tenantSlug);
        if (tenant?.state?.restaurant) {
          await upsertTenantState(target.tenantSlug, {
            ...tenant.state,
            restaurant: {
              ...tenant.state.restaurant,
              directNotice: {
                message: `⚠️ تعذر اعتماد طلب الترقية (${target.txRef})${rejectReason ? `: ${rejectReason}` : ""}. يرجى التواصل مع الدعم.`,
                createdAt: Date.now(),
              },
            },
          });
        }
      }

      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: isApprove ? "approve_billing" : "reject_billing",
        targetSlug: target.tenantSlug,
        details: `${isApprove ? "اعتماد" : "رفض"} تحويل ${target.amountEgp} ج.م (${target.txRef}) — باقة ${formatPlanDisplayName(normalizedPlan)} — تم حذف صورة الإثبات`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        billingRequests: billingList,
        coupons: updatedCoupons,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-plans") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_plans",
        details: `تحديث حدود/أسعار الباقات (فترة السماح: ${body.graceDays ?? cfg.graceDays ?? 3} أيام)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        platformPlans: body.platformPlans || cfg.platformPlans || DEFAULT_PLATFORM_PLANS,
        graceDays: typeof body.graceDays === "number" ? Math.max(0, body.graceDays) : cfg.graceDays ?? 3,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-kill-switches") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "kill_switches",
        details: `تحديث مفاتيح الطوارئ (Kill Switch)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        killSwitches: { ...DEFAULT_KILL_SWITCHES, ...(body.killSwitches || {}) },
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-coupons") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_coupons",
        details: `تحديث كوبونات خصم المنصة (${Array.isArray(body.coupons) ? body.coupons.length : 0} كوبون)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        coupons: Array.isArray(body.coupons) ? body.coupons : cfg.coupons || [],
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-cms") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_cms",
        details: `تحديث محتوى الصفحة الرئيسية (Landing CMS)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        landingCms: { ...DEFAULT_LANDING_CMS, ...(body.landingCms || {}) },
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-affiliates") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        affiliates: Array.isArray(body.affiliates) ? body.affiliates : cfg.affiliates || [],
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "top-up-quota") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const slug = String(body.slug || "");
      const tenant = await fetchTenantState<TenantPersisted>(slug);
      if (!tenant?.state?.restaurant) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const monthKey = new Date().toISOString().slice(0, 7);
      const prevUsage = tenant.state.restaurant.usage || {
        monthKey,
        aiImagesUsed: 0,
        aiChatUsed: 0,
        otpUsed: 0,
      };
      const addImages = Number(body.addImages || 0);
      const addChat = Number(body.addChat || 0);
      const addOtp = Number(body.addOtp || 0);
      await upsertTenantState(slug, {
        ...tenant.state,
        restaurant: {
          ...tenant.state.restaurant,
          usage: {
            ...prevUsage,
            topUpAiImages: (prevUsage.topUpAiImages || 0) + addImages,
            topUpAiChat: (prevUsage.topUpAiChat || 0) + addChat,
            topUpOtp: (prevUsage.topUpOtp || 0) + addOtp,
          },
        },
      });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "top_up_quota",
        targetSlug: slug,
        details: `إضافة رصيد إضافي (+${addImages} صور AI / +${addChat} شات / +${addOtp} OTP)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "reply-ticket") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const tktId = String(body.id || "");
      const replyText = String(body.reply || "").trim();
      const tickets = (cfg.supportTickets || []).map((t) =>
        t.id === tktId
          ? { ...t, status: (body.close ? "closed" : "replied") as SupportTicket["status"], adminReply: replyText, repliedAt: Date.now() }
          : t
      );
      const targetTkt = tickets.find((t) => t.id === tktId);
      if (targetTkt && replyText) {
        const tenant = await fetchTenantState<TenantPersisted>(targetTkt.tenantSlug);
        if (tenant?.state?.restaurant) {
          await upsertTenantState(targetTkt.tenantSlug, {
            ...tenant.state,
            restaurant: {
              ...tenant.state.restaurant,
              directNotice: {
                message: `💬 رد الدعم الفني على «${targetTkt.subject}»: ${replyText}`,
                createdAt: Date.now(),
              },
            },
          });
        }
      }
      await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, supportTickets: tickets, updatedAt: Date.now() });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "send-direct-notice") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const slug = String(body.slug || "");
      const message = String(body.message || "").trim();
      if (!slug || !message) return NextResponse.json({ error: "Missing fields" }, { status: 400 });
      const tenant = await fetchTenantState<TenantPersisted>(slug);
      if (!tenant?.state?.restaurant) return NextResponse.json({ error: "Not found" }, { status: 404 });
      await upsertTenantState(slug, {
        ...tenant.state,
        restaurant: {
          ...tenant.state.restaurant,
          directNotice: { message, createdAt: Date.now() },
        },
      });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "direct_notice",
        targetSlug: slug,
        details: `إشعار مباشر للمطعم: ${message}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "soft-delete") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const slug = String(body.slug || "");
      if (!slug || slug === ADMIN_ROW_SLUG) return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
      const existing = await fetchTenantState<TenantPersisted>(slug);
      if (!existing?.state?.restaurant) return NextResponse.json({ error: "Not found" }, { status: 404 });

      const archiveItem: TenantArchiveEntry = {
        slug,
        nameAr: existing.state.restaurant.nameAr,
        plan: existing.state.restaurant.plan,
        state: existing.state as unknown as Record<string, unknown>,
        deletedAt: Date.now(),
        expiresAt: Date.now() + 30 * 86400000,
        deletedBy: cfg.username,
      };
      await deleteTenantState(slug);
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "soft_delete",
        targetSlug: slug,
        details: `أرشفة المطعم لمدة 30 يوماً: ${existing.state.restaurant.nameAr}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        archivedTenants: [archiveItem, ...(cfg.archivedTenants || []).filter((a) => a.slug !== slug)].slice(0, 50),
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "restore-tenant") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const slug = String(body.slug || "");
      const found = (cfg.archivedTenants || []).find((a) => a.slug === slug);
      if (!found) return NextResponse.json({ error: "Archive entry not found" }, { status: 404 });
      await upsertTenantState(slug, found.state);
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "restore_tenant",
        targetSlug: slug,
        details: `استرجاع المطعم من الأرشيف: ${found.nameAr}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        archivedTenants: (cfg.archivedTenants || []).filter((a) => a.slug !== slug),
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "hard-delete") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const slug = String(body.slug || "");
      const confirmName = String(body.confirmName || "").trim();
      const found = (cfg.archivedTenants || []).find((a) => a.slug === slug);
      if (!found) return NextResponse.json({ error: "Not in archive" }, { status: 404 });
      if (confirmName !== found.nameAr && confirmName !== slug) {
        return NextResponse.json({ error: "اسم التأكيد غير مطابق" }, { status: 400 });
      }
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "hard_delete",
        targetSlug: slug,
        details: `حذف نهائي من الأرشيف: ${found.nameAr}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        archivedTenants: (cfg.archivedTenants || []).filter((a) => a.slug !== slug),
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "run-lifecycle-sweep") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const grace = typeof cfg.graceDays === "number" ? cfg.graceDays : 3;
      const all = await fetchAllTenants<TenantPersisted>();
      let downgraded = 0;
      for (const r of all) {
        if (r.slug === ADMIN_ROW_SLUG || !r.state?.restaurant) continue;
        const life = evaluateSubscriptionLifecycle(r.state.restaurant, grace);
        if (life.isExpiredDowngraded && r.state.restaurant.plan !== "free") {
          // Zero-Data-Loss Downgrade: keep ALL menuItems, categories, tables, promos, settings intact!
          await upsertTenantState(r.slug, {
            ...r.state,
            restaurant: {
              ...r.state.restaurant,
              plan: "free",
              directNotice: {
                message:
                  "انتهت مدة الاشتراك وفترة السماح — تم تحويل الباقة مؤقتاً إلى Starter المجانية مع حفظ جميع أصنافك وبياناتك بالكامل. فور التجديد تعود كل المميزات تلقائياً.",
                createdAt: Date.now(),
              },
            },
          });
          downgraded++;
        }
      }
      return NextResponse.json({ ok: true, downgraded });
    }

    if (body.action === "log-impersonation") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "impersonate",
        targetSlug: String(body.slug || ""),
        details: `دخول وضع الدعم الفني (${body.targetScreen || "dashboard"}) لمطعم /${body.slug}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "test-ai-providers") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const aiProviders = await testAllAiProviders();
      return NextResponse.json({ ok: true, aiProviders });
    }

    if (body.action === "cleanup-db") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const stats = await runDatabaseMaintenance();
      return NextResponse.json({ ok: true, stats });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    await notifyOwnerError({
      errorKey: "admin_post_crash",
      area: "لوحة المطور (/api/admin)",
      message: "خطأ غير متوقع في معالجة طلب لوحة المطور",
      details: err instanceof Error ? err.message : String(err),
    });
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
