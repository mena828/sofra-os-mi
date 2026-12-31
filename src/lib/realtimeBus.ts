export type RealtimeTopic =
  | "broadcasts"
  | "maintenance"
  | "kill_switch"
  | "plans"
  | "billing_decision"
  | "direct_notice"
  | "homepage_cms"
  | "pos_governance"
  | "tenant_sync"
  | "session_revoked"
  | "mobile_config";

export interface RealtimeConfigEvent {
  topic: RealtimeTopic;
  tenantSlug?: string;
  ts: number;
}

const CHANNEL_NAME = "sofra_global_config";
const EVENT_NAME = "config_update";

/**
 * Server-only: broadcast a lightweight invalidation event via Supabase Realtime REST API.
 * Never leaks service_role key to clients and never publishes for demo tenant `nile-grill`.
 */
export async function publishRealtimeConfigEvent(
  topic: RealtimeTopic,
  tenantSlug?: string
): Promise<void> {
  if (typeof window !== "undefined") return;
  if (tenantSlug === "nile-grill") return;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) return;

  try {
    const headers: Record<string, string> = {
      apikey: serviceKey,
      "Content-Type": "application/json",
    };
    if (serviceKey.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${serviceKey}`;
    }

    const payload: RealtimeConfigEvent = {
      topic,
      ...(tenantSlug ? { tenantSlug } : {}),
      ts: Date.now(),
    };

    await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages: [
          {
            topic: CHANNEL_NAME,
            event: EVENT_NAME,
            payload,
          },
        ],
      }),
      cache: "no-store",
    });
  } catch {
    // Best-effort push; relaxed polling fallback remains active
  }
}

type ListenerEntry = {
  topics?: RealtimeTopic[];
  tenantSlug?: string;
  onEvent: (ev: RealtimeConfigEvent) => void;
};

let sharedWs: WebSocket | null = null;
let sharedHbTimer: ReturnType<typeof setInterval> | null = null;
let sharedReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempt = 0;
const listeners = new Set<ListenerEntry>();

function clearSharedTimers() {
  if (sharedHbTimer) {
    clearInterval(sharedHbTimer);
    sharedHbTimer = null;
  }
  if (sharedReconnectTimer) {
    clearTimeout(sharedReconnectTimer);
    sharedReconnectTimer = null;
  }
}

function closeSharedSocket() {
  clearSharedTimers();
  if (sharedWs) {
    try {
      sharedWs.onopen = null;
      sharedWs.onmessage = null;
      sharedWs.onclose = null;
      sharedWs.onerror = null;
      sharedWs.close();
    } catch {
      // ignore
    }
    sharedWs = null;
  }
}

function ensureSharedSocket() {
  if (typeof window === "undefined" || typeof WebSocket === "undefined") return;
  if (listeners.size === 0) return;
  if (sharedWs && (sharedWs.readyState === WebSocket.OPEN || sharedWs.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const sbUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const sbKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (!sbUrl || !sbKey) return;

  try {
    const wsHost = sbUrl.replace(/^https?:\/\//, "");
    const ws = new WebSocket(
      `wss://${wsHost}/realtime/v1/websocket?apikey=${encodeURIComponent(sbKey)}&vsn=1.0.0`
    );
    sharedWs = ws;

    ws.onopen = () => {
      reconnectAttempt = 0;
      ws.send(
        JSON.stringify({
          topic: `realtime:${CHANNEL_NAME}`,
          event: "phx_join",
          payload: { config: { broadcast: { self: false } } },
          ref: "sofra-bus-1",
        })
      );
      if (sharedHbTimer) clearInterval(sharedHbTimer);
      sharedHbTimer = setInterval(() => {
        if (
          ws.readyState === WebSocket.OPEN &&
          (typeof document === "undefined" || document.visibilityState === "visible")
        ) {
          ws.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: "hb" }));
        }
      }, 25000);
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as {
          event?: string;
          payload?: { event?: string; payload?: RealtimeConfigEvent } | RealtimeConfigEvent;
        };
        if (parsed?.event !== "broadcast") return;
        const inner =
          (parsed.payload as { event?: string; payload?: RealtimeConfigEvent })?.event === EVENT_NAME
            ? (parsed.payload as { payload?: RealtimeConfigEvent }).payload
            : (parsed.payload as RealtimeConfigEvent);
        if (!inner?.topic) return;

        for (const entry of listeners) {
          if (entry.topics && !entry.topics.includes(inner.topic)) continue;
          if (inner.tenantSlug && entry.tenantSlug && inner.tenantSlug !== entry.tenantSlug) {
            continue;
          }
          try {
            entry.onEvent(inner);
          } catch {
            // isolate listener errors
          }
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      sharedWs = null;
      if (sharedHbTimer) {
        clearInterval(sharedHbTimer);
        sharedHbTimer = null;
      }
      if (listeners.size === 0) return;
      const delays = [2000, 5000, 12000, 30000];
      const delay = delays[Math.min(reconnectAttempt, delays.length - 1)];
      reconnectAttempt += 1;
      sharedReconnectTimer = setTimeout(() => {
        ensureSharedSocket();
      }, delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  } catch {
    // ignore socket init errors
  }
}

/**
 * Client-side: subscribe to shared Realtime invalidation events on `sofra_global_config`.
 * Multiple components on the same page share a single WebSocket connection.
 */
export function subscribeRealtimeConfig(
  onEvent: (ev: RealtimeConfigEvent) => void,
  options?: { topics?: RealtimeTopic[]; tenantSlug?: string }
): () => void {
  if (typeof window === "undefined") return () => {};
  const entry: ListenerEntry = {
    topics: options?.topics,
    tenantSlug: options?.tenantSlug,
    onEvent,
  };
  listeners.add(entry);
  ensureSharedSocket();

  return () => {
    listeners.delete(entry);
    if (listeners.size === 0) {
      closeSharedSocket();
    }
  };
}
