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
  metadataBase: new URL("https://sofra-os-mi.vercel.app"),
  title: "سُفرة من أسوان | نظام تشغيل المطاعم والكافيهات",
  description:
    "نظام تشغيل المطاعم والكافيهات — منيو QR، كاشير، شاشة مطبخ / بار، طابور انتظار، وتنبيهات لحظية",
  manifest: "/manifest.json?v=2",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SofraOS",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "سُفرة من أسوان | نظام تشغيل المطاعم والكافيهات",
    description:
      "نظام تشغيل المطاعم والكافيهات — منيو QR، كاشير، شاشة مطبخ / بار، طابور انتظار، وتنبيهات لحظية",
    url: "https://sofra-os-mi.vercel.app",
    siteName: "سُفرة من أسوان",
    locale: "ar_EG",
    type: "website",
    images: [
      {
        url: "/og-image.jpg?v=3",
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "سُفرة من أسوان — نظام مطعمك أو كافيهك كامل في شاشة واحدة",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "سُفرة من أسوان | نظام تشغيل المطاعم والكافيهات",
    description:
      "نظام تشغيل المطاعم والكافيهات — منيو QR، كاشير، شاشة مطبخ / بار، طابور انتظار، وتنبيهات لحظية",
    images: ["/og-image.jpg?v=3"],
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
