import crypto from "crypto";
import { NextResponse } from "next/server";
import { sendSofraEmail } from "@/lib/mailer";
import {
  DEV_WHATSAPP,
  INSTAPAY_NUMBER,
  OWNER_NAME_AR,
  OWNER_NAME_EN,
} from "@/lib/contacts";
import {
  clearBillingProofInTable,
  countRecentFailedAdminLogins,
  decideBillingRequestInTable,
  deleteTenantState,
  fetchAllTenants,
  fetchBillingRequestById,
  fetchTenantState,
  insertSecurityEvent,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  listBillingRequestsFromTable,
  listSecurityEvents,
  purgeStaleGpsPairs,
  undoBillingApprovalInTable,
  upsertTenantState,
} from "@/lib/supabaseRest";
import {
  createAdminSessionToken,
  hashPassword,
  verifyAdminSessionToken,
} from "@/lib/security";
import { deleteCloudinaryAsset, extractCloudinaryPublicId } from "@/lib/cloudinary";
import {
  bdiLtr,
  ClientGpsTelemetry,
  escapeHtml,
  extractRequestTelemetry,
  formatTelemetrySummaryText,
  renderTelemetryEmailBlockHtml,
  RequestTelemetry,
  wrapInlineLtrTokens,
} from "@/lib/requestTelemetry";
import { formatPlanDisplayName, normalizePlanTier, PlanTier, RestaurantConfig } from "@/lib/types";
import {
  AbuseLogEntry,
  AffiliateRep,
  AuditLogEntry,
  BillingRequest,
  BillingRequestMeta,
  DEFAULT_KILL_SWITCHES,
  DEFAULT_LANDING_CMS,
  DEFAULT_MOBILE_APP_CONFIG,
  DEFAULT_PLATFORM_PLANS,
  DEFAULT_VERSION_CONTROL,
  KillSwitches,
  LandingCmsConfig,
  MobileAppConfig,
  PlanApplyMode,
  PlatformBroadcast,
  PlatformCoupon,
  PlatformPlansMap,
  SupportTicket,
  TenantArchiveEntry,
  VersionControlConfig,
} from "@/lib/superAdminTypes";
import { evaluateSubscriptionLifecycle, getQuotaStatus } from "@/lib/planLifecycle";
import { notifyOwnerError } from "@/lib/errorAlert";
import { getAiRouterHealth, testAllAiProviders } from "@/lib/aiRouter";
import { publishRealtimeConfigEvent } from "@/lib/realtimeBus";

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
  broadcasts?: PlatformBroadcast[];
  graceDays?: number;
  platformPlans?: PlatformPlansMap;
  killSwitches?: KillSwitches;
  coupons?: PlatformCoupon[];
  billingRequests?: BillingRequest[];
  billingMeta?: Record<string, BillingRequestMeta>;
  billingProofRetentionDays?: number;
  supportTickets?: SupportTicket[];
  affiliates?: AffiliateRep[];
  auditLogs?: AuditLogEntry[];
  abuseLogs?: AbuseLogEntry[];
  archivedTenants?: TenantArchiveEntry[];
  deletedSlugs?: string[];
  landingCms?: LandingCmsConfig;
  landingCmsDraft?: LandingCmsConfig;
  landingCmsPrev?: LandingCmsConfig;
  versionControl?: VersionControlConfig;
  mobileAppConfig?: MobileAppConfig;
  ipUnlockCutoffs?: Record<string, number>;
  ownerOtp?: {
    codeHash: string;
    expiresAt: number;
    used: boolean;
    requestedAt: number;
  };
  usedUnlockNonces?: string[];
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
  updatedAt: number;
}

async function cleanupExpiredBillingProofs(
  cfg: AdminConfig,
  allRequests: BillingRequest[]
): Promise<{ cleanedCount: number; nextCfg: AdminConfig }> {
  const now = Date.now();
  const prevMeta = cfg.billingMeta || {};
  let nextMeta: Record<string, BillingRequestMeta> | null = null;
  let nextLegacy: BillingRequest[] | null = null;
  let cleanedCount = 0;

  for (const r of allRequests) {
    if (r.status === "pending") continue;
    const meta = prevMeta[r.id];
    const deleteAfterMs = meta?.proofDeleteAfterIso
      ? Date.parse(meta.proofDeleteAfterIso)
      : NaN;
    if (!Number.isFinite(deleteAfterMs) || deleteAfterMs > now) continue;

    const hasProof = Boolean(r.screenshotUrl || r.screenshotPublicId || r.screenshotTempDataUrl);
    if (hasProof) {
      const pubId =
        r.screenshotPublicId ||
        extractCloudinaryPublicId(r.screenshotUrl || r.screenshotTempDataUrl);
      if (pubId) {
        try {
          await deleteCloudinaryAsset(pubId);
        } catch {
          // best-effort cleanup
        }
      }
      if (!r.isLegacy) {
        await clearBillingProofInTable(r.id);
      } else {
        if (!nextLegacy) nextLegacy = [...(cfg.billingRequests || [])];
        const idx = nextLegacy.findIndex((x) => x.id === r.id);
        if (idx >= 0) {
          const item = { ...nextLegacy[idx] };
          delete item.screenshotTempDataUrl;
          delete item.screenshotUrl;
          delete item.screenshotPublicId;
          nextLegacy[idx] = item;
        }
      }
    }

    if (!nextMeta) nextMeta = { ...prevMeta };
    nextMeta[r.id] = {
      ...(nextMeta[r.id] || {}),
      proofDeleteAfterIso: null,
      proofCleanedAt: now,
    };
    cleanedCount += 1;
  }

  if (cleanedCount === 0) {
    return { cleanedCount: 0, nextCfg: cfg };
  }

  const nextCfg: AdminConfig = {
    ...cfg,
    ...(nextLegacy ? { billingRequests: nextLegacy } : {}),
    ...(nextMeta ? { billingMeta: nextMeta } : {}),
    updatedAt: now,
  };
  await upsertTenantState(ADMIN_ROW_SLUG, nextCfg);
  return { cleanedCount, nextCfg };
}

const LOG_RETENTION_MS = 48 * 3600000;
const ADMIN_FAIL_WINDOW_MS = 5 * 60 * 1000;
const ADMIN_LOCKOUT_MS = 5 * 60 * 1000;
const ADMIN_MAX_FAILS = 5;
const FAILED_ALERT_DEDUP_MS = 15 * 60 * 1000;
const OWNER_OTP_TTL_MS = 5 * 60 * 1000;
const OWNER_OTP_COOLDOWN_MS = 45 * 1000;
const UNLOCK_TOKEN_TTL_MS = 45 * 60 * 1000;

function getUnlockSigningSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "SOFRA-UNLOCK-2026"
  );
}

function createSignedUnlockToken(ip: string): string {
  const payload = {
    ip,
    exp: Date.now() + UNLOCK_TOKEN_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getUnlockSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySignedUnlockToken(
  token: string
): { valid: true; ip: string; nonce: string } | { valid: false; reason: string } {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 2) return { valid: false, reason: "invalid_format" };
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getUnlockSigningSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: "invalid_signature" };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      ip?: string;
      exp?: number;
      nonce?: string;
    };
    if (!parsed?.ip || !parsed?.exp || !parsed?.nonce) {
      return { valid: false, reason: "malformed_payload" };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, reason: "expired" };
    }
    return { valid: true, ip: parsed.ip, nonce: parsed.nonce };
  } catch {
    return { valid: false, reason: "decode_error" };
  }
}

function hashOwnerOtp(code: string): string {
  return crypto
    .createHash("sha256")
    .update(`${code.trim()}:${getUnlockSigningSecret()}`)
    .digest("hex");
}

interface IpRateEntry {
  count: number;
  firstFailAt: number;
  lockedUntil: number;
}

const adminIpFailures = new Map<string, IpRateEntry>();
const adminIpAlertCooldown = new Map<string, number>();

