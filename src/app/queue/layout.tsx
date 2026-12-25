import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "سُفرة Queue — شاشة انتظار العملاء",
  manifest: "/api/manifest?screen=queue",
};

export default function QueueLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
