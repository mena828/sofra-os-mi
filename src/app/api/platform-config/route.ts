import { NextResponse } from "next/server";
import { fetchTenantState } from "@/lib/supabaseRest";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminPlatformRow {
  paymentNumber?: string;
  walletNumber?: string;
  instapayHandle?: string;
  paymentName?: string;
  allowRegistrations?: boolean;
  platformAnnouncement?: string;
}

export async function GET() {
  const remote = await fetchTenantState<AdminPlatformRow>(ADMIN_ROW_SLUG);
  const s = remote?.state;
  return NextResponse.json(
    {
      instapayNumber: s?.paymentNumber || "01282892924",
      walletNumber: s?.walletNumber || "01064434517",
      instapayHandle: s?.instapayHandle || "",
      paymentName: s?.paymentName || "مينا عماد",
      allowRegistrations: s?.allowRegistrations !== false,
      platformAnnouncement: s?.platformAnnouncement || "",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
