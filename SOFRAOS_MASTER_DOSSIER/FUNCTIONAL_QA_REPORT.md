# SofraOS — Functional QA & Readiness Report

> **Verification Basis:** Production build (`next build` — 23/23 routes passing with zero TypeScript errors) + live Playwright browser inspection across Desktop (`1440×900`) and Mobile (`390×844` / `375×812`).

---

## 1. Build & Route Verification Summary

- **Framework Build:** `.\node_modules\.bin\next.cmd build` compiled cleanly (`0` TypeScript errors, `23/23` routes generated).
- **Verified Static & Dynamic Routes:** `/`, `/auth`, `/dashboard`, `/pos`, `/kds`, `/queue`, `/admin`, `/gps-sync`, `/m/[slug]`, and all 11 `/api/*` endpoints.

---

## 2. Module-by-Module QA Matrix

| Module | Verified Working | Known Limitations / Needs External Config |
|---|---|---|
| **Marketing Landing (`/`)** | Glassmorphic header, `SofraWordmark` + `SofraGlassCrest`, Hero, Live Demo Console, ROI Calculator, 3-Tier Pricing, Footer, Melor AI 3D orb, PWA install | None |
| **Onboarding (`AuthSubscriptionModal`)** | +20 11-digit Egypt phone validation, Gmail validation, duplicate email/phone `409` check, 6-digit OTP, InstaPay/Vodafone Cash + WhatsApp checkout | Email OTP requires `BREVO_API_KEY` (or verified Resend domain) in Vercel to send real emails to arbitrary addresses; otherwise shows `demoCode` fallback |
| **Digital Menu (`/m/[slug]`)** | 3 templates, addons, cart, free gift progress bar, 3-layer dine-in security (Geofence, PIN, Rate Limit), waiter calls, Sofra AI, per-restaurant PWA manifest | Indoor GPS accuracy depends on client device |
| **Cloud POS (`/pos`)** | Dark grid theme, live order chimes, quick-call & copy customer phone card, strict print-before-accept, 58mm/80mm dual-copy ESC/POS, auto-reconnect `serial.getPorts()`, CSV export, mobile top-under-header notifications | Raw Wi-Fi IP printing from HTTPS browser requires OS spooler (`kiosk-browser` mode) |
| **Owner Dashboard (`/dashboard`)** | 10 management tabs, single-line `max-w-[1600px]` header, Z-Report, QR table & GPS pairing generator, plan gating (`Starter/PRO/ULTRA`), Melor AI, WhatsApp support | Requires Supabase SQL Editor execution of latest `schema.sql` indexes on production DB |
| **KDS & Queue (`/kds`, `/queue`)** | Fixed-grid kitchen cards with timers, TV lobby order board, PIN gate session persistence | Gated to `ULTRA` / override |
| **Super Admin (`/admin`)** | Login, 4-digit PIN lock on settings, exact-day subscription control, feature overrides, impersonation, global broadcast, DB size & cleanup, CSV export, Admin AI | Requires `ADMIN_RECOVERY_KEY`, `GEMINI_API_KEY`, and `RESEND_API_KEY`/`BREVO_API_KEY` in Vercel |
| **Firebase Phone OTP (`firebaseOtp.ts`)** | Simulation fallback works | Real SMS OTP requires configuring `NEXT_PUBLIC_FIREBASE_*` keys |
