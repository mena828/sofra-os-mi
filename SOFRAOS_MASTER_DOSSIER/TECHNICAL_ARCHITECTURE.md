# SofraOS — Technical Architecture Documentation

> **Document Scope:** Verified source-level technical architecture of `SofraOS_MI` (`Next.js 16.5.3` + `React 19.3.1` + `Supabase` + `Gemini API` + `PWA`), inspected in read-only mode.

---

## 1. Technology Stack Overview

| Layer | Technology / Library | Version / Details | Source Evidence |
|---|---|---|---|
| **Frontend Framework** | Next.js (App Router, Turbopack) | `16.5.3` | `package.json`, `next.config.ts` |
| **UI Runtime** | React & React DOM | `19.3.1` | `package.json` |
| **Language** | TypeScript | `^5` | `package.json`, `tsconfig.json` |
| **Styling** | Tailwind CSS v4 + Custom Glass CSS | `4.3.3` | `package.json`, `src/app/globals.css` |
| **Animation** | Framer Motion | `^15.0.3` | `package.json` |
| **Icons & QR** | `lucide-react`, `qrcode.react` | `^1.95.0`, `^4.2.0` | `package.json` |
| **Database & Realtime** | Supabase PostgreSQL (REST + Realtime) | JSONB multi-tenant schema | `supabase/schema.sql`, `src/lib/supabaseRest.ts` |
| **AI Integrations** | Google Gemini API (with local fallback) | `GEMINI_API_KEY` | `src/app/api/melor-ai/route.ts`, `sofra-ai/route.ts`, `import-menu/route.ts`, `admin-ai/route.ts` |
| **Email / OTP** | Brevo HTTP API & Resend API (with sandbox fallback) | `BREVO_API_KEY`, `RESEND_API_KEY` | `src/app/api/email-otp/route.ts`, `src/app/api/admin/route.ts` |
| **Thermal Printing** | WebSerial ESC/POS (`80mm`/`58mm`) + CSS `@media print` | Dual-copy cut (`GS V`) | `src/lib/escpos.ts`, `src/components/ThermalReceipt80mm.tsx` |
| **PWA / Offline Shell** | Web App Manifest + Network-First Service Worker | Dynamic per-tenant `/api/manifest` | `public/sw.js`, `public/manifest.json`, `src/app/api/manifest/route.ts` |
| **Deployment** | Vercel (GitHub CI/CD auto-deploy from `main`) | `sofra-os-mi.vercel.app` | Environment & repository configuration |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Applications (Browser & Standalone PWA)"]
        LP["Landing Page (/)"]
        MENU["Digital QR Menu (/m/[slug])"]
        POS["Cloud POS Terminal (/pos)"]
        DASH["Owner Dashboard (/dashboard)"]
        KDS["Kitchen Display (/kds)"]
        QUEUE["Lobby Queue TV (/queue)"]
        ADMIN["Super Admin Console (/admin)"]
    end

    subgraph StateSync["Client State & Realtime Sync"]
        CTX["SofraProvider (src/lib/store.tsx)"]
        LS["localStorage + BroadcastChannel"]
        SW["Service Worker (/sw.js)"]
    end

    subgraph NextAPI["Next.js App Router API Layer (/api/*)"]
        TSYNC["/api/tenant-sync"]
        AUTH["/api/auth-restaurant"]
        OTP["/api/email-otp"]
        ADM["/api/admin & /api/platform-config"]
        AI["/api/melor-ai, /sofra-ai, /import-menu, /admin-ai"]
        GPS["/api/gps-sync"]
        MAN["/api/manifest"]
    end

    subgraph External["External Cloud & Hardware Services"]
        SB[("Supabase PostgreSQL\nsofra_tenants & sofra_gps_pairs")]
        GEM["Google Gemini API"]
        MAIL["Brevo / Resend Email API"]
        PRN["80mm/58mm Thermal Printer\n(WebSerial / OS Spooler)"]
    end

    Clients --> CTX
    CTX <--> LS
    Clients --> SW
    CTX <--> TSYNC
    Clients --> AUTH & OTP & ADM & AI & GPS
    MENU --> MAN
    TSYNC <--> SB
    AUTH <--> SB
    ADM <--> SB
    GPS <--> SB
    AI --> GEM
    OTP --> MAIL
    ADM --> MAIL
    POS --> PRN
