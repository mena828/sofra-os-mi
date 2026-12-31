import crypto from "crypto";

function getSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sofra-session-fallback-secret"
  );
}

/**
 * Hash a password using Node's built-in scrypt with a random 16-byte salt.
 */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verify a password against either a hashed (`scrypt$salt$hash`) or legacy plaintext value.
 */
export function verifyPassword(plain: string, stored: string): boolean {
  if (!plain || !stored) return false;
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  const a = Buffer.from(plain);
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Create a signed HMAC session token for an authenticated restaurant owner.
 */
export function createSessionToken(slug: string, sessionVersion = 1): string {
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  const ver = Math.max(1, Math.floor(Number(sessionVersion) || 1));
  const payload = `${slug}|${exp}|${ver}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("hex");
  return Buffer.from(`${payload}|${sig}`).toString("base64url");
}

export function verifySessionToken(
  cookieHeader: string | null,
  expectedSlug: string,
  expectedSessionVersion?: number
): boolean {
  if (!cookieHeader || !expectedSlug) return false;
  const match = cookieHeader.match(/(?:^|;\s*)sofra_session=([^;]+)/);
  if (!match) return false;
  try {
    const decoded = Buffer.from(match[1], "base64url").toString("utf8");
    const parts = decoded.split("|");
    let slug = "";
    let expStr = "";
    let verStr = "";
    let sig = "";
    let signedPayload = "";
    if (parts.length === 3) {
      [slug, expStr, sig] = parts;
      verStr = "1";
      signedPayload = `${slug}|${expStr}`;
    } else if (parts.length === 4) {
      [slug, expStr, verStr, sig] = parts;
      signedPayload = `${slug}|${expStr}|${verStr}`;
    } else {
      return false;
    }
    if (!slug || !expStr || !sig || slug !== expectedSlug) return false;
    if (Date.now() > Number(expStr)) return false;
    const expectedSig = crypto
      .createHmac("sha256", getSecret())
      .update(signedPayload)
      .digest("hex");
    const sigOk =
      sig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
    if (!sigOk) return false;
    if (typeof expectedSessionVersion === "number" && expectedSessionVersion > 1) {
      const tokenVer = Number(verStr) || 1;
      if (tokenVer < expectedSessionVersion) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extract Bearer token from `Authorization: Bearer ...` header when present (used by mobile clients).
 */
export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  return token || null;
}

/**
 * Verify a session from either `Authorization: Bearer <token>` (Expo mobile app)
 * or `sofra_session` HttpOnly cookie (web browser).
 */
export function verifySessionFromRequest(
  req: Request,
  expectedSlug: string,
  expectedSessionVersion?: number
): boolean {
  const bearer = extractBearerToken(req);
  if (
    bearer &&
    verifySessionToken(`sofra_session=${bearer}`, expectedSlug, expectedSessionVersion)
  ) {
    return true;
  }
  return verifySessionToken(req.headers.get("cookie"), expectedSlug, expectedSessionVersion);
}

/**
 * Extract and verify the tenant slug from a `sofra_session` cookie without knowing the slug beforehand.
 */
export function extractVerifiedSessionSlug(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)sofra_session=([^;]+)/);
  if (!match) return null;
  try {
    const decoded = Buffer.from(match[1], "base64url").toString("utf8");
    const [slug] = decoded.split("|");
    if (!slug) return null;
    return verifySessionToken(cookieHeader, slug) ? slug : null;
  } catch {
    return null;
  }
}

/**
 * Create a signed HMAC session token for the Super Admin (/admin) HttpOnly cookie.
 */
export function createAdminSessionToken(username: string): string {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const payload = `admin|${username}|${exp}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("hex");
  return Buffer.from(`${payload}|${sig}`).toString("base64url");
}

export function verifyAdminSessionToken(cookieHeader: string | null, expectedUsername: string): boolean {
  if (!cookieHeader || !expectedUsername) return false;
  const match = cookieHeader.match(/(?:^|;\s*)sofra_admin_session=([^;]+)/);
  if (!match) return false;
  try {
    const decoded = Buffer.from(match[1], "base64url").toString("utf8");
    const [role, username, expStr, sig] = decoded.split("|");
    if (role !== "admin" || !username || !expStr || !sig || username !== expectedUsername) return false;
    if (Date.now() > Number(expStr)) return false;
    const expectedSig = crypto
      .createHmac("sha256", getSecret())
      .update(`admin|${username}|${expStr}`)
      .digest("hex");
    return (
      sig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    );
  } catch {
    return false;
  }
}

/**
 * Create a signed HMAC token for a branch-locked paired terminal (/terminal -> /pos, /kds, /queue).
 */
export function createTerminalToken(
  slug: string,
  terminalId: string,
  allowedScreens: string[]
): string {
  const cleanSlug = slug.trim().toLowerCase();
  const cleanId = terminalId.trim();
  const screens = allowedScreens
    .filter((s) => s === "pos" || s === "kds" || s === "queue")
    .join(",");
  const iat = Date.now();
  const payload = `term|${cleanSlug}|${cleanId}|${screens}|${iat}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("hex");
  return Buffer.from(`${payload}|${sig}`).toString("base64url");
}

export interface VerifiedTerminalPayload {
  slug: string;
  terminalId: string;
  allowedScreens: Array<"pos" | "kds" | "queue">;
  iat: number;
}

export function verifyTerminalToken(
  rawToken: string | null | undefined,
  expectedSlug?: string
): VerifiedTerminalPayload | null {
  const token = (rawToken || "").trim();
  if (!token) return null;
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split("|");
    if (parts.length !== 6) return null;
    const [kind, slug, terminalId, screensRaw, iatStr, sig] = parts;
    if (kind !== "term" || !slug || !terminalId || !screensRaw || !iatStr || !sig) {
      return null;
    }
    if (expectedSlug && slug !== expectedSlug.trim().toLowerCase()) {
      return null;
    }
    const payload = `term|${slug}|${terminalId}|${screensRaw}|${iatStr}`;
    const expectedSig = crypto
      .createHmac("sha256", getSecret())
      .update(payload)
      .digest("hex");
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    ) {
      return null;
    }
    const allowedScreens = screensRaw
      .split(",")
      .filter((s): s is "pos" | "kds" | "queue" => s === "pos" || s === "kds" || s === "queue");
    if (allowedScreens.length === 0) return null;
    return { slug, terminalId, allowedScreens, iat: Number(iatStr) || 0 };
  } catch {
    return null;
  }
}

/**
 * Constant-time string equality comparison using SHA-256 digests so length never leaks.
 */
export function safeTimingEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Strip sensitive credentials before returning tenant state over public GET sync.
 * When `isOwnerOrAdmin` is false, also strips PII (ownerEmail, ownerPhone, PINs, private logs).
 */
export function sanitizeTenantState<T extends Record<string, unknown>>(
  state: T,
  isOwnerOrAdmin = false,
  isPairedTerminal = false,
  ownerOrderKey?: string
): T {
  if (!state || typeof state !== "object") return state;
  const clone = { ...state } as Record<string, unknown>;
  // Never leak one-time approval code hashes, pairing code hashes, or owner account OTP hashes to any client
  delete clone.posApprovalCodes;
  delete clone.ownerAccountOtp;
  delete clone.terminalPairingCodes;
  if (!isOwnerOrAdmin) {
    delete clone.pushSubscriptions;
    delete clone.pairedTerminals;
  }
  if (!isOwnerOrAdmin && !isPairedTerminal) {
    // Strip all private operational logs, expenses, shift history, staff names & messages from public guest fetches (/m/[slug])
    delete clone.shiftTimeline;
    delete clone.auditLogs;
    delete clone.deviceSessions;
    delete clone.cashierMessages;
    delete clone.dailyShiftSummaries;
    delete clone.cancellationRequests;
    delete clone.staffAccounts;
    if (clone.shift && typeof clone.shift === "object") {
      const sh = clone.shift as Record<string, unknown>;
      clone.shift = { isOpen: Boolean(sh.isOpen) };
    }
    // Redact table session PINs for other guests unless caller owns the session via client_order_id
    const ordersArr = Array.isArray(clone.orders) ? (clone.orders as Array<Record<string, unknown>>) : [];
    const allowedSessionIds = new Set<string>();
    const allowedTables = new Set<string>();
    if (ownerOrderKey) {
      for (const o of ordersArr) {
        if (o && typeof o === "object" && o.client_order_id === ownerOrderKey) {
          if (o.tableSessionId) allowedSessionIds.add(String(o.tableSessionId));
          if (o.tableNumber !== undefined) allowedTables.add(String(o.tableNumber));
        }
      }
    }
    if (ordersArr.length > 0) {
      clone.orders = ordersArr.map((o) => {
        if (!o || typeof o !== "object") return o;
        const canSeePin =
          (o.tableSessionId && allowedSessionIds.has(String(o.tableSessionId))) ||
          (o.client_order_id && ownerOrderKey && o.client_order_id === ownerOrderKey);
        if (!canSeePin && "tableSessionPin" in o) {
          const copy = { ...o };
          delete copy.tableSessionPin;
          return copy;
        }
        return o;
      });
    }
    if (clone.tableSessions && typeof clone.tableSessions === "object") {
      const tsMap = clone.tableSessions as Record<string, Record<string, unknown>>;
      const sanitizedTs: Record<string, Record<string, unknown>> = {};
      for (const [key, val] of Object.entries(tsMap)) {
        if (!val || typeof val !== "object") continue;
        const canSee =
          allowedTables.has(key) ||
          (val.tableSessionId && allowedSessionIds.has(String(val.tableSessionId)));
        if (canSee) {
          sanitizedTs[key] = { ...val };
        } else {
          const copy = { ...val };
          delete copy.sessionPin;
          sanitizedTs[key] = copy;
        }
      }
      clone.tableSessions = sanitizedTs;
    }
  }
  if (clone.restaurant && typeof clone.restaurant === "object") {
    const rest = { ...(clone.restaurant as Record<string, unknown>) };
    delete rest.ownerPassword;
    if (!isOwnerOrAdmin) {
      delete rest.ownerEmail;
      delete rest.ownerPhone;
      if (!isPairedTerminal) {
        delete rest.managerPasscode;
        delete rest.screenPins;
      }
    }
    clone.restaurant = rest;
  }
  if (Array.isArray(clone.staffAccounts)) {
    clone.staffAccounts = clone.staffAccounts.map((s) => {
      if (s && typeof s === "object") {
        const copy = { ...(s as Record<string, unknown>) };
        delete copy.password;
        return copy;
      }
      return s;
    });
  }
  return clone as T;
}
