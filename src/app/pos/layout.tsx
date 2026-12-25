import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "كاشير سُفرة — POS",
  description: "شاشة الكاشير السحابية المستقلة لإدارة الطلبات والطباعة الحرارية",
  manifest: "/pos-manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "POS سُفرة",
  },
};

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
