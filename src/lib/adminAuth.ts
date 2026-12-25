import { fetchTenantState } from "@/lib/supabaseRest";
import { extractVerifiedSessionSlug, verifyAdminSessionToken } from "@/lib/security";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

/**
 * Verifies whether the request carries a valid Super Admin (`sofra_admin_session`) cookie.
 */
export async function isAuthorizedSuperAdmin(cookieHeader: string | null): Promise<boolean> {
  if (!cookieHeader || !cookieHeader.includes("sofra_admin_session=")) return false;
  const defaultUser = (process.env.ADMIN_DEFAULT_USER || "Mena_828").trim();
  if (verifyAdminSessionToken(cookieHeader, defaultUser)) return true;
  const adminRow = await fetchTenantState<{ username?: string }>(ADMIN_ROW_SLUG).catch(() => null);
  const storedUser = adminRow?.state?.username?.trim();
  if (storedUser && verifyAdminSessionToken(cookieHeader, storedUser)) return true;
  return false;
}

export interface AuthContext {
  isAdmin: boolean;
  sessionSlug: string | null;
}

export async function getRequestAuthContext(cookieHeader: string | null): Promise<AuthContext> {
  const sessionSlug = extractVerifiedSessionSlug(cookieHeader);
  const isAdmin = await isAuthorizedSuperAdmin(cookieHeader);
  return { isAdmin, sessionSlug };
}
