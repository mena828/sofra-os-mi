# SofraOS — UI/UX Design System Documentation

> **Source Basis:** `src/app/globals.css`, `src/app/layout.tsx`, `src/components/SofraWordmark.tsx`, `src/app/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/pos/page.tsx`, `src/app/admin/page.tsx`.

---

## 1. Visual Identity & Color Tokens

SofraOS uses an **Executive Dark Glassmorphic** design language anchored by deep obsidian backgrounds, metallic champagne-gold accents, and emerald live-status indicators.

| Token Role | CSS / Tailwind Value | HEX / RGB | Usage |
|---|---|---|---|
| **Primary Background** | `--background` / `bg-[#09090b]` | `#09090B` / `rgb(9, 9, 11)` | Root body background |
| **Deep POS / Hero Background** | `bg-[#050609]` / `bg-[#070709]` | `#050609`, `#070709` | POS terminal & landing page |
| **Surface / Card** | `--card` / `bg-[#0B0D13]` / `bg-[#0A0D14]` | `#0B0D13`, `#0A0D14` | Glassmorphic headers, sidebars, KPI cards |
| **Primary Brand Accent (Gold)** | `--accent` / `amber-400`, `amber-500` | `#FBBF24`, `#F59E0B` | Primary CTAs, active tabs, brand highlights |
| **Metallic Gold Crest Gradient** | `#FFF3C4` → `#E5B85B` → `#A6701A` | `rgb(255,243,196)` → `rgb(166,112,26)` | `"سُفرة من أسوان"` wordmark & glass cloche crest |
| **Live / Success Accent (Emerald)** | `emerald-400`, `emerald-500` | `#34D399`, `#10B981` | Live status dots, Nile wave, POS accept button |
| **Alert / Error Accent (Rose)** | `rose-400`, `rose-500` | `#FB7185`, `#F43F5E` | Reject order, printer disconnected, suspended alerts |
| **Info Accent (Sky)** | `sky-300`, `sky-400` | `#7DD3FC`, `#38BDF8` | Delivery customer info card, WhatsApp support |
| **Primary Text** | `--foreground` / `text-zinc-100`, `text-white` | `#F4F4F5`, `#FFFFFF` | Headings and primary labels |
| **Muted Text** | `text-zinc-400`, `text-zinc-500` | `#A1A1AA`, `#71717A` | Subtitles, metadata, timestamps |

### Surface Effects & Radius System
- **Glass Panel (`.glass-panel`):** `rgba(17, 17, 22, 0.72)` with `backdrop-filter: blur(18px)` and `1px solid rgba(255, 255, 255, 0.08)`.
- **3D Glass Card (`.glass-card-3d`):** Linear gradient `rgba(255,255,255,0.06)` to `0.015`, `blur(16px)`, hover lift `translateY(-4px)` with amber glow border.
- **Border Radius:** `rounded-xl` (`12px`) for inputs/buttons, `rounded-2xl` (`16px`) for cards/headers, `rounded-3xl` (`24px`) for modals and feature containers, `rounded-full` for status pills and AI orb.

---

## 2. Brand Identity (`SofraWordmark` & `SofraGlassCrest`)

- **Arabic Wordmark:** `"سُفرة من أسوان"` rendered in pure HTML/CSS (`Cairo` `font-black`) with `"أســــوان"` tucked beneath `"سف"` and `"مــن"` beneath `"ة"`, locked with `em`/`%` proportions (`aria-label="سُفرة من أسوان"`).
- **English Wordmark:** `"Sofra"` rendered in `Agoka` (`font-agoka`) vertically centered alongside the Arabic wordmark.
- **Glassmorphic Crest (`SofraGlassCrest`):** Custom SVG depicting a 3D faceted diamond knob, translucent glass cloche dome, Aswan felucca sailboat, and dual gold + emerald Nile waves.

---

## 3. Typography System

| Font Family | Role | Weights | Source |
|---|---|---|---|
| **Cairo** (`--font-cairo`) | Default Arabic & UI body/headings | 400, 500, 600, 700, 800, 900 | `next/font/google` |
| **Tajawal** (`--font-tajawal`) | Owner-selectable menu font | 400, 500, 700, 800 | `next/font/google` |
| **IBM Plex Sans Arabic** (`--font-ibm`) | Owner-selectable menu font | — | `next/font/google` |
| **Readex Pro** (`--font-readex`) | Owner-selectable menu font | — | `next/font/google` |
| **HamdyV2** (`.font-hamdy`) | Hero Arabic display option | 700 | `/fonts/HamdyV2Bold.ttf` |
| **Agoka** (`.font-agoka`) | Brand English wordmark & developer name | 400–900 | `/fonts/agoka.otf` |

---

## 4. Layout & Responsive Breakpoints

- **Landing Page (`/`):** Floating centered navbar (`max-w-6xl`), hero & sections (`max-w-7xl`).
- **Owner Dashboard (`/dashboard`) & Developer Admin (`/admin`):** Expanded desktop workspace (`max-w-[1600px]`) with 12-column CSS Grid (`lg:col-span-3` / `xl:col-span-2` sticky sidebar + `lg:col-span-9` / `xl:col-span-10` content).
- **Mobile (`375px`–`430px`):**
  - Root `html, body` enforces `overflow-x: clip` to prevent horizontal scroll.
  - Dashboard switches to a fixed bottom navigation bar (`lg:hidden fixed bottom-0`).
  - POS notification stack moves from `md:bottom-4 md:right-4` to `top-16 inset-x-3` on mobile so action buttons at the bottom remain unobstructed.
  - PWA install button compacts to an icon-only button (`px-2`) on `< 640px` viewports so the mobile header stays single-line.
