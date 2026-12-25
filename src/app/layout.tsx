import React, { Suspense } from "react";
import type { Metadata } from "next";
import Script from "next/script";
import { Cairo, Tajawal, IBM_Plex_Sans_Arabic, Readex_Pro } from "next/font/google";
import "./globals.css";
import { SofraProvider } from "@/lib/store";
import { SofraRouteTransition } from "@/components/SofraRouteTransition";
import { DemoActiveSessionBanner } from "@/components/DemoActiveSessionBanner";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  weight: ["400", "500", "600", "700", "800"],
});

const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  variable: "--font-tajawal",
  weight: ["400", "500", "700", "800"],
});

const ibmPlex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  variable: "--font-ibm",
  weight: ["400", "500", "600", "700"],
});

const readex = Readex_Pro({
  subsets: ["arabic", "latin"],
  variable: "--font-readex",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "سُفرة | SofraOS — نظام إدارة المطاعم والمنيو الذكي",
  description:
    "منصة SaaS سحابية لمطاعم وكافيهات مصر والوطن العربي: منيو 3D ذكي، كاشير سحابي، طباعة حرارية 80mm، وشاشة مطبخ بدون عمولات.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SofraOS",
  },
  icons: {
    icon: "/images/logo.jpg",
    apple: "/images/logo.jpg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${cairo.variable} ${tajawal.variable} ${ibmPlex.variable} ${readex.variable} dark`}
    >
      <body className="font-cairo antialiased bg-[#09090B] text-zinc-100 min-h-screen selection:bg-amber-500/30 selection:text-amber-200">
        <Script id="pwa-prompt-capture" strategy="beforeInteractive">
          {process.env.NODE_ENV === "production"
            ? `window.addEventListener('beforeinstallprompt', function(e) { e.preventDefault(); window.__sofraDeferredPrompt = e; window.dispatchEvent(new Event('sofra-pwa-prompt-ready')); }); if ('serviceWorker' in navigator) { window.addEventListener('load', function() { navigator.serviceWorker.register('/sw.js').catch(function(){}); }); }`
            : `window.addEventListener('beforeinstallprompt', function(e) { e.preventDefault(); window.__sofraDeferredPrompt = e; window.dispatchEvent(new Event('sofra-pwa-prompt-ready')); });`}
        </Script>
        <SofraProvider>
          <Suspense fallback={null}>
            <DemoActiveSessionBanner />
          </Suspense>
          <SofraRouteTransition />
          {children}
        </SofraProvider>
      </body>
    </html>
  );
}
