# SofraOS — Claude AI Technical & Business Handoff

> **Purpose:** Concise, high-signal briefing enabling another AI system (such as Claude) to understand, audit, or extend **SofraOS** accurately without hallucinating unimplemented features.

## 1. What SofraOS Is
- **Product:** `سُفرة | SofraOS` — a multi-tenant SaaS Restaurant Management & 3D Digital QR Menu platform built for Egypt and MENA (`Next.js 16.5.3` App Router + `React 19.3.1` + `TypeScript` + `Tailwind CSS v4` + `Supabase PostgreSQL` + `Google Gemini API`).
- **Workspace:** `C:\Users\MENA\OneDrive\Desktop\SofraOS_MI` | **Production URL:** `https://sofra-os-mi.vercel.app`.

## 2. Core Architecture & Key Files
- **Global State & Sync:** `src/lib/store.tsx` (`SofraProvider` syncing `localStorage`, `BroadcastChannel`, `/api/tenant-sync`, and Supabase Realtime). Keeps all active orders + latest 80 archived orders.
- **Database (`supabase/schema.sql`, `src/lib/supabaseRest.ts`):** Two tables: `sofra_tenants (slug PK, state JSONB, updated_at)` (including `__sofra_super_admin__`) and `sofra_gps_pairs (pair_id PK, lat, lng, accuracy, created_at)`.
- **Main Routes:** `/` (Landing + Demo + Calculator + Melor AI), `/m/[slug]` (3D Menu + Geofence/PIN/Rate-Limit + Waiter Calls + Sofra AI), `/pos` (Cloud POS + strict print-before-accept 58mm/80mm ESC/POS + CSV export), `/dashboard` (10-tab Owner Panel), `/kds` (Kitchen Display), `/queue` (Lobby TV), `/admin` (Super Admin Console), `/gps-sync` (Mobile QR GPS capture).
- **PWA Architecture:** `public/sw.js` (Network-first, skips `/api/`) + `/api/manifest` (generates independent per-restaurant manifests for `/m/[slug]` and screens).

## 3. Business Model & Current Readiness
- **Pricing:** `Sofra-Starter` (0 EGP/mo view-only), `سُفرة PRO` (499 EGP/mo, 4,788 EGP/yr), `سُفرة ULTRA` (1,199 EGP/mo, 11,508 EGP/yr) — 0% order commission.
- **Verified P0 Pre-Launch Gaps (see `SECURITY_AND_SCALABILITY.md`):**
  1. Tighten permissive Supabase `anon` RLS policies and move writes behind authenticated server endpoints using `SUPABASE_SERVICE_ROLE_KEY`.
  2. Hash `ownerPassword` and `StaffAccount.password` (currently plaintext in JSONB).
  3. Set `BREVO_API_KEY` (or verified Resend domain) in Vercel for live OTP emails to arbitrary customer addresses.
  4. `src/lib/firebaseOtp.ts` is in simulation mode unless `NEXT_PUBLIC_FIREBASE_*` env vars are configured.

## 4. Document Index
See `README.md` or `SOFRAOS_MASTER_DOSSIER.md` for links to all 16 technical, business, and visual asset documents.
