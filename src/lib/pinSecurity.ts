/**
 * Client-safe salted SHA-256 hashing & verification for POS managerPasscode.
 * Prevents storing raw plaintext PINs in localStorage/state while working offline.
 */

export function isHashedManagerPin(stored?: string): boolean {
  return Boolean(stored && stored.startsWith("sha256$"));
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic mixing when subtle crypto is unavailable (non-HTTPS local dev)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export async function hashManagerPin(pin: string, slug: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return "";
  const salt = `${slug || "sofra"}-${Math.random().toString(36).slice(2, 8)}`;
  const hash = await sha256Hex(`${salt}:${clean}`);
  return `sha256$${salt}$${hash}`;
}

export async function verifyManagerPin(
  enteredPin: string,
  storedPin?: string
): Promise<boolean> {
  const clean = enteredPin.trim();
  const stored = (storedPin || "").trim();
  if (!clean || !stored) return false;
  if (stored.startsWith("sha256$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    const actual = await sha256Hex(`${salt}:${clean}`);
    return actual === expected;
  }
  return clean === stored;
}
