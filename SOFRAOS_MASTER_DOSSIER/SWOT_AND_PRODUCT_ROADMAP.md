# SofraOS — SWOT Analysis & Product Roadmap

---

## 1. SWOT Analysis (Grounded in Codebase & Market Audit)

### Strengths (Verified)
- Zero hardware lock-in; installable as standalone desktop & mobile PWA per restaurant (`/api/manifest`).
- Dual-copy 80mm/58mm ESC/POS printing (`Printer-Only` mode) lowers entry barrier for small kitchens.
- 3-layer anti-spam ordering (GPS Geofencing + Daily PIN + Rate Limit).
- Aggressive Egyptian pricing (`0 / 499 / 1,199 EGP/mo`) vs. ~2,849+ EGP/mo regional incumbents.
- Integrated AI suite (`Melor`, `Sofra AI`, AI Menu Import, `Admin AI`) with reliable local fallbacks.

### Weaknesses (Verified Gaps)
- Security hardening required before mass commercialization: plaintext passwords in JSONB, permissive `anon` RLS, unauthenticated `/api/tenant-sync` POST.
- No inventory/recipe costing or multi-branch consolidated reporting yet.
- Base64 images inside JSONB rows can bloat database size at scale.
- Manual payment confirmation (WhatsApp screenshot) rather than automated Paymob/Fawry/InstaPay webhook.

### Opportunities
- $11.8B–$12.4B Egyptian foodservice market growing at ~13% CAGR with strong F&B sales momentum.
- Rising frustration with 20–30% delivery aggregator commissions.
- Underserved regional cities outside Cairo (Upper Egypt, Delta, coastal hubs) needing affordable Arabic-first tools.

### Threats
- Well-funded incumbents (Foodics, Talabxy, Itqan) bundling deep accounting/HR/ETA e-invoicing.
- Price-sensitive micro-restaurants churning back to manual operations without strong onboarding.

---

## 2. Prioritized Product Readiness & 30/60/90-Day Roadmap

| Priority | Item | Problem | Proposed Solution | Impact | Complexity |
|---|---|---|---|---|---|
| **P0 (Pre-Launch)** | **Auth & RLS Hardening** | Plaintext passwords in JSONB + permissive Supabase `anon` RLS | Hash passwords (`scrypt`), issue signed HttpOnly session cookies, lock RLS writes to server service role | **Critical** | Medium |
| **P0 (Pre-Launch)** | **Live Email & Domain Setup** | Resend sandbox blocks non-owner emails | Add `BREVO_API_KEY` (9,000 free emails/mo) or verify custom domain | **High** | Low |
| **P1 (30 Days)** | **Supabase Storage for Images** | Base64 images inflate JSONB `state` rows | Upload menu/banner images to Supabase Storage bucket, store CDN URLs | **High** | Medium |
| **P1 (30–60 Days)** | **Automated Payment Gateway** | Manual WhatsApp activation slows self-serve scale | Integrate Paymob / Kashier / Fawry subscription webhook | **High** | Medium |
| **P2 (60–90 Days)** | **Basic Inventory & Recipe Costing** | Competing POS platforms include stock deduction | Track ingredient quantities & auto-deduct on `completed` orders | **High** | High |
| **P2 (90 Days)** | **Multi-Branch Support** | Chains need unified reporting across branches | Link multiple branch `slug`s under one parent organization account | **High** | High |
| **P3 (Future)** | **ETA E-Invoicing / E-Receipt** | Required for tax-registered chains in Egypt | Integrate Egyptian Tax Authority e-Receipt API | **Medium** | High |
