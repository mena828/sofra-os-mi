export type TerminalScreen = "pos" | "kds" | "queue";

export interface TerminalPairingCodeRecord {
  id: string;
  salt: string;
  codeHash: string;
  label: string;
  allowedScreens: TerminalScreen[];
  expiresAt: number;
  used: boolean;
  createdAt: number;
  usedAt?: number;
  usedByTerminalId?: string;
}

export interface PairedTerminalRecord {
  id: string;
  label: string;
  allowedScreens: TerminalScreen[];
  deviceLabel?: string;
  pairedAt: number;
  lastSeenAt: number;
  revoked?: boolean;
  revokedAt?: number;
}

export interface TerminalTokenState {
  token: string;
  terminalId: string;
  slug: string;
  restaurantName?: string;
  label?: string;
  allowedScreens: TerminalScreen[];
  pairedAt: number;
}

export interface TempManagerElevation {
  slug: string;
  elevatedAt: number;
  lastActivityAt: number;
  expiresAt: number;
  isDemo?: boolean;
}

export const TERMINAL_TOKEN_KEY = "sofra_terminal_token";
export const TEMP_MANAGER_SESSION_KEY = "sofra_temp_manager_session";
export const TEMP_MANAGER_IDLE_MS = 5 * 60 * 1000; // 5 minutes inactivity auto-lock

export function readTerminalToken(): TerminalTokenState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(TERMINAL_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TerminalTokenState>;
    if (
      typeof parsed.token === "string" &&
      parsed.token.trim() &&
      typeof parsed.slug === "string" &&
      parsed.slug.trim() &&
      parsed.slug.trim() !== "nile-grill" &&
      Array.isArray(parsed.allowedScreens) &&
      parsed.allowedScreens.length > 0
    ) {
      const allowed = parsed.allowedScreens.filter(
        (s): s is TerminalScreen => s === "pos" || s === "kds" || s === "queue"
      );
      if (allowed.length === 0) return null;
      return {
        token: parsed.token.trim(),
        terminalId: typeof parsed.terminalId === "string" ? parsed.terminalId : "",
        slug: parsed.slug.trim().toLowerCase(),
        restaurantName: typeof parsed.restaurantName === "string" ? parsed.restaurantName : undefined,
        label: typeof parsed.label === "string" ? parsed.label : undefined,
        allowedScreens: allowed,
        pairedAt: Number(parsed.pairedAt) || Date.now(),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeTerminalToken(state: TerminalTokenState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TERMINAL_TOKEN_KEY, JSON.stringify(state));
    localStorage.setItem("sofra_active_slug", state.slug);
    localStorage.setItem("sofra_session_role", "terminal");
  } catch {
    // ignore
  }
}

export function clearTerminalToken(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(TERMINAL_TOKEN_KEY);
    if (localStorage.getItem("sofra_session_role") === "terminal") {
      localStorage.removeItem("sofra_session_role");
    }
    localStorage.removeItem("sofra_pin_session_pos");
    localStorage.removeItem("sofra_pin_session_kds");
    localStorage.removeItem("sofra_pin_session_queue");
  } catch {
    // ignore
  }
}

export function getTerminalPrimaryScreen(terminal: TerminalTokenState): TerminalScreen {
  if (terminal.allowedScreens.includes("pos")) return "pos";
  if (terminal.allowedScreens.includes("kds")) return "kds";
  return "queue";
}

export function readTempManagerElevation(): TempManagerElevation | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(TEMP_MANAGER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TempManagerElevation>;
    const now = Date.now();
    if (
      typeof parsed.slug !== "string" ||
      !parsed.slug.trim() ||
      typeof parsed.lastActivityAt !== "number" ||
      typeof parsed.expiresAt !== "number"
    ) {
      sessionStorage.removeItem(TEMP_MANAGER_SESSION_KEY);
      return null;
    }
    if (now > parsed.expiresAt || now - parsed.lastActivityAt > TEMP_MANAGER_IDLE_MS) {
      sessionStorage.removeItem(TEMP_MANAGER_SESSION_KEY);
      return null;
    }
    return {
      slug: parsed.slug.trim().toLowerCase(),
      elevatedAt: Number(parsed.elevatedAt) || now,
      lastActivityAt: parsed.lastActivityAt,
      expiresAt: parsed.expiresAt,
      isDemo: Boolean(parsed.isDemo),
    };
  } catch {
    return null;
  }
}

export function writeTempManagerElevation(slug: string, isDemo = false): TempManagerElevation {
  const now = Date.now();
  const state: TempManagerElevation = {
    slug: slug.trim().toLowerCase(),
    elevatedAt: now,
    lastActivityAt: now,
    expiresAt: now + TEMP_MANAGER_IDLE_MS,
    isDemo,
  };
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(TEMP_MANAGER_SESSION_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }
  return state;
}

export function touchTempManagerElevation(): TempManagerElevation | null {
  const current = readTempManagerElevation();
  if (!current) return null;
  const now = Date.now();
  const updated: TempManagerElevation = {
    ...current,
    lastActivityAt: now,
    expiresAt: now + TEMP_MANAGER_IDLE_MS,
  };
  try {
    sessionStorage.setItem(TEMP_MANAGER_SESSION_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function clearTempManagerElevation(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(TEMP_MANAGER_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function maskEmailAddress(email?: string | null): string {
  const clean = (email || "").trim();
  const at = clean.indexOf("@");
  if (at <= 0) return "***";
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, Math.min(6, local.length - visible.length || 3)))}@${domain}`;
}
