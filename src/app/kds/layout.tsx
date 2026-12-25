import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "سُفرة KDS — شاشة المطبخ",
  manifest: "/api/manifest?screen=kds",
};

export default function KdsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
