import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { PushSubscriptionRecord } from "@/lib/types";

function getVapidConfig() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:support@sofraos.com").trim();
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
    privateKey: privateKey || null,
    subject,
  };
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Signs a minimal VAPID JWT (ES256 / P-256) using Node's built-in crypto.
 * Works with standard URL-safe base64 raw 32-byte private key + 65-byte uncompressed public key.
 */
function createVapidJwt(audience: string, subject: string, publicKeyB64: string, privateKeyB64: string): string {
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: subject,
      })
    )
  );
  const signingInput = `${header}.${payload}`;
  const pubRaw = base64UrlDecode(publicKeyB64);
  const privRaw = base64UrlDecode(privateKeyB64);
  const x = base64UrlEncode(pubRaw.subarray(1, 33));
  const y = base64UrlEncode(pubRaw.subarray(33, 65));
  const d = base64UrlEncode(privRaw);

  const keyObject = crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });
  const sig = crypto.sign("sha256", Buffer.from(signingInput), {
    key: keyObject,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function GET() {
  const vapid = getVapidConfig();
  return NextResponse.json({
    vapidConfigured: vapid.configured,
    publicKey: vapid.publicKey,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "subscribe" | "unsubscribe" | "notify";
      slug?: string;
      deviceLabel?: string;
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      endpoint?: string;
      title?: string;
      body?: string;
      url?: string;
    };

    const slug = (body.slug || "").trim();
    const action = body.action;
    if (!slug || !action) {
      return NextResponse.json({ ok: false, error: "بيانات ناقصة" }, { status: 400 });
    }

    if (slug === "nile-grill" || !isSupabaseConfigured()) {
      return NextResponse.json({
        ok: true,
        sent: 0,
        fallback: "browser_notification",
      });
    }

    const existing = await fetchTenantState<Record<string, unknown>>(slug);
    if (!existing?.state) {
      return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
    }

    const prevSubs: PushSubscriptionRecord[] = Array.isArray(existing.state.pushSubscriptions)
      ? (existing.state.pushSubscriptions as PushSubscriptionRecord[])
      : [];
    const now = Date.now();

    if (action === "subscribe") {
      const endpoint = (body.subscription?.endpoint || "").trim();
      const p256dh = (body.subscription?.keys?.p256dh || "").trim();
      const auth = (body.subscription?.keys?.auth || "").trim();
      if (!endpoint || !p256dh || !auth) {
        return NextResponse.json({ ok: false, error: "اشتراك غير صالح" }, { status: 400 });
      }
      const nextRecord: PushSubscriptionRecord = {
        id: `push-${now}-${crypto.randomBytes(3).toString("hex")}`,
        deviceLabel: (body.deviceLabel || "جهاز المدير").slice(0, 60),
        endpoint,
        keys: { p256dh, auth },
        createdAt: now,
        lastSeenAt: now,
      };
      const nextSubs = [
        nextRecord,
        ...prevSubs.filter((s) => s.endpoint !== endpoint),
      ].slice(0, 25);

      const saved = await upsertTenantState(
        slug,
        { ...existing.state, pushSubscriptions: nextSubs },
        existing.updatedAt
      );
      return NextResponse.json({ ok: saved, count: nextSubs.length });
    }

    if (action === "unsubscribe") {
      const endpoint = (body.endpoint || body.subscription?.endpoint || "").trim();
      const nextSubs = prevSubs.filter((s) => s.endpoint !== endpoint);
      const saved = await upsertTenantState(
        slug,
        { ...existing.state, pushSubscriptions: nextSubs },
        existing.updatedAt
      );
      return NextResponse.json({ ok: saved, count: nextSubs.length });
    }

    if (action === "notify") {
      const vapid = getVapidConfig();
      if (!vapid.configured || !vapid.publicKey || !vapid.privateKey || prevSubs.length === 0) {
        return NextResponse.json({
          ok: true,
          sent: 0,
          fallback: "browser_notification",
        });
      }

      let sent = 0;
      const deadEndpoints = new Set<string>();

      await Promise.all(
        prevSubs.map(async (sub) => {
          try {
            const origin = new URL(sub.endpoint).origin;
            const jwt = createVapidJwt(origin, vapid.subject, vapid.publicKey!, vapid.privateKey!);
            const res = await fetch(sub.endpoint, {
              method: "POST",
              headers: {
                Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
                TTL: "86400",
                Urgency: "high",
              },
            });
            if (res.status === 201 || res.status === 200 || res.status === 202) {
              sent += 1;
            } else if (res.status === 404 || res.status === 410) {
              deadEndpoints.add(sub.endpoint);
            }
          } catch {
            // ignore individual push endpoint failure
          }
        })
      );

      if (deadEndpoints.size > 0) {
        const cleaned = prevSubs.filter((s) => !deadEndpoints.has(s.endpoint));
        await upsertTenantState(
          slug,
          { ...existing.state, pushSubscriptions: cleaned },
          existing.updatedAt
        );
      }

      return NextResponse.json({ ok: true, sent });
    }

    return NextResponse.json({ ok: false, error: "إجراء غير مدعوم" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "خطأ في الخادم" }, { status: 500 });
  }
}
