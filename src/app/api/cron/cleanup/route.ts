import { NextResponse } from "next/server";
import {
  fetchAllTenants,
  isSupabaseConfigured,
  purgeOldOrdersFromTable,
  purgeStaleGpsPairs,
  purgeStaleSecurityEvents,
  upsertDailyShiftSummariesTable,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { safeTimingEqual } from "@/lib/security";
import { DailyShiftSummary, normalizePlanTier } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const PROTECTED_TENANTS = new Set(["nile-grill", "el-saraya-aswan", ADMIN_ROW_SLUG]);

const SEVEN_DAYS_MS = 7 * 86400000;

function getOrderRetentionDays(planRaw?: string): number {
  const tier = normalizePlanTier(planRaw);
  if (tier === "business") return 90; // ULTRA
  if (tier === "growth") return 30; // PRO
  return 10; // Free / Starter
}

function toDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

interface CleanupOrderLike {
  id?: string;
  createdAt?: number;
  status?: string;
  isComp?: boolean;
  paymentMethod?: string;
  total?: number;
  [key: string]: unknown;
}

interface CleanupState {
  restaurant?: {
    plan?: string;
    is_demo?: boolean;
    [key: string]: unknown;
  };
  orders?: CleanupOrderLike[];
  waiterCalls?: Array<{ id?: string; createdAt?: number; resolved?: boolean; [key: string]: unknown }>;
  cashierMessages?: Array<{ id?: string; createdAt?: number; readAt?: number; [key: string]: unknown }>;
  posApprovalCodes?: Array<{ id?: string; expiresAt?: number; used?: boolean; [key: string]: unknown }>;
  terminalPairingCodes?: Array<{ id?: string; expiresAt?: number; used?: boolean; [key: string]: unknown }>;
  shiftTimeline?: Array<{ id?: string; atIso?: string; [key: string]: unknown }>;
  tableSessions?: Record<string, { status?: string; closedAt?: number; approvedAt?: number; [key: string]: unknown }>;
  shift?: {
    expenses?: Array<{ createdAt?: number; amount?: number }>;
    shiftHistory?: Array<{ closedAt?: number; cashVariance?: number; totalExpenses?: number }>;
    [key: string]: unknown;
  };
  dailyShiftSummaries?: DailyShiftSummary[];
  [key: string]: unknown;
}

export async function GET(req: Request) {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, configured: false, error: "CRON_SECRET not configured" },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const secretHeader = req.headers.get("x-cron-secret") || "";
  const bearerOk = safeTimingEqual(authHeader, `Bearer ${cronSecret}`);
  const headerOk = safeTimingEqual(secretHeader, cronSecret);
  if (!bearerOk && !headerOk) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  }

  const now = Date.now();
  const sevenDaysAgo = now - SEVEN_DAYS_MS;

  let tenantsProcessed = 0;
  let tenantsSkipped = 0;
  let rolledUpDays = 0;
  let ordersPurged = 0;
  let logsAndCallsPurged = 0;
  let sessionsPurged = 0;
  let otpsPurged = 0;
  let staleAuditCleaned = false;
  let staleGpsCleaned = false;

  try {
    staleGpsCleaned = await purgeStaleGpsPairs();
    staleAuditCleaned = await purgeStaleSecurityEvents(7);

    const rows = await fetchAllTenants<CleanupState>();

    for (const row of rows) {
      if (!row.slug || PROTECTED_TENANTS.has(row.slug) || row.state?.restaurant?.is_demo) {
        tenantsSkipped++;
        continue;
      }

      const state = row.state;
      if (!state?.restaurant) {
        tenantsSkipped++;
        continue;
      }

      const retentionDays = getOrderRetentionDays(state.restaurant.plan);
      const orderCutoffMs = now - retentionDays * 86400000;
      const orderCutoffIso = new Date(orderCutoffMs).toISOString();

      let mutated = false;

      // 1. Roll up expiring orders permanently into daily_shift_summaries before purging
      const orders = Array.isArray(state.orders) ? state.orders : [];
      const summaryMap = new Map<string, DailyShiftSummary>();
      for (const existingSum of state.dailyShiftSummaries || []) {
        if (existingSum?.dateKey) {
          summaryMap.set(existingSum.dateKey, { ...existingSum });
        }
      }

      const expiringOrders: CleanupOrderLike[] = [];
      const keptOrders: CleanupOrderLike[] = [];

      for (const o of orders) {
        const created = Number(o.createdAt) || 0;
        const isFinal = o.status === "completed" || o.status === "rejected";
        if (isFinal && created > 0 && created < orderCutoffMs) {
          expiringOrders.push(o);
        } else {
          keptOrders.push(o);
        }
      }

      if (expiringOrders.length > 0) {
        const updatedKeys = new Set<string>();
        for (const o of expiringOrders) {
          const dateKey = toDateKey(Number(o.createdAt) || now);
          const cur: DailyShiftSummary = summaryMap.get(dateKey) || {
            dateKey,
            ordersCount: 0,
            grossSales: 0,
            cashSales: 0,
            instapaySales: 0,
            cardSales: 0,
            totalExpenses: 0,
            netProfit: 0,
            cashVariance: 0,
            voidsCount: 0,
            updatedAt: now,
          };
          if (o.status === "rejected") {
            cur.voidsCount += 1;
          } else if (!o.isComp) {
            const amt = Number(o.total) || 0;
            cur.ordersCount += 1;
            cur.grossSales += amt;
            if (o.paymentMethod === "instapay") cur.instapaySales += amt;
            else if (o.paymentMethod === "card") cur.cardSales += amt;
            else cur.cashSales += amt;
          }
          cur.netProfit = cur.grossSales - cur.totalExpenses;
          cur.updatedAt = now;
          summaryMap.set(dateKey, cur);
          updatedKeys.add(dateKey);
        }

        // Fold matching historical shift variances/expenses into rolled-up summaries
        for (const rec of state.shift?.shiftHistory || []) {
          if (!rec?.closedAt) continue;
          const dk = toDateKey(rec.closedAt);
          if (!updatedKeys.has(dk)) continue;
          const cur = summaryMap.get(dk);
          if (cur) {
            cur.cashVariance += Number(rec.cashVariance) || 0;
            cur.totalExpenses += Number(rec.totalExpenses) || 0;
            cur.netProfit = cur.grossSales - cur.totalExpenses;
          }
        }

        const changedSummaries = Array.from(updatedKeys)
          .map((k) => summaryMap.get(k)!)
          .filter(Boolean);

        // Best-effort sync to dedicated daily_shift_summaries SQL table (also preserved inside tenant JSON)
        await upsertDailyShiftSummariesTable(row.slug, changedSummaries).catch(() => false);
        rolledUpDays += changedSummaries.length;
        ordersPurged += expiringOrders.length;
        mutated = true;
      }

      // 2. Purge stale waiter calls (> 7 days)
      const calls = Array.isArray(state.waiterCalls) ? state.waiterCalls : [];
      const keptCalls = calls.filter((c) => {
        const ts = Number(c.createdAt) || 0;
        return !c.resolved && ts >= sevenDaysAgo ? true : ts >= sevenDaysAgo;
      });
      if (keptCalls.length !== calls.length) {
        logsAndCallsPurged += calls.length - keptCalls.length;
        mutated = true;
      }

      // 3. Purge stale notifications/messages (> 7 days)
      const msgs = Array.isArray(state.cashierMessages) ? state.cashierMessages : [];
      const keptMsgs = msgs.filter((m) => (Number(m.createdAt) || 0) >= sevenDaysAgo);
      if (keptMsgs.length !== msgs.length) {
        logsAndCallsPurged += msgs.length - keptMsgs.length;
        mutated = true;
      }

      // 4. Purge stale shift timeline / audit logs (> 7 days)
      const timeline = Array.isArray(state.shiftTimeline) ? state.shiftTimeline : [];
      const keptTimeline = timeline.filter((t) => {
        const ts = t.atIso ? Date.parse(t.atIso) : 0;
        return !ts || ts >= sevenDaysAgo;
      });
      if (keptTimeline.length !== timeline.length) {
        logsAndCallsPurged += timeline.length - keptTimeline.length;
        mutated = true;
      }

      // 5. Purge expired OTP / approval codes / terminal pairing codes (> 7 days or expired)
      const approvalCodes = Array.isArray(state.posApprovalCodes) ? state.posApprovalCodes : [];
      const keptApprovalCodes = approvalCodes.filter((c) => {
        const exp = Number(c.expiresAt) || 0;
        return !c.used && exp > now;
      });
      if (keptApprovalCodes.length !== approvalCodes.length) {
        otpsPurged += approvalCodes.length - keptApprovalCodes.length;
        mutated = true;
      }

      const pairingCodes = Array.isArray(state.terminalPairingCodes) ? state.terminalPairingCodes : [];
      const keptPairingCodes = pairingCodes.filter((c) => {
        const exp = Number(c.expiresAt) || 0;
        return !c.used && exp > now;
      });
      if (keptPairingCodes.length !== pairingCodes.length) {
        otpsPurged += pairingCodes.length - keptPairingCodes.length;
        mutated = true;
      }

      // 6. Purge closed/expired table sessions (> 7 days)
      const nextTableSessions: NonNullable<CleanupState["tableSessions"]> = {};
      const origTableSessions = state.tableSessions || {};
      let tsChanged = false;
      for (const [k, v] of Object.entries(origTableSessions)) {
        if (!v) continue;
        const refTs = Number(v.closedAt || v.approvedAt || 0);
        if (v.status === "closed" && refTs > 0 && refTs < sevenDaysAgo) {
          sessionsPurged++;
          tsChanged = true;
          continue;
        }
        nextTableSessions[k] = v;
      }
      if (tsChanged) mutated = true;

      if (mutated) {
        const persistedSummaries = Array.from(summaryMap.values()).sort((a, b) =>
          b.dateKey.localeCompare(a.dateKey)
        );
        const saved = await upsertTenantState(
          row.slug,
          {
            ...state,
            orders: keptOrders,
            waiterCalls: keptCalls,
            cashierMessages: keptMsgs,
            shiftTimeline: keptTimeline,
            posApprovalCodes: keptApprovalCodes,
            terminalPairingCodes: keptPairingCodes,
            tableSessions: nextTableSessions,
            dailyShiftSummaries: persistedSummaries,
          },
          row.updated_at
        );
        if (saved && expiringOrders.length > 0) {
          await purgeOldOrdersFromTable(row.slug, orderCutoffIso).catch(() => false);
        }
      } else {
        // Still purge archived SQL rows older than retention window if safe
        await purgeOldOrdersFromTable(row.slug, orderCutoffIso).catch(() => false);
      }

      tenantsProcessed++;
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Cleanup cron error" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    ranAt: new Date(now).toISOString(),
    policies: {
      logsNotificationsWaiterCallsOtpSessionsDays: 7,
      ordersRetentionDays: { free: 10, pro: 30, ultra: 90 },
      permanentSummaries: "daily_shift_summaries",
    },
    stats: {
      tenantsProcessed,
      tenantsSkipped,
      rolledUpDays,
      ordersPurged,
      logsAndCallsPurged,
      sessionsPurged,
      otpsPurged,
      staleAuditCleaned,
      staleGpsCleaned,
    },
  });
}