async function checkAdminIpLockout(
  ip: string,
  cfg?: AdminConfig
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const unlockCutoff = cfg?.ipUnlockCutoffs?.[ip] || 0;
  const entry = adminIpFailures.get(ip);
  if (entry) {
    if (unlockCutoff > entry.firstFailAt && unlockCutoff >= now - ADMIN_FAIL_WINDOW_MS) {
      adminIpFailures.delete(ip);
    } else if (entry.lockedUntil > now) {
      return { locked: true, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
    } else if (now - entry.firstFailAt > ADMIN_FAIL_WINDOW_MS) {
      adminIpFailures.delete(ip);
    }
  }
  const effectiveWindowMs =
    unlockCutoff > 0 && now - unlockCutoff < ADMIN_FAIL_WINDOW_MS
      ? Math.max(1000, now - unlockCutoff)
      : ADMIN_FAIL_WINDOW_MS;
  const dbFails = await countRecentFailedAdminLogins(ip, effectiveWindowMs);
  if (dbFails >= ADMIN_MAX_FAILS) {
    return { locked: true, retryAfterSec: Math.ceil(ADMIN_LOCKOUT_MS / 1000) };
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

function parseClientGps(raw: unknown): ClientGpsTelemetry | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  const accuracyMeters = Number(obj.accuracyMeters);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(accuracyMeters) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    accuracyMeters < 0
  ) {
    return null;
  }
  const capturedAtIso =
    typeof obj.capturedAtIso === "string" && obj.capturedAtIso.trim()
      ? obj.capturedAtIso.trim().slice(0, 40)
      : undefined;
  return { lat, lng, accuracyMeters, capturedAtIso };
}

function formatGpsAuditText(gps: ClientGpsTelemetry | null): string {
  if (!gps) return "";
  return ` | clientGps=${gps.lat.toFixed(5)},${gps.lng.toFixed(5)}±${Math.round(gps.accuracyMeters)}m`;
}

function buildSecurityEmailHtml(opts: {
  badge: string;
  badgeColor: string;
  title: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
  telemetry?: RequestTelemetry;
  clientGps?: ClientGpsTelemetry | null;
  summaryCards?: { status: string; username: string; attempts: string };
  isTest?: boolean;
  actionUrl?: string;
  actionLabel?: string;
}) {
  const rowsHtml = opts.details
    .map(
      (d) => `
      <tr>
        <td style="padding:9px 12px;border-bottom:1px solid #1f2430;color:#9ca3af;font-size:12px;font-weight:700;width:36%;vertical-align:top;">${wrapInlineLtrTokens(d.label)}</td>
        <td style="padding:9px 12px;border-bottom:1px solid #1f2430;color:#ffffff;font-size:12px;font-weight:700;font-family:monospace,sans-serif;word-break:break-word;">${wrapInlineLtrTokens(d.value)}</td>
      </tr>`
    )
    .join("");

  const summaryCardsHtml = opts.summaryCards
    ? `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;border-collapse:separate;border-spacing:6px 0;">
        <tr>
          <td width="34%" style="padding:10px 8px;border-radius:10px;border:1px solid #1f2430;background:#07090e;text-align:center;vertical-align:top;">
            <div style="font-size:10px;color:#9ca3af;font-weight:700;margin-bottom:4px;">الحالة</div>
            <div style="font-size:11px;color:#ffffff;font-weight:900;word-break:break-word;">${wrapInlineLtrTokens(opts.summaryCards.status)}</div>
          </td>
          <td width="36%" style="padding:10px 8px;border-radius:10px;border:1px solid #1f2430;background:#07090e;text-align:center;vertical-align:top;">
            <div style="font-size:10px;color:#9ca3af;font-weight:700;margin-bottom:4px;">الحساب</div>
            <div style="font-size:11px;color:#fbbf24;font-weight:900;font-family:monospace,sans-serif;word-break:break-all;">${bdiLtr(opts.summaryCards.username)}</div>
          </td>
          <td width="30%" style="padding:10px 8px;border-radius:10px;border:1px solid #1f2430;background:#07090e;text-align:center;vertical-align:top;">
            <div style="font-size:10px;color:#9ca3af;font-weight:700;margin-bottom:4px;">المحاولات</div>
            <div style="font-size:12px;color:#38bdf8;font-weight:900;font-family:monospace,sans-serif;">${bdiLtr(opts.summaryCards.attempts)}</div>
          </td>
        </tr>
      </table>`
    : "";

  const testBanner = opts.isTest
    ? `<div style="margin-bottom:16px;padding:12px 14px;border-radius:10px;background:#1e293b;border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:700;text-align:center;">
        🧪 تنبيه: هذه <u>رسالة تجريبية (${bdiLtr("Test")})</u> لمعاينة شكل إشعارات الأمان الحقيقية التي ستصلك تلقائياً.
       </div>`
    : "";

  const telemetryBlock = opts.telemetry
    ? renderTelemetryEmailBlockHtml(opts.telemetry, opts.clientGps)
    : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:16px;background-color:#05070b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#f4f4f5;">
  <div style="max-width:600px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272a;background-color:#0b0e15;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
    <div style="padding:20px 22px;background:linear-gradient(135deg,#18130a 0%,#0b0e15 65%);border-bottom:1px solid #27272a;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="text-align:right;vertical-align:middle;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${escapeHtml(opts.badgeColor)};color:#09090b;font-size:11px;font-weight:900;">
              ${wrapInlineLtrTokens(opts.badge)}
            </span>
            <h1 style="margin:10px 0 4px;font-size:18px;font-weight:900;color:#ffffff;line-height:1.4;">${wrapInlineLtrTokens(opts.title)}</h1>
            <p style="margin:0;font-size:12px;color:#fbbf24;font-weight:700;">${bdiLtr("SofraOS")} • مركز أمان لوحة تحكم المطور</p>
          </td>
          <td style="width:56px;text-align:left;vertical-align:top;padding-right:12px;">
            <img src="https://sofra-os-mi.vercel.app/icons/icon-192.png" alt="SofraOS" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:12px;border:1px solid rgba(251,191,36,0.35);background:#09090b;" />
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:20px;">
      ${testBanner}
      <p style="margin:0 0 16px;font-size:13px;line-height:1.75;color:#e4e4e7;">
        ${wrapInlineLtrTokens(opts.summary)}
      </p>

      ${summaryCardsHtml}

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:12px;overflow:hidden;border:1px solid #1f2430;background-color:#07090e;margin-bottom:12px;">
        ${rowsHtml}
      </table>

      ${telemetryBlock}

      ${
        opts.actionUrl && opts.actionLabel
          ? `<div style="text-align:center;margin-top:16px;">
        <a href="${escapeHtml(opts.actionUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:linear-gradient(90deg,#10b981,#34d399);color:#052e16;font-size:13px;font-weight:900;text-decoration:none;">
          ${escapeHtml(opts.actionLabel)}
        </a>
      </div>`
          : ""
      }

      <div style="text-align:center;margin-top:18px;">
        <a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;padding:12px 24px;border-radius:12px;background:linear-gradient(90deg,#fbbf24,#f59e0b);color:#09090b;font-size:13px;font-weight:900;text-decoration:none;">
          فتح لوحة تحكم المطور ←
        </a>
      </div>
    </div>

    <div style="padding:14px 20px;border-top:1px solid #1f2430;background-color:#07090e;text-align:center;font-size:11px;color:#71717a;">
      © 2026 ${bdiLtr("SofraOS Security")} • رسالة تلقائية مشفرة لحساب المالك ${bdiLtr(OWNER_NAME_EN)}
    </div>
  </div>
</body>
</html>`;
}

async function sendSecurityEmail(to: string, subject: string, html: string) {
  try {
    const ok = await sendSofraEmail({
      to,
      subject,
      html,
      senderName: "SofraOS Security | سُفرة",
    });
    if (!ok) {
      const domain = to.includes("@") ? to.split("@")[1] : "unknown";
      console.error("[AdminSecurityEmail] All email providers failed", { subject, toDomain: domain });
    }
    return ok;
  } catch (err) {
    console.error("[AdminSecurityEmail] Unexpected throw:", err instanceof Error ? err.message : "unknown");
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
    alertEmail: (
      process.env.OWNER_ALERT_EMAIL ||
      process.env.ADMIN_OWNER_EMAIL ||
      process.env.GMAIL_USER ||
      ""
    ).trim(),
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
  const cfg = await getAdminConfig();
  if (verifyAdminSessionToken(req.headers.get("cookie"), cfg.username)) {
    return true;
  }
  const user = req.headers.get("x-admin-user") || "";
  const pass = req.headers.get("x-admin-pass") || "";
  return Boolean(user && pass && user === cfg.username && pass === cfg.password);
}

function attachAdminCookie(res: NextResponse, username: string) {
  const token = createAdminSessionToken(username);
  res.cookies.set("sofra_admin_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
}

export async function GET(req: Request) {
  const unlockToken = new URL(req.url).searchParams.get("unlock");
  if (unlockToken) {
    const verified = verifySignedUnlockToken(unlockToken);
    if (!verified.valid) {
      return new NextResponse(
        `<!DOCTYPE html><html lang="ar" dir="rtl"><body style="background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:440px;background:#0f121a;border:1px solid #f43f5e;border-radius:18px;padding:24px;text-align:center;"><h2 style="color:#fb7185;margin:0 0 10px;">رابط فك القفل غير صالح أو منتهي</h2><p style="color:#a1a1aa;font-size:13px;line-height:1.7;">انتهت صلاحية الرابط أو تم استخدامه مسبقاً. يمكنك استخدام الدخول بحساب Google أو كود البريد (OTP).</p><a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;margin-top:14px;padding:10px 20px;border-radius:10px;background:#fbbf24;color:#09090b;font-weight:bold;text-decoration:none;font-size:13px;">العودة إلى لوحة المطور</a></div></body></html>`,
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    const cfg = await getAdminConfig();
    const usedNonces = cfg.usedUnlockNonces || [];
    if (usedNonces.includes(verified.nonce)) {
      return new NextResponse(
        `<!DOCTYPE html><html lang="ar" dir="rtl"><body style="background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:440px;background:#0f121a;border:1px solid #f59e0b;border-radius:18px;padding:24px;text-align:center;"><h2 style="color:#fbbf24;margin:0 0 10px;">تم استخدام هذا الرابط مسبقاً</h2><p style="color:#a1a1aa;font-size:13px;">الحظر مرفوع بالفعل — يمكنك تسجيل الدخول الآن.</p><a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;margin-top:14px;padding:10px 20px;border-radius:10px;background:#10b981;color:#052e16;font-weight:bold;text-decoration:none;font-size:13px;">فتح لوحة المطور</a></div></body></html>`,
        { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    const now = Date.now();
    clearAdminIpFailures(verified.ip);
    const nextCutoffs = { ...(cfg.ipUnlockCutoffs || {}), [verified.ip]: now };
    await upsertTenantState(ADMIN_ROW_SLUG, {
      ...cfg,
      ipUnlockCutoffs: nextCutoffs,
      usedUnlockNonces: [verified.nonce, ...usedNonces].slice(0, 40),
      updatedAt: now,
    });
    await insertSecurityEvent({
      id: `sec-unlock-${now}-${Math.floor(Math.random() * 999)}`,
      tenantSlug: null,
      eventType: "admin_lockout_unlocked",
      details: `ip=${verified.ip} | method=signed_email_link`,
      createdAt: now,
    });
    return new NextResponse(
      `<!DOCTYPE html><html lang="ar" dir="rtl"><body style="background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:440px;background:#0f121a;border:1px solid #10b981;border-radius:18px;padding:24px;text-align:center;"><h2 style="color:#34d399;margin:0 0 10px;">تم فك القفل بنجاح</h2><p style="color:#d4d4d8;font-size:13px;line-height:1.7;">تم رفع الحظر المؤقت عن عنوانك ويمكنك الآن تسجيل الدخول إلى لوحة المطور فوراً.</p><a href="https://sofra-os-mi.vercel.app/admin" style="display:inline-block;margin-top:14px;padding:12px 24px;border-radius:12px;background:#10b981;color:#052e16;font-weight:900;text-decoration:none;font-size:13px;">تسجيل الدخول الآن ←</a></div></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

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
        loginMethod:
          r.state.restaurant.loginMethod ||
          (r.state.restaurant.ownerPassword ? "email" : "google"),
        mustChangePassword: Boolean(r.state.restaurant.mustChangePassword),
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
  let rawBillingRequests = [...tableBillingRequests, ...legacyBillingRequests]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 100);

  let activeCfg = cfg;
  try {
    const cleanupRes = await cleanupExpiredBillingProofs(cfg, rawBillingRequests);
    if (cleanupRes.cleanedCount > 0) {
      activeCfg = cleanupRes.nextCfg;
      rawBillingRequests = rawBillingRequests.map((b) =>
        activeCfg.billingMeta?.[b.id]?.proofCleanedAt
          ? { ...b, screenshotUrl: undefined, screenshotPublicId: undefined, screenshotTempDataUrl: undefined }
          : b
      );
    }
  } catch {
    // best-effort opportunistic cleanup
  }

  const billingMeta = activeCfg.billingMeta || {};
  const billingRequests = rawBillingRequests.map((b) => {
    const m = billingMeta[b.id];
    return {
      ...b,
      archived: Boolean(m?.archived),
      archivedAt: m?.archivedAt,
      proofDeleteAfterIso: m?.proofDeleteAfterIso ?? null,
      proofCleanedAt: m?.proofCleanedAt ?? null,
      hasPreApprovalSnapshot: Boolean(m?.preApprovalSnapshot),
      undoneAt: m?.undoneAt,
    };
  });

  const totalRevenueApproved = billingRequests
    .filter((b) => b.status === "approved" && !b.archived)
    .reduce((s, b) => s + (b.amountEgp || 0), 0);

  const approvedPaidBySlug = new Map<string, { count: number; totalEgp: number }>();
  for (const b of billingRequests) {
    if (b.status === "approved" && !b.archived && b.tenantSlug && b.tenantSlug !== "nile-grill" && (b.amountEgp || 0) > 0) {
      const slugKey = b.tenantSlug.toLowerCase();
      const prev = approvedPaidBySlug.get(slugKey) || { count: 0, totalEgp: 0 };
      approvedPaidBySlug.set(slugKey, {
        count: prev.count + 1,
        totalEgp: prev.totalEgp + (b.amountEgp || 0),
      });
    }
  }

  const affiliatesWithStats: AffiliateRep[] = (activeCfg.affiliates || []).map((rep) => {
    const slugs = Array.isArray(rep.referredSlugs) ? rep.referredSlugs : [];
    let approvedConversions = 0;
    let totalPaidEgp = 0;
    for (const s of slugs) {
      const stat = approvedPaidBySlug.get(s.toLowerCase());
      if (stat) {
        approvedConversions += stat.count;
        totalPaidEgp += stat.totalEgp;
      }
    }
    const earnedCommissionEgp = Math.round(totalPaidEgp * ((rep.commissionPercent || 0) / 100));
    return {
      ...rep,
      payoutStatus: rep.payoutStatus || "pending",
      approvedConversions,
      earnedCommissionEgp,
    };
  });

  const planWeight = { business: 3, growth: 2, free: 1 };
  const supportTickets = [...(activeCfg.supportTickets || [])].sort(
    (a, b) => (planWeight[b.plan] || 1) - (planWeight[a.plan] || 1) || b.createdAt - a.createdAt
  );

  const nowTs = Date.now();
  const archivedTenants = (activeCfg.archivedTenants || []).filter((a) => a.expiresAt > nowTs);
  const activeBroadcasts = (activeCfg.broadcasts || []).filter((b) => {
    if (!b || !b.message?.trim()) return false;
    if (!b.expiresAtIso) return true;
    const exp = Date.parse(b.expiresAtIso);
    return Number.isFinite(exp) && exp > nowTs;
  });
  const securityEvents = await listSecurityEvents({ limit: 150 });

  return NextResponse.json({
    restaurants,
    finance: {
      mrr,
      totalRevenueApproved,
      pendingBillingCount: billingRequests.filter((b) => b.status === "pending" && !b.archived).length,
      expiringSoonCount: restaurants.filter((r) => r.lifecycle.expiringSoon && !r.lifecycle.inGracePeriod).length,
      inGraceCount: restaurants.filter((r) => r.lifecycle.inGracePeriod).length,
    },
    billingRequests,
    coupons: activeCfg.coupons || [],
    supportTickets,
    affiliates: affiliatesWithStats,
    auditLogs: (activeCfg.auditLogs || []).slice(0, 80),
    abuseLogs: (activeCfg.abuseLogs || []).slice(0, 60),
    securityEvents,
    archivedTenants,
    broadcasts: activeBroadcasts,
    platformPlans,
    killSwitches,
    graceDays,
    versionControl: {
      ...DEFAULT_VERSION_CONTROL,
      ...(activeCfg.versionControl || {}),
    },
    mobileAppConfig: {
      ...DEFAULT_MOBILE_APP_CONFIG,
      ...(activeCfg.mobileAppConfig || {}),
    },
    landingCms: { ...DEFAULT_LANDING_CMS, ...(activeCfg.landingCms || {}) },
    landingCmsDraft: {
      ...DEFAULT_LANDING_CMS,
      ...(activeCfg.landingCmsDraft || activeCfg.landingCms || {}),
    },
    hasLandingRollback: Boolean(activeCfg.landingCmsPrev),
    adminSettings: {
      username: activeCfg.username,
      ownerAvatarUrl: activeCfg.ownerAvatarUrl || "",
      gpsLockEnabled: activeCfg.gpsLockEnabled,
      recoveryLat: activeCfg.recoveryLat,
      recoveryLng: activeCfg.recoveryLng,
      recoveryRadiusMeters: activeCfg.recoveryRadiusMeters,
      alertEmail: activeCfg.alertEmail || "",
      notifyOnLogin: Boolean(activeCfg.notifyOnLogin),
      hasCustomPin: Boolean(activeCfg.settingsPin && activeCfg.settingsPin !== "1024"),
      securityLogs: pruneSecurityLogs(activeCfg.securityLogs),
      paymentNumber: activeCfg.paymentNumber || INSTAPAY_NUMBER,
      walletNumber: activeCfg.walletNumber || DEV_WHATSAPP,
      instapayHandle: activeCfg.instapayHandle || "",
      paymentName: activeCfg.paymentName || OWNER_NAME_AR,
      allowRegistrations: activeCfg.allowRegistrations !== false,
      platformAnnouncement: activeCfg.platformAnnouncement || "",
      announcementType: activeCfg.announcementType || "feature",
      billingProofRetentionDays:
        typeof activeCfg.billingProofRetentionDays === "number"
          ? activeCfg.billingProofRetentionDays
          : 7,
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
    const alertRecipient = (
      cfg.alertEmail ||
      process.env.OWNER_ALERT_EMAIL ||
      process.env.ADMIN_OWNER_EMAIL ||
      process.env.GMAIL_USER ||
      ""
    ).trim();

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set("sofra_admin_session", "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
      });
      return res;
    }

    if (
      body.action === "google-login" ||
      body.action === "login" ||
      body.action === "verify-pin"
    ) {
      const lockState = await checkAdminIpLockout(telemetry.ip, cfg);
      if (lockState.locked) {
        const lockedGps = parseClientGps(body.clientGps);
        const now = Date.now();
        const unlockUrl = `https://sofra-os-mi.vercel.app/api/admin?unlock=${encodeURIComponent(
          createSignedUnlockToken(telemetry.ip)
        )}`;
        await insertSecurityEvent({
          id: `sec-lock-${now}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_login_locked",
          details: `action=${String(body.action)} | status=429_LOCKED | retryAfter=${lockState.retryAfterSec}s${formatGpsAuditText(lockedGps)} | ${formatTelemetrySummaryText(telemetry)}`,
          createdAt: now,
        });
        if (alertRecipient && shouldSendFailedAlertForIp(telemetry.ip, cfg.lastFailedAlertAt)) {
          await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, lastFailedAlertAt: now });
          await sendSecurityEmail(
            alertRecipient,
            "حظر مؤقت (429): محاولات دخول متكررة | SofraOS",
            buildSecurityEmailHtml({
              badge: "حظر مؤقت • 429 LOCKED",
              badgeColor: "#f43f5e",
              title: "تم حظر محاولات دخول متكررة مؤقتاً",
              summary: "رصد نظام الحماية محاولة دخول أثناء فترة الحظر المؤقت (429) بعد تجاوز الحد المسموح. يمكنك فك القفل فوراً عبر الرابط أدناه.",
              summaryCards: {
                status: "محظورة (429)",
                username: String(body.username || "unknown").slice(0, 32),
                attempts: "5+",
              },
              details: [
                { label: "الحالة", value: "محظورة مؤقتاً (429)" },
                { label: "الإجراء", value: String(body.action) },
                { label: "مدة الحظر المتبقية", value: `${Math.ceil(lockState.retryAfterSec / 60)} دقيقة` },
              ],
              telemetry,
              clientGps: lockedGps,
              actionUrl: unlockUrl,
              actionLabel: "فك القفل فوراً (رابط صالح لمرة واحدة)",
            })
          );
        }
        return NextResponse.json(
          {
            ok: false,
            locked: true,
            retryAfterSec: lockState.retryAfterSec,
            error: `تم إيقاف محاولات الدخول مؤقتاً لمدة ${Math.ceil(lockState.retryAfterSec / 60)} دقائق بسبب تكرار المحاولات الفاشلة.`,
          },
          { status: 429, headers: { "Retry-After": String(lockState.retryAfterSec) } }
        );
      }
    }

    if (body.action === "google-login") {
      const clientGps = parseClientGps(body.clientGps);
      if (!clientGps) {
        return NextResponse.json(
          { ok: false, error: "يجب تفعيل وتوثيق الموقع الجغرافي (GPS) للمتابعة" },
          { status: 400 }
        );
      }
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
      const supaUser = (await userRes.json()) as {
        email?: string;
        email_confirmed_at?: string | null;
        user_metadata?: { email_verified?: boolean };
      };
      const verifiedEmail = (supaUser.email || "").trim().toLowerCase();
      const isEmailVerified =
        supaUser.user_metadata?.email_verified === true ||
        Boolean(supaUser.email_confirmed_at);
      const configuredOwnerEmail = (process.env.ADMIN_OWNER_EMAIL || "").trim().toLowerCase();
      if (!configuredOwnerEmail) {
        return NextResponse.json(
          { ok: false, error: "خدمة دخول المالك عبر Google غير مهيأة (ADMIN_OWNER_EMAIL غير مضبوط)" },
          { status: 503 }
        );
      }

      if (!verifiedEmail || !isEmailVerified || verifiedEmail !== configuredOwnerEmail) {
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
          details: `status=FAILED_UNAUTHORIZED_GOOGLE | email=${verifiedEmail || "unknown"} | failCount=${failState.count}${formatGpsAuditText(clientGps)} | ${formatTelemetrySummaryText(telemetry)}`,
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
              summaryCards: {
                status: "مرفوضة (403)",
                username: verifiedEmail || "unknown",
                attempts: String(failState.count),
              },
              details: [
                { label: "الحالة", value: "فاشلة / مرفوضة (403)" },
                { label: "السبب", value: "حساب Google غير مدرج في قائمة المالك" },
                { label: "الحساب المستخدم", value: verifiedEmail || "غير معروف" },
                { label: "عدد المحاولات من نفس IP", value: String(failState.count) },
              ],
              telemetry,
              clientGps,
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
      const nextCutoffs = { ...(cfg.ipUnlockCutoffs || {}), [telemetry.ip]: now };
      const nextLogs = pruneSecurityLogs([
        ...(cfg.securityLogs || []),
        {
          id: `sec-${now}`,
          type: "login",
          createdAt: now,
          message: `دخول المطور بنجاح عبر Google (${verifiedEmail}) • ${telemetry.ip}`,
        },
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        ipUnlockCutoffs: nextCutoffs,
        securityLogs: nextLogs,
        updatedAt: now,
      });
      await insertSecurityEvent({
        id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: null,
        eventType: "admin_google_login_success",
        details: `status=SUCCESS_GOOGLE | email=${verifiedEmail}${formatGpsAuditText(clientGps)} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      if (cfg.notifyOnLogin !== false && alertRecipient) {
        await sendSecurityEmail(
          alertRecipient,
          "🔓 تم تسجيل الدخول عبر Google — لوحة تحكم المطور | SofraOS",
          buildSecurityEmailHtml({
            badge: "دخول موثق • GOOGLE OWNER",
            badgeColor: "#10b981",
            title: "تم تسجيل الدخول للوحة المطور بحساب Google المالك",
            summary: `أهلاً ${OWNER_NAME_EN}، تم الدخول بنجاح إلى لوحة تحكم المطور عبر حسابك الموثق (${verifiedEmail}).`,
            summaryCards: {
              status: "ناجحة (200)",
              username: verifiedEmail,
              attempts: "1",
            },
            details: [
              { label: "الحالة", value: "ناجحة (Authorized via Google)" },
              { label: "السبب / الطريقة", value: "Google OAuth Owner Verification" },
              { label: "الحساب", value: verifiedEmail },
            ],
            telemetry,
            clientGps,
          })
        );
      }
      const res = NextResponse.json({ ok: true, username: cfg.username });
      attachAdminCookie(res, cfg.username);
      return res;
    }

    if (body.action === "login") {
      const clientGps = parseClientGps(body.clientGps);
      if (!clientGps) {
        await insertSecurityEvent({
          id: `sec-nogps-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_login_missing_gps",
          details: `status=400_MISSING_GPS | enteredUser=${String(body.username || "").slice(0, 32)} | ${formatTelemetrySummaryText(telemetry)}`,
        });
        return NextResponse.json(
          { ok: false, error: "يجب تفعيل وتوثيق الموقع الجغرافي (GPS) للمتابعة" },
          { status: 400 }
        );
      }
      const enteredUserTrimmed = String(body.username || "").trim();
      const cfgUserTrimmed = String(cfg.username || "").trim();
      const rawEnteredPass = String(body.password || "");
      const cfgPass = String(cfg.password || "");
      const passwordMatches =
        rawEnteredPass === cfgPass ||
        (rawEnteredPass.trim().length > 0 && rawEnteredPass.trim() === cfgPass.trim());
      if (enteredUserTrimmed === cfgUserTrimmed && passwordMatches) {
        const now = Date.now();
        clearAdminIpFailures(telemetry.ip);
        const nextCutoffs = { ...(cfg.ipUnlockCutoffs || {}), [telemetry.ip]: now };
        const nextLogs = pruneSecurityLogs([
          {
            id: `log-${now}`,
            type: "login" as const,
            message: `تم تسجيل دخول المالك بنجاح إلى لوحة المطور (${telemetry.ip})`,
            createdAt: now,
          },
          ...(cfg.securityLogs || []),
        ]);
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...cfg,
          ipUnlockCutoffs: nextCutoffs,
          securityLogs: nextLogs,
          updatedAt: now,
        });
        await insertSecurityEvent({
          id: `sec-${now}-${Math.floor(Math.random() * 999)}`,
          tenantSlug: null,
          eventType: "admin_login_success",
          details: `status=SUCCESS | username=${cfg.username}${formatGpsAuditText(clientGps)} | ${formatTelemetrySummaryText(telemetry)}`,
          createdAt: now,
        });
        if (cfg.notifyOnLogin !== false && alertRecipient) {
          await sendSecurityEmail(
            alertRecipient,
            "🔔 تنبيه دخول — لوحة تحكم المطور | SofraOS",
            buildSecurityEmailHtml({
              badge: "دخول ناجح ✓",
              badgeColor: "#34d399",
              title: "تم تسجيل الدخول إلى لوحة تحكم المطور",
              summary: `أهلاً ${OWNER_NAME_EN}، نُعلمك أنه تم تسجيل الدخول بنجاح إلى لوحة تحكم المطور الخاصة بمنصة سُفرة.`,
              summaryCards: {
                status: "ناجحة (200)",
                username: cfg.username,
                attempts: "1",
              },
              details: [
                { label: "الحالة", value: "ناجحة (Authorized)" },
                { label: "السبب / الطريقة", value: "تطابق اسم المستخدم وكلمة المرور" },
                { label: "الحساب", value: cfg.username },
              ],
              telemetry,
              clientGps,
            })
          );
        }
        const res = NextResponse.json({ ok: true, username: cfg.username });
        attachAdminCookie(res, cfg.username);
        return res;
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
        details: `status=FAILED | enteredUser=${enteredUser || "unknown"} | failCount=${failState.count} | locked=${failState.locked}${formatGpsAuditText(clientGps)} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      if (shouldEmail && alertRecipient) {
        const unlockUrl = failState.locked
          ? `https://sofra-os-mi.vercel.app/api/admin?unlock=${encodeURIComponent(
              createSignedUnlockToken(telemetry.ip)
            )}`
          : undefined;
        await sendSecurityEmail(
          alertRecipient,
          "تحذير أمان: محاولة دخول غير مصرح بها | SofraOS",
          buildSecurityEmailHtml({
            badge: "تحذير أمني",
            badgeColor: "#fb7185",
            title: "محاولة دخول فاشلة إلى لوحة المطور",
            summary:
              "رصد نظام الحماية محاولة دخول غير مصرح بها بكلمة مرور خاطئة. يتم تطبيق حظر مؤقت لمدة 5 دقائق بعد 5 محاولات وتهدئة التنبيهات المتكررة لنفس الـ IP.",
            summaryCards: {
              status: failState.locked ? "محظورة (429)" : "فاشلة (401)",
              username: enteredUser || "unknown",
              attempts: String(failState.count),
            },
            details: [
              { label: "الحالة", value: failState.locked ? "فاشلة + حظر مؤقت (429)" : "فاشلة (401)" },
              { label: "السبب", value: "اسم المستخدم أو كلمة المرور غير صحيحة" },
              { label: "الاسم المُدخل", value: enteredUser || "غير معروف" },
              { label: "عدد المحاولات من نفس IP", value: String(failState.count) },
            ],
            telemetry,
            clientGps,
            actionUrl: unlockUrl,
            actionLabel: unlockUrl ? "فك القفل فوراً (رابط صالح لمرة واحدة)" : undefined,
          })
        );
      }
      return NextResponse.json(
        {
          ok: false,
          locked: failState.locked,
          retryAfterSec: failState.retryAfterSec,
          error: failState.locked
            ? `تم قفل المحاولات مؤقتاً لمدة ${Math.ceil(failState.retryAfterSec / 60)} دقائق. يمكنك الدخول عبر Email OTP أو Google أو فك القفل من الإيميل.`
            : "اسم المستخدم أو كلمة المرور غير صحيحة",
        },
        {
          status: failState.locked ? 429 : 401,
          ...(failState.locked ? { headers: { "Retry-After": String(failState.retryAfterSec) } } : {}),
        }
      );
    }

    if (body.action === "request-owner-otp") {
      const clientGps = parseClientGps(body.clientGps);
      if (!clientGps) {
        return NextResponse.json(
          { ok: false, error: "يجب تفعيل وتوثيق الموقع الجغرافي (GPS) للمتابعة" },
          { status: 400 }
        );
      }
      const recipient = (
        process.env.OWNER_ALERT_EMAIL ||
        process.env.ADMIN_OWNER_EMAIL ||
        process.env.GMAIL_USER ||
        cfg.alertEmail ||
        ""
      ).trim();
      if (!recipient) {
        return NextResponse.json(
          { ok: false, error: "لم يتم ضبط بريد المالك (ADMIN_OWNER_EMAIL / OWNER_ALERT_EMAIL)" },
          { status: 503 }
        );
      }
      const now = Date.now();
      if (cfg.ownerOtp?.requestedAt && now - cfg.ownerOtp.requestedAt < OWNER_OTP_COOLDOWN_MS) {
        const waitSec = Math.ceil((OWNER_OTP_COOLDOWN_MS - (now - cfg.ownerOtp.requestedAt)) / 1000);
        return NextResponse.json(
          { ok: false, error: `انتظر ${waitSec} ثانية قبل طلب كود جديد.` },
          { status: 429 }
        );
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const nextOtp = {
        codeHash: hashOwnerOtp(code),
        expiresAt: now + OWNER_OTP_TTL_MS,
        used: false,
        requestedAt: now,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, { ...cfg, ownerOtp: nextOtp, updatedAt: now });
      const sent = await sendSecurityEmail(
        recipient,
        `كود دخول لوحة تحكم المطور (OTP): ${code} | SofraOS`,
        buildSecurityEmailHtml({
          badge: "كود التحقق • Email OTP",
          badgeColor: "#38bdf8",
          title: "كود الدخول السريع لحساب المالك",
          summary: `أهلاً ${OWNER_NAME_EN}، استخدم الكود التالي للدخول الفوري إلى لوحة المطور (صالح لمدة 5 دقائق ولمرة واحدة فقط):`,
          summaryCards: {
            status: "OTP نشط",
            username: cfg.username,
            attempts: "5 دقائق",
          },
          details: [
            { label: "الكود", value: code },
            { label: "الصلاحية", value: "5 دقائق • استخدام واحد" },
          ],
          telemetry,
          clientGps,
        })
      );
      if (!sent && process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { ok: false, error: "تعذر إرسال كود البريد — تحقق من إعدادات البريد" },
          { status: 500 }
        );
      }
      const masked = recipient.replace(/(^[^@]{2})[^@]*(@.*$)/, "$1****$2");
      return NextResponse.json({ ok: true, maskedEmail: masked });
    }

    if (body.action === "verify-owner-otp") {
      const clientGps = parseClientGps(body.clientGps);
      if (!clientGps) {
        return NextResponse.json(
          { ok: false, error: "يجب تفعيل وتوثيق الموقع الجغرافي (GPS) للمتابعة" },
          { status: 400 }
        );
      }
      const code = String(body.code || "").trim();
      const now = Date.now();
      const otp = cfg.ownerOtp;
      if (
        !otp ||
        otp.used ||
        now > otp.expiresAt ||
        !/^\d{6}$/.test(code) ||
        hashOwnerOtp(code) !== otp.codeHash
      ) {
        return NextResponse.json(
          { ok: false, error: "كود التحقق غير صحيح أو منتهي الصلاحية" },
          { status: 401 }
        );
      }
      clearAdminIpFailures(telemetry.ip);
      const nextCutoffs = { ...(cfg.ipUnlockCutoffs || {}), [telemetry.ip]: now };
      const nextLogs = pruneSecurityLogs([
        {
          id: `log-${now}`,
          type: "login" as const,
          message: `تم دخول المالك عبر Email OTP وفك أي حظر مؤقت (${telemetry.ip})`,
          createdAt: now,
        },
        ...(cfg.securityLogs || []),
      ]);
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        ownerOtp: { ...otp, used: true },
        ipUnlockCutoffs: nextCutoffs,
        securityLogs: nextLogs,
        updatedAt: now,
      });
      await insertSecurityEvent({
        id: `sec-otp-${now}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: null,
        eventType: "admin_otp_login_success",
        details: `status=SUCCESS_OTP | username=${cfg.username}${formatGpsAuditText(clientGps)} | ${formatTelemetrySummaryText(telemetry)}`,
        createdAt: now,
      });
      const res = NextResponse.json({ ok: true, username: cfg.username });
      attachAdminCookie(res, cfg.username);
      return res;
    }

    if (body.action === "verify-pin") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const expectedPin = cfg.settingsPin || "1024";
      if (String(body.pin || "").trim() === expectedPin) {
        clearAdminIpFailures(telemetry.ip);
        const res = NextResponse.json({ ok: true, username: cfg.username });
        attachAdminCookie(res, cfg.username);
        return res;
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
      const clientGps =
        parseClientGps(body.clientGps) ||
        (typeof body.lat === "number" && typeof body.lng === "number"
          ? { lat: body.lat, lng: body.lng, accuracyMeters: 0 }
          : null);
      if ((body.recoveryKey || "").trim() !== getRecoveryKey()) {
        if (alertRecipient && shouldSendFailedAlertForIp(telemetry.ip, cfg.lastFailedAlertAt)) {
          await sendSecurityEmail(
            alertRecipient,
            "🚨 تنبيه أمني: محاولة استرداد فاشلة — لوحة المطور | SofraOS",
            buildSecurityEmailHtml({
              badge: "استرداد مرفوض • 401",
              badgeColor: "#f43f5e",
              title: "محاولة استرداد حساب المطور بمفتاح خاطئ",
              summary: "تم رصد محاولة استخدام مفتاح استرداد غير صحيح للوحة المطور.",
              details: [{ label: "الحالة", value: "مرفوضة (401)" }],
              telemetry,
              clientGps,
            })
          );
        }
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
          if (alertRecipient) {
            await sendSecurityEmail(
              alertRecipient,
              "🚨 تنبيه أمني: محاولة استرداد خارج النطاق الجغرافي | SofraOS",
              buildSecurityEmailHtml({
                badge: "خارج النطاق • 403",
                badgeColor: "#f43f5e",
                title: "محاولة استرداد مرفوضة لخروجها عن نطاق GPS",
                summary: `المسافة المرصودة: ${dist}م (الحد المسموح ${cfg.recoveryRadiusMeters}م).`,
                details: [{ label: "الحالة", value: "مرفوضة (403)" }],
                telemetry,
                clientGps,
              })
            );
          }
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
      if (alertRecipient) {
        await sendSecurityEmail(
          alertRecipient,
          "🔑 تم استرداد وتحديث بيانات دخول المطور | SofraOS",
          buildSecurityEmailHtml({
            badge: "استرداد ناجح • 200",
            badgeColor: "#10b981",
            title: "تم تحديث بيانات دخول المطور عبر الاسترداد",
            summary: "تم التحقق من مفتاح الاسترداد وتحديث بيانات الدخول بنجاح.",
            details: [{ label: "الحساب", value: nextCfg.username }],
            telemetry,
            clientGps,
          })
        );
      }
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
      const res = NextResponse.json({ ok: true });
      attachAdminCookie(res, nextCfg.username);
      return res;
    }

    if (body.action === "send-owner-reset-code") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const slug = String(body.slug || "").trim();
      const row = await fetchTenantState<TenantPersisted>(slug);
      if (!row?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const ownerEmail = (row.state.restaurant.ownerEmail || "").trim().toLowerCase();
      if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        return NextResponse.json({ ok: false, error: "لا يوجد بريد إلكتروني صالح لمالك هذا المطعم" }, { status: 400 });
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#0b0e15;color:#fff;padding:24px;border-radius:16px">
        <h2 style="color:#fbbf24;margin:0 0 8px">إعادة تعيين كلمة المرور — سُفرة | SofraOS</h2>
        <p>مرحباً، أرسل لك فريق الدعم الفني كود التحقق التالي لإعادة تعيين كلمة المرور لحساب مطعم <b>${escapeHtml(row.state.restaurant.nameAr)}</b>:</p>
        <div style="display:inline-block;padding:12px 24px;border:1px solid #fbbf24;border-radius:12px;font-size:26px;font-weight:bold;letter-spacing:8px;color:#fbbf24;background:#05070b">${code}</div>
        <p style="margin-top:14px;font-size:12px;color:#a1a1aa">يمكنك أيضاً الضغط على «نسيت كلمة السر؟» في شاشة الدخول لإتمام التعيين مباشرة.</p>
      </div>`;
      const sent = await sendSofraEmail({
        to: ownerEmail,
        subject: `🔐 كود إعادة تعيين كلمة المرور لحسابك في سُفرة: ${code}`,
        html,
      });
      await insertSecurityEvent({
        id: `sec-adm-rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: slug,
        eventType: "password_reset",
        details: `action=admin_send_reset_code | email=${ownerEmail} | sent=${sent}`,
      });
      if (!sent && process.env.NODE_ENV === "production") {
        return NextResponse.json({ ok: false, error: "تعذر إرسال البريد — تحقق من إعدادات البريد على الخادم" }, { status: 500 });
      }
      return NextResponse.json({ ok: true, ownerEmail, sent, ...(sent ? {} : { devCode: code }) });
    }

    if (body.action === "generate-owner-temp-password") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const slug = String(body.slug || "").trim();
      if (!slug || slug === "nile-grill" || slug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "حساب غير صالح" }, { status: 400 });
      }
      const row = await fetchTenantState<TenantPersisted>(slug);
      if (!row?.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const randHex = crypto.randomBytes(4).toString("hex");
      const tempPassword = `Sofra@${randHex.slice(0, 4).toUpperCase()}${randHex.slice(4)}9`;
      const updatedState: TenantPersisted = {
        ...row.state,
        restaurant: {
          ...row.state.restaurant,
          ownerPassword: hashPassword(tempPassword),
          mustChangePassword: true,
        },
      };
      const saved = await upsertTenantState(slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور المؤقتة" }, { status: 500 });
      }
      await insertSecurityEvent({
        id: `sec-adm-tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: slug,
        eventType: "password_reset",
        details: `action=admin_temp_password | mustChangePassword=true`,
      });
      return NextResponse.json({
        ok: true,
        tempPassword,
        restaurantName: row.state.restaurant.nameAr,
        ownerEmail: row.state.restaurant.ownerEmail || "",
        ownerPhone: row.state.restaurant.ownerPhone || "",
      });
    }

    if (body.action === "test-email") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const targetEmail = (body.email || cfg.alertEmail || "").trim();
      if (!targetEmail) {
        return NextResponse.json({ ok: false, error: "أدخل الإيميل أولاً" }, { status: 400 });
      }
      const hasProvider = Boolean(
        (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) ||
          process.env.BREVO_API_KEY ||
          process.env.RESEND_API_KEY
      );
      if (!hasProvider) {
        return NextResponse.json(
          { ok: false, error: "أضف GMAIL_USER/GMAIL_APP_PASSWORD أو BREVO_API_KEY أو RESEND_API_KEY في Vercel أولاً" },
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
      const nextType =
        body.announcementType === "maintenance" || body.announcementType === "alert"
          ? body.announcementType
          : "feature";
      const nextAudience =
        body.audience === "managers" || body.audience === "cashiers" ? body.audience : "all";
      const now = Date.now();
      const activeExisting = (cfg.broadcasts || []).filter((b) => {
        if (!b || !b.message?.trim()) return false;
        if (!b.expiresAtIso) return true;
        const exp = Date.parse(b.expiresAtIso);
        return Number.isFinite(exp) && exp > now;
      });

      if (!nextAnnouncement) {
        const audit: AuditLogEntry = {
          id: `aud-${now}`,
          timestamp: now,
          actor: cfg.username,
          action: "broadcast",
          details: "مسح جميع البثوث النشطة",
        };
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...cfg,
          broadcasts: [],
          platformAnnouncement: "",
          announcementType: "feature",
          auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
          updatedAt: now,
        });
        await publishRealtimeConfigEvent("broadcasts");
        return NextResponse.json({ ok: true, broadcasts: [], platformAnnouncement: "", announcementType: "feature" });
      }

      const openEnded = Boolean(body.openEnded);
      const hours = Math.max(0, Math.min(720, Number(body.durationHours) || 0));
      const minutes = Math.max(0, Math.min(59, Number(body.durationMinutes) || 0));
      const totalMs = (hours * 3600 + minutes * 60) * 1000;
      const expiresAtIso = !openEnded && totalMs > 0 ? new Date(now + totalMs).toISOString() : null;

      const newBroadcast: PlatformBroadcast = {
        id: `bc-${now}-${Math.random().toString(36).slice(2, 6)}`,
        message: nextAnnouncement,
        type: nextType,
        audience: nextAudience,
        createdAt: now,
        expiresAtIso,
        createdBy: cfg.username,
      };
      const nextBroadcasts = [newBroadcast, ...activeExisting].slice(0, 20);
      const audit: AuditLogEntry = {
        id: `aud-${now}`,
        timestamp: now,
        actor: cfg.username,
        action: "broadcast",
        details: `بث عام (${nextType} / ${nextAudience}): ${nextAnnouncement}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        broadcasts: nextBroadcasts,
        platformAnnouncement: nextAnnouncement,
        announcementType: nextType === "maintenance" ? "maintenance" : "feature",
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: now,
      });
      await publishRealtimeConfigEvent(nextType === "maintenance" ? "maintenance" : "broadcasts");
      return NextResponse.json({
        ok: true,
        broadcasts: nextBroadcasts,
        platformAnnouncement: nextAnnouncement,
        announcementType: nextType === "maintenance" ? "maintenance" : "feature",
      });
    }

    if (body.action === "delete-broadcast") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const targetId = String(body.id || "").trim();
      const now = Date.now();
      const remaining = (cfg.broadcasts || []).filter((b) => {
        if (!b || b.id === targetId || !b.message?.trim()) return false;
        if (!b.expiresAtIso) return true;
        const exp = Date.parse(b.expiresAtIso);
        return Number.isFinite(exp) && exp > now;
      });
      const latest = remaining[0];
      const audit: AuditLogEntry = {
        id: `aud-${now}`,
        timestamp: now,
        actor: cfg.username,
        action: "delete_broadcast",
        details: `إيقاف وحذف البث (${targetId || "الكل"}) عند الجميع`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        broadcasts: remaining,
        platformAnnouncement: latest ? latest.message : "",
        announcementType: latest?.type === "maintenance" ? "maintenance" : "feature",
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: now,
      });
      await publishRealtimeConfigEvent("broadcasts");
      return NextResponse.json({ ok: true, broadcasts: remaining });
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
      const retentionDays =
        typeof cfg.billingProofRetentionDays === "number"
          ? cfg.billingProofRetentionDays
          : 7;
      const preserveProof = retentionDays > 0;
      const proofDeleteAfterIso = preserveProof
        ? new Date(Date.now() + retentionDays * 86400000).toISOString()
        : null;

      const publicIdToDelete =
        target.screenshotPublicId ||
        extractCloudinaryPublicId(target.screenshotUrl || target.screenshotTempDataUrl);

      // Snapshot tenant state BEFORE approving so Undo Approval can roll back cleanly
      let preApprovalSnapshot: BillingRequestMeta["preApprovalSnapshot"] | undefined;
      const tenant = await fetchTenantState<TenantPersisted>(target.tenantSlug);
      if (isApprove && tenant?.state?.restaurant) {
        preApprovalSnapshot = {
          plan: normalizePlanTier(tenant.state.restaurant.plan),
          subscriptionEndsAt: tenant.state.restaurant.subscriptionEndsAt,
          subscriptionMonths: tenant.state.restaurant.subscriptionMonths,
          couponCode: target.couponCode,
        };
      }

      // 1. Commit decision cleanly
      if (tableRow) {
        const decided = await decideBillingRequestInTable({
          id: reqId,
          status: isApprove ? "approved" : "rejected",
          rejectReason: !isApprove && rejectReason ? rejectReason : null,
          reviewedBy: cfg.username,
          preserveProof,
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
        if (!preserveProof) {
          delete legacyUpdated.screenshotTempDataUrl;
          delete legacyUpdated.screenshotUrl;
          delete legacyUpdated.screenshotPublicId;
        }
        if (!isApprove && rejectReason) legacyUpdated.rejectReason = rejectReason;
        billingList[legacyIdx] = legacyUpdated;
      }

      // 2. Delete proof immediately ONLY if retentionDays === 0
      if (!preserveProof && publicIdToDelete) {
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
      } else if (tenant?.state?.restaurant) {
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

      const nextBillingMeta: Record<string, BillingRequestMeta> = {
        ...(cfg.billingMeta || {}),
        [reqId]: {
          ...(cfg.billingMeta?.[reqId] || {}),
          archived: false,
          proofDeleteAfterIso,
          ...(preserveProof ? {} : { proofCleanedAt: Date.now() }),
          ...(preApprovalSnapshot ? { preApprovalSnapshot } : {}),
        },
      };

      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: isApprove ? "approve_billing" : "reject_billing",
        targetSlug: target.tenantSlug,
        details: `${isApprove ? "اعتماد" : "رفض"} تحويل ${target.amountEgp} ج.م (${target.txRef}) — باقة ${formatPlanDisplayName(normalizedPlan)}${preserveProof ? ` (الاحتفاظ بالصورة ${retentionDays} يوم)` : " (حذف فوري للصورة)"}`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        billingRequests: billingList,
        billingMeta: nextBillingMeta,
        coupons: updatedCoupons,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("billing_decision", target.tenantSlug);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "archive-billing" || body.action === "restore-billing") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const reqId = String(body.id || "").trim();
      if (!reqId) return NextResponse.json({ error: "Missing id" }, { status: 400 });
      const isArchive = body.action === "archive-billing";
      const tableRow = await fetchBillingRequestById(reqId);
      const legacyRow = (cfg.billingRequests || []).find((b) => b.id === reqId);
      const target = tableRow || legacyRow;
      if (!target) return NextResponse.json({ error: "Billing request not found" }, { status: 404 });

      const prevMeta = cfg.billingMeta?.[reqId] || {};
      const nextBillingMeta: Record<string, BillingRequestMeta> = {
        ...(cfg.billingMeta || {}),
        [reqId]: {
          ...prevMeta,
          archived: isArchive,
          archivedAt: isArchive ? Date.now() : undefined,
          archivedBy: isArchive ? cfg.username : undefined,
          previousStatus: isArchive ? target.status : prevMeta.previousStatus,
        },
      };
      await insertSecurityEvent({
        id: `sec-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: target.tenantSlug,
        eventType: isArchive ? "admin_billing_archived" : "admin_billing_restored",
        details: `id=${reqId} | txRef=${target.txRef} | actor=${cfg.username}`,
      });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: isArchive ? "archive_billing" : "restore_billing",
        targetSlug: target.tenantSlug,
        details: `${isArchive ? "أرشفة" : "استرجاع"} طلب التحويل (${target.txRef})`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        billingMeta: nextBillingMeta,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "undo-billing-approval") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const reqId = String(body.id || "").trim();
      const tableRow = await fetchBillingRequestById(reqId);
      const billingList = [...(cfg.billingRequests || [])];
      const legacyIdx = billingList.findIndex((b) => b.id === reqId);
      const target = tableRow || (legacyIdx >= 0 ? billingList[legacyIdx] : null);
      if (!target) return NextResponse.json({ error: "Billing request not found" }, { status: 404 });
      if (target.status !== "approved") {
        return NextResponse.json({ error: "يمكن التراجع عن الطلبات المعتمدة فقط" }, { status: 400 });
      }

      if (tableRow) {
        const reverted = await undoBillingApprovalInTable(reqId);
        if (!reverted) {
          return NextResponse.json({ error: "تعذر التراجع عن اعتماد الطلب" }, { status: 500 });
        }
      } else if (legacyIdx >= 0) {
        billingList[legacyIdx] = {
          ...billingList[legacyIdx],
          status: "pending",
          reviewedAt: undefined,
          reviewedBy: undefined,
        };
      }

      const prevMeta = cfg.billingMeta?.[reqId] || {};
      const snap = prevMeta.preApprovalSnapshot;
      const tenant = await fetchTenantState<TenantPersisted>(target.tenantSlug);
      if (tenant?.state?.restaurant) {
        const prevRest = tenant.state.restaurant;
        await upsertTenantState(target.tenantSlug, {
          ...tenant.state,
          restaurant: {
            ...prevRest,
            plan: snap?.plan ? normalizePlanTier(snap.plan) : "free",
            subscriptionEndsAt: snap?.subscriptionEndsAt,
            subscriptionMonths: snap?.subscriptionMonths ?? 0,
            directNotice: {
              message: `ℹ️ تم إرجاع طلب الترقية (${target.txRef}) إلى حالة «قيد المراجعة» للمراجعة المالية.`,
              createdAt: Date.now(),
            },
          },
        });
      }

      let updatedCoupons = cfg.coupons || [];
      const couponToRollback = snap?.couponCode || target.couponCode;
      if (couponToRollback) {
        updatedCoupons = updatedCoupons.map((c) =>
          c.code.toUpperCase() === couponToRollback.toUpperCase()
            ? { ...c, usedCount: Math.max(0, (c.usedCount || 0) - 1) }
            : c
        );
      }

      const nextBillingMeta: Record<string, BillingRequestMeta> = {
        ...(cfg.billingMeta || {}),
        [reqId]: {
          ...prevMeta,
          archived: false,
          undoneAt: Date.now(),
          undoneBy: cfg.username,
        },
      };

      await insertSecurityEvent({
        id: `sec-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        tenantSlug: target.tenantSlug,
        eventType: "admin_billing_approval_undone",
        details: `id=${reqId} | txRef=${target.txRef} | restoredPlan=${snap?.plan || "free"} | actor=${cfg.username}`,
      });
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "undo_billing_approval",
        targetSlug: target.tenantSlug,
        details: `تراجع عن اعتماد التحويل (${target.txRef}) وإعادته إلى معلّق`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        billingRequests: billingList,
        billingMeta: nextBillingMeta,
        coupons: updatedCoupons,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("billing_decision", target.tenantSlug);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save-proof-retention") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const allowed = new Set([0, 7, 14, 30]);
      const days = Number(body.days);
      const cleanDays = allowed.has(days) ? days : 7;
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        billingProofRetentionDays: cleanDays,
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true, days: cleanDays });
    }

    if (body.action === "cleanup-expired-proofs") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const tableReqs = await listBillingRequestsFromTable(100);
      const tableIds = new Set(tableReqs.map((b) => b.id));
      const legacyReqs = (cfg.billingRequests || [])
        .filter((b) => !tableIds.has(b.id))
        .map((b) => ({ ...b, isLegacy: true }));
      const allReqs = [...tableReqs, ...legacyReqs];
      const res = await cleanupExpiredBillingProofs(cfg, allReqs);
      return NextResponse.json({ ok: true, cleanedCount: res.cleanedCount });
    }

    if (body.action === "save-plans") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const applyMode: PlanApplyMode =
        body.applyMode === "all_subscribers" ? "all_subscribers" : "new_only";
      const prevPlans = cfg.platformPlans || DEFAULT_PLATFORM_PLANS;
      const nextPlans = body.platformPlans || prevPlans;

      // Grandfathering protection:
      // - new_only: snapshot pre-edit rule onto active paid non-demo tenants that lack a matching snapshot
      // - all_subscribers: clear existing snapshots so all tenants immediately inherit the updated plans
      let grandfatheredCount = 0;
      let clearedCount = 0;
      try {
        const allTenants = await fetchAllTenants<TenantPersisted>();
        for (const t of allTenants) {
          if (!t.slug || t.slug === ADMIN_ROW_SLUG || t.slug === "nile-grill") continue;
          const rest = t.state?.restaurant;
          if (!rest || rest.is_demo) continue;
          const normPlan = normalizePlanTier(rest.plan);

          if (applyMode === "new_only") {
            if (normPlan !== "free" && (!rest.planSnapshot || normalizePlanTier(rest.planSnapshot.plan) !== normPlan)) {
              const oldRule = prevPlans[normPlan] || DEFAULT_PLATFORM_PLANS[normPlan];
              await upsertTenantState(t.slug, {
                ...t.state,
                restaurant: {
                  ...rest,
                  planSnapshot: {
                    plan: normPlan,
                    capturedAt: Date.now(),
                    rule: oldRule as unknown as Record<string, unknown>,
                  },
                },
              });
              grandfatheredCount++;
            }
          } else if (rest.planSnapshot) {
            const nextRest = { ...rest };
            delete nextRest.planSnapshot;
            await upsertTenantState(t.slug, {
              ...t.state,
              restaurant: nextRest,
            });
            clearedCount++;
          }
        }
      } catch {
        // Non-blocking fallback
      }

      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_plans",
        details: `تحديث الباقات والمميزات (${applyMode === "new_only" ? `حماية القدامى: ${grandfatheredCount} مطعم` : `تطبيق على الكل: ${clearedCount} مطعم`} • سماح ${body.graceDays ?? cfg.graceDays ?? 3} أيام)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        platformPlans: nextPlans,
        graceDays: typeof body.graceDays === "number" ? Math.max(0, body.graceDays) : cfg.graceDays ?? 3,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("plans");
      return NextResponse.json({ ok: true, applyMode, grandfatheredCount, clearedCount });
    }

    if (body.action === "save-version-control") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const rawVc = (body.versionControl || {}) as Partial<VersionControlConfig>;
      const nextVc: VersionControlConfig = {
        enabled: Boolean(rawVc.enabled),
        versionOverride: String(rawVc.versionOverride || "").trim().slice(0, 32),
        releaseHeadline: String(rawVc.releaseHeadline || "").trim().slice(0, 160),
        releaseBullets: Array.isArray(rawVc.releaseBullets)
          ? rawVc.releaseBullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 12)
          : [],
        updatedAt: Date.now(),
      };
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_version_control",
        details: `تحديث إعدادات رقم الإصدار (${nextVc.enabled ? nextVc.versionOverride || "مفعّل" : "تلقائي من version.json"})`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        versionControl: nextVc,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      return NextResponse.json({ ok: true, versionControl: nextVc });
    }

    if (body.action === "save-mobile-app-config") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const rawMc = (body.mobileAppConfig || {}) as Partial<MobileAppConfig>;
      const nextMc: MobileAppConfig = {
        latestVersion:
          String(rawMc.latestVersion || DEFAULT_MOBILE_APP_CONFIG.latestVersion)
            .trim()
            .replace(/^v/i, "")
            .slice(0, 32) || "1.0.0",
        minVersion:
          String(rawMc.minVersion || DEFAULT_MOBILE_APP_CONFIG.minVersion)
            .trim()
            .replace(/^v/i, "")
            .slice(0, 32) || "1.0.0",
        apkDownloadUrl: String(rawMc.apkDownloadUrl || "").trim().slice(0, 500),
        playStoreUrl: String(rawMc.playStoreUrl || "").trim().slice(0, 500),
        appAnnouncement: String(rawMc.appAnnouncement || "").trim().slice(0, 400),
        forceUpdate: Boolean(rawMc.forceUpdate),
        ownerAppEnabled: rawMc.ownerAppEnabled !== false,
        updatedAt: Date.now(),
      };
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_mobile_app_config",
        details: `تحديث إعدادات تطبيق Sofra Owner (latest=${nextMc.latestVersion}, min=${nextMc.minVersion}, enabled=${nextMc.ownerAppEnabled})`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        mobileAppConfig: nextMc,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("mobile_config");
      return NextResponse.json({ ok: true, mobileAppConfig: nextMc });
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
      await publishRealtimeConfigEvent("kill_switch");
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
      const mode = body.mode === "draft" ? "draft" : "publish";
      const mergedCms: LandingCmsConfig = {
        ...DEFAULT_LANDING_CMS,
        ...(body.landingCms || {}),
        updatedAt: Date.now(),
      };
      if (mode === "draft") {
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...cfg,
          landingCmsDraft: mergedCms,
          updatedAt: Date.now(),
        });
        return NextResponse.json({ ok: true, mode: "draft", landingCmsDraft: mergedCms });
      }
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "save_cms",
        details: `نشر محتوى الصفحة الرئيسية (Landing CMS)`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        landingCmsPrev: cfg.landingCms || DEFAULT_LANDING_CMS,
        landingCms: mergedCms,
        landingCmsDraft: mergedCms,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("homepage_cms");
      return NextResponse.json({ ok: true, mode: "publish", landingCms: mergedCms });
    }

    if (body.action === "rollback-cms") {
      if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      if (!cfg.landingCmsPrev) {
        return NextResponse.json({ ok: false, error: "لا توجد نسخة سابقة للتراجع إليها" }, { status: 400 });
      }
      const restored = { ...DEFAULT_LANDING_CMS, ...cfg.landingCmsPrev, updatedAt: Date.now() };
      const audit: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        timestamp: Date.now(),
        actor: cfg.username,
        action: "rollback_cms",
        details: `تراجع خطوة واحدة في محتوى الصفحة الرئيسية`,
      };
      await upsertTenantState(ADMIN_ROW_SLUG, {
        ...cfg,
        landingCms: restored,
        landingCmsDraft: restored,
        landingCmsPrev: cfg.landingCms || undefined,
        auditLogs: [audit, ...(cfg.auditLogs || [])].slice(0, 100),
        updatedAt: Date.now(),
      });
      await publishRealtimeConfigEvent("homepage_cms");
      return NextResponse.json({ ok: true, landingCms: restored });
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
      await publishRealtimeConfigEvent("direct_notice", slug);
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
        deletedSlugs: (cfg.deletedSlugs || []).filter((s) => s !== slug),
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
      await deleteTenantState(slug);
      const nextDeletedSlugs = [slug, ...(cfg.deletedSlugs || []).filter((s) => s !== slug)].slice(0, 200);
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
        deletedSlugs: nextDeletedSlugs,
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

    if (body.action === "cleanup-db" || body.action === "compact-all") {
      if (!(await isAuthorized(req))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const stats = await runDatabaseMaintenance();
      const tableReqs = await listBillingRequestsFromTable().catch(() => []);
      const allReqs = [
        ...tableReqs,
        ...(cfg.billingRequests || []).map((b) => ({ ...b, isLegacy: true })),
      ];
      const proofResult = await cleanupExpiredBillingProofs(cfg, allReqs);
      return NextResponse.json({
        ok: true,
        stats: {
          ...stats,
          proofsCleaned: proofResult.cleanedCount,
        },
      });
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
      setEndsAtIso?: string;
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
    } else if (typeof body.setEndsAtIso === "string" && body.setEndsAtIso.trim()) {
      const parsedMs = Date.parse(body.setEndsAtIso);
      if (Number.isFinite(parsedMs)) {
        nextEndsAt = parsedMs;
        nextMonths = Math.max(0, Math.round(Math.max(0, parsedMs - Date.now()) / (30 * 86400000)));
      }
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
    if (ok) {
      await publishRealtimeConfigEvent("billing_decision", body.slug);
    }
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
