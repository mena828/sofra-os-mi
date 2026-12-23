import { NextResponse } from "next/server";
import {
  deleteTenantState,
  fetchAllTenants,
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { PlanTier, RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminConfig {
  username: string;
  password: string;
  ownerAvatarUrl?: string;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
  updatedAt: number;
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
      return {
        slug: r.slug,
        nameAr: r.state.restaurant.nameAr,
        nameEn: r.state.restaurant.nameEn,
        city: r.state.restaurant.city,
        plan: r.state.restaurant.plan,
        subscriptionMonths: r.state.restaurant.subscriptionMonths ?? 1,
        subscriptionEndsAt: r.state.restaurant.subscriptionEndsAt ?? null,
        isSuspended: Boolean(r.state.restaurant.isSuspended),
        isOpen: r.state.restaurant.isOpen,
        ordersCount: validOrders.length,
        gmv,
        itemsCount: (r.state.menuItems || []).length,
        staffCount: (r.state.staffAccounts || []).length,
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
    },
    health: {
      supabase: isSupabaseConfigured(),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      firebaseOtp: Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
      customRecoveryKeySet: Boolean(process.env.ADMIN_RECOVERY_KEY),
    },
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const cfg = await getAdminConfig();

    if (body.action === "login") {
      if (body.username === cfg.username && body.password === cfg.password) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({ ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, { status: 401 });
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
        gpsLockEnabled: Boolean(body.gpsLockEnabled),
        recoveryLat: typeof body.recoveryLat === "number" ? body.recoveryLat : cfg.recoveryLat,
        recoveryLng: typeof body.recoveryLng === "number" ? body.recoveryLng : cfg.recoveryLng,
        recoveryRadiusMeters: Number(body.recoveryRadiusMeters) || cfg.recoveryRadiusMeters || 150,
        updatedAt: Date.now(),
      };
      await upsertTenantState(ADMIN_ROW_SLUG, nextCfg);
      return NextResponse.json({ ok: true });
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
    let nextEndsAt = prevRest.subscriptionEndsAt;
    let nextMonths = prevRest.subscriptionMonths ?? 1;

    if (typeof body.setDays === "number" && !Number.isNaN(body.setDays)) {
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

    const updatedState: TenantPersisted = {
      ...existing.state,
      restaurant: {
        ...prevRest,
        ...(body.plan ? { plan: body.plan } : {}),
        ...(typeof body.isOpen === "boolean" ? { isOpen: body.isOpen } : {}),
        ...(typeof body.isSuspended === "boolean" ? { isSuspended: body.isSuspended } : {}),
        ...(typeof nextEndsAt === "number"
          ? { subscriptionEndsAt: nextEndsAt, subscriptionMonths: nextMonths }
          : {}),
      },
    };
    const ok = await upsertTenantState(body.slug, updatedState);
    return NextResponse.json({ ok });
  } catch {
    return NextResponse.json({ error: "Failed to update restaurant" }, { status: 500 });
  }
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
  return NextResponse.json({ ok });
}
