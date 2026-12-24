# SofraOS — Business Model & Financial Study

> **Transparency Note:** The subscription tiers and prices below reflect the **actual implemented pricing** in `src/app/page.tsx` and `src/components/AuthSubscriptionModal.tsx`. The revenue scenarios in Section 3 are **hypothetical financial projections** under clearly stated assumptions, NOT actual historical revenue.

---

## 1. Implemented Pricing & Subscription Structure

| Plan Tier | Internal Key | Monthly Price (EGP) | Annual Price (EGP/mo, 20% Off) | Annual Total (EGP) | Target Segment | Included Core Capabilities |
|---|---|---|---|---|---|---|
| **Sofra-Starter** | `free` | **0 ج.م** | **0 ج.م** | **0 ج.م** | Micro cafes / Trial showcase | 3D QR Menu (view-only showcase), branding, menu editor, QR generator |
| **سُفرة PRO** | `growth` | **499 ج.م** | **399 ج.م** | **4,788 ج.م** | Independent restaurants & cafes | Full dine-in & delivery ordering, Cloud POS, dual-copy 80mm/58mm printing, 3-layer security, delivery zones, promo codes, `Sofra AI` |
| **سُفرة ULTRA** | `business` | **1,199 ج.م** | **959 ج.م** | **11,508 ج.م** | High-volume restaurants & QSRs | Everything in `PRO` + KDS Kitchen Display, Lobby TV Queue, AI menu import & promo posters, Z-Report analytics |

**Currently Supported Payment Methods (Egypt):** Vodafone / Etisalat Cash (`01064434517`) and InstaPay (`01282892924` / `Mena_828`), with WhatsApp receipt confirmation and instant Super Admin activation.

---

## 2. Estimated Infrastructure & Operating Cost Structure (Monthly Assumptions)

| Cost Item | Early Stage (1–100 Restaurants) | Growth Stage (500–1,000 Restaurants) | Notes |
|---|---|---|---|
| **Vercel Hosting** | $0 – $20/mo (Hobby/Pro) | $20 – $100/mo | Serverless Next.js + Edge CDN |
| **Supabase Database & Realtime** | $0 – $25/mo (Free/Pro) | $25 – $150/mo | Pro plan needed above 500MB / 200 concurrent Realtime |
| **Brevo / Resend Email OTP** | $0/mo (up to 9,000/mo on Brevo Free) | $0 – $25/mo | Free tier covers ~300 signups/day |
| **Google Gemini API** | ~$0 – $20/mo | ~$30 – $150/mo | Depends on AI chat & menu import volume |
| **Support & Onboarding (WhatsApp)** | Founder-led | 1–2 support reps (~8,000–15,000 EGP/mo) | High-touch onboarding in Egypt |

---

## 3. Hypothetical Revenue Scenarios (MRR & ARR)

*Assumed Blended Plan Mix for Paying Customers: **70% `PRO` (499 EGP/mo)** + **30% `ULTRA` (1,199 EGP/mo)** → **Blended ARPU = 709 EGP/month** (or ~567 EGP/mo on annual billing).*

| Paying Restaurants | Assumed `PRO` (70%) | Assumed `ULTRA` (30%) | Hypothetical MRR (EGP) | Hypothetical ARR (EGP) | Est. Infra Cost (EGP)* |
|---|---|---|---|---|---|
| **10 Restaurants** | 7 | 3 | **7,090 EGP** | **85,080 EGP** | ~1,000 – 2,250 EGP |
| **50 Restaurants** | 35 | 15 | **35,450 EGP** | **425,400 EGP** | ~2,250 – 3,500 EGP |
| **100 Restaurants** | 70 | 30 | **70,900 EGP** | **850,800 EGP** | ~3,500 – 5,000 EGP |
| **500 Restaurants** | 350 | 150 | **354,500 EGP** | **4,254,000 EGP** | ~10,000 – 15,000 EGP |
| **1,000 Restaurants** | 700 | 300 | **709,000 EGP** | **8,508,000 EGP** | ~18,000 – 28,000 EGP |

*\*Illustrative FX assumption: 1 USD ≈ 50 EGP (subject to exchange-rate fluctuation).*

### Key Commercial Levers
- **Break-Even:** With ultra-low serverless infrastructure costs, SofraOS reaches infrastructure break-even at **~5 paying `PRO` restaurants** (~2,495 EGP/mo).
- **Primary Churn Risk:** Restaurants closing, seasonal slowdown, or cashiers reverting to pen-and-paper if printer setup isn't completed during onboarding.
- **Upgrade Path:** `Starter` (free menu showcase) acts as a zero-friction lead magnet; once the owner wants online ordering, thermal printing, or promo codes, upgrading to `PRO` (499 EGP) is less than the commission on just 2,000 EGP of delivery-app orders.