```

---

## 3. Sanitized Project Directory Structure

```text
SofraOS_MI/
├── public/
│   ├── fonts/                  # HamdyV2Bold.ttf, agoka.otf
│   ├── icons/                  # icon-192.png, icon-512.png (PWA)
│   ├── images/                 # logo.jpg, mena-avatar.jpg, demo food/banner images
│   ├── manifest.json           # Root PWA manifest
│   └── sw.js                   # Network-first Service Worker (skips /api/)
├── supabase/
│   └── schema.sql              # sofra_tenants, sofra_gps_pairs, indexes, RLS, Realtime
└── src/
    ├── app/
    │   ├── layout.tsx          # Root HTML (lang="ar", dir="rtl"), fonts, SofraProvider, PWA script
    │   ├── globals.css         # Tailwind v4 + glassmorphism + 80mm @media print
    │   ├── page.tsx            # Marketing landing page + live demo + calculator + pricing
    │   ├── auth/page.tsx       # Auth entry route
    │   ├── dashboard/page.tsx  # Restaurant owner control panel (10 tabs)
    │   ├── pos/page.tsx        # Cashier POS terminal + ESC/POS printer + CSV export
    │   ├── kds/page.tsx        # Kitchen Display System
    │   ├── queue/page.tsx      # Customer TV lobby order status screen
    │   ├── admin/page.tsx      # Super Admin / Developer platform console
    │   ├── gps-sync/page.tsx   # Mobile QR GPS pairing page
    │   ├── m/[slug]/
    │   │   ├── layout.tsx      # Dynamic per-tenant PWA manifest metadata
    │   │   └── page.tsx        # Customer 3D digital menu, cart, geofence, waiter calls
    │   └── api/
    │       ├── admin/route.ts
    │       ├── admin-ai/route.ts
    │       ├── auth-restaurant/route.ts
    │       ├── email-otp/route.ts
    │       ├── gps-sync/route.ts
    │       ├── import-menu/route.ts
    │       ├── manifest/route.ts
    │       ├── melor-ai/route.ts
    │       ├── platform-config/route.ts
    │       ├── sofra-ai/route.ts
    │       └── tenant-sync/route.ts
    ├── components/
    │   ├── AnimatedCheck3D.tsx
    │   ├── AuthSubscriptionModal.tsx
    │   ├── MelorAiWidget.tsx
    │   ├── PwaInstallButton.tsx
    │   ├── ScreenPinGate.tsx
    │   ├── SofraAiWidget.tsx
    │   ├── SofraWordmark.tsx
    │   └── ThermalReceipt80mm.tsx
    └── lib/
        ├── escpos.ts           # Raw ESC/POS binary receipt builder (58mm/80mm)
        ├── firebaseOtp.ts      # Firebase Phone Auth wrapper (simulation fallback if unconfigured)
        ├── imageUtils.ts       # Client-side image compression
        ├── seed.ts             # Default Nile Grill — Aswan demo seed data
        ├── store.tsx           # SofraProvider global context + sync + audio chimes
        ├── supabaseRest.ts     # Supabase REST API client + O(1) indexed queries
        └── types.ts            # Core TypeScript domain interfaces
```

---

## 4. State Management, Sync & Error Handling

1. **Client State (`src/lib/store.tsx`):**
   - `SofraProvider` manages the active restaurant's `PersistedState` (`restaurant`, `categories`, `menuItems`, `orders`, `waiterCalls`, `shift`, `staffAccounts`, `nextOrderNumber`).
   - State is persisted locally to `localStorage` (`sofra_os_state_v1`), broadcast across browser tabs via `BroadcastChannel("sofra_os_realtime_sync")`, and synced to Supabase via `/api/tenant-sync`.
   - `pruneStateForStorage()` retains **all active orders** plus the **latest 80 archived (`completed`/`rejected`) orders** and **latest 5 resolved waiter calls** to keep each tenant row lightweight.
2. **Bandwidth-Optimized Sync (`/api/tenant-sync`):**
   - Supports `?since=<updatedAt>` conditional polling so unchanged polls return a 17-byte JSON flag (`changed: false`).
3. **Graceful Degradation:**
   - Every AI route (`melor-ai`, `sofra-ai`, `import-menu`) includes deterministic local fallback logic when `GEMINI_API_KEY` is absent or rate-limited.
   - `email-otp` includes a Brevo API primary path, Resend API secondary path, and a `demoCode` fallback when running without a verified sending domain.
