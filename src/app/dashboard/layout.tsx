import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "سُفرة — لوحة تحكم المدير",
  manifest: "/api/manifest?screen=dashboard",
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
