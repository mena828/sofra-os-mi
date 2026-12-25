import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "سُفرة POS — الكاشير السحابي",
  manifest: "/api/manifest?screen=pos",
};

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
