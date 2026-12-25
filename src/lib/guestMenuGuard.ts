export const LAST_GUEST_MENU_KEY = "sofra_last_guest_menu";
export const LAST_GUEST_MENU_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface LastGuestMenuEntry {
  slug: string;
  name: string;
  tableNumber?: number;
  tableSessionId?: string;
  visitedAtIso: string;
}

export function isOwnerOrAdminSessionActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem("sofra_admin_active") === "1") return true;
    const activeSlug = localStorage.getItem("sofra_active_slug");
    if (activeSlug && activeSlug !== "nile-grill") return true;
  } catch {
    // ignore
  }
  return false;
}

export function saveLastGuestMenu(
  entry: Omit<LastGuestMenuEntry, "visitedAtIso">
): void {
  if (typeof window === "undefined") return;
  if (!entry.slug || entry.slug === "nile-grill") return;
  if (isOwnerOrAdminSessionActive()) return;
  try {
    const payload: LastGuestMenuEntry = {
      ...entry,
      visitedAtIso: new Date().toISOString(),
    };
    localStorage.setItem(LAST_GUEST_MENU_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function readLastGuestMenu(): LastGuestMenuEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LAST_GUEST_MENU_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastGuestMenuEntry>;
    if (!parsed?.slug || parsed.slug === "nile-grill" || !parsed.visitedAtIso) {
      localStorage.removeItem(LAST_GUEST_MENU_KEY);
      return null;
    }
    const visitedMs = Date.parse(parsed.visitedAtIso);
    if (
      !Number.isFinite(visitedMs) ||
      Date.now() - visitedMs > LAST_GUEST_MENU_TTL_MS
    ) {
      localStorage.removeItem(LAST_GUEST_MENU_KEY);
      return null;
    }
    return {
      slug: parsed.slug,
      name: parsed.name || parsed.slug,
      tableNumber: parsed.tableNumber,
      tableSessionId: parsed.tableSessionId,
      visitedAtIso: parsed.visitedAtIso,
    };
  } catch {
    return null;
  }
}

export function clearLastGuestMenu(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LAST_GUEST_MENU_KEY);
  } catch {
    // ignore
  }
}
