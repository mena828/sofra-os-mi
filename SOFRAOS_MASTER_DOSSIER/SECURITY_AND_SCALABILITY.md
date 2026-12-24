# SofraOS — Security, Privacy & Scalability Review

> **Methodology:** Source-code-based technical audit conducted in read-only mode across `src/app/api/*`, `src/lib/supabaseRest.ts`, `src/lib/store.tsx`, `src/components/ScreenPinGate.tsx`, and `supabase/schema.sql`.

---

## 1. Security Findings by Severity

### Critical / High Findings (Pre-Commercial Hardening)

| Severity | Finding | Evidence | Impact | Recommended Fix |
|---|---|---|---|---|
| **Critical** | Permissive Supabase RLS Policies (`USING (true)`) with client-exposed `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `supabase/schema.sql` lines 29–46 | Anyone extracting the public anon key from browser JS can query or overwrite `sofra_tenants` directly via Supabase REST if RLS isn't tightened. | Move all writes behind server-side Next.js API routes using `SUPABASE_SERVICE_ROLE_KEY` and restrict `anon` RLS to read-only public menu fields (or use signed server sessions). |
| **High** | Plaintext `ownerPassword` and `StaffAccount.password` stored in `state` JSONB | `src/lib/types.ts`, `src/app/api/auth-restaurant/route.ts` lines 78–80 | Password exposure if JSONB state is read by an unauthorized party or returned in full tenant sync payloads. | Hash passwords with `bcrypt`/`scrypt` (`crypto.scryptSync`) on the server and strip `ownerPassword` / `staffAccounts.password` from public `/api/tenant-sync` GET responses. |
| **High** | Unauthenticated `/api/tenant-sync` POST endpoint | `src/app/api/tenant-sync/route.ts` lines 31–48 | Accepts `{ slug, state }` without verifying an HttpOnly session token or owner signature. | Issue signed HttpOnly session cookies on login (`/api/auth-restaurant`) and verify tenant ownership on POST mutations. |

### Medium / Low Findings

| Severity | Finding | Evidence | Impact | Recommended Fix |
|---|---|---|---|---|
| **Medium** | Demo PIN & Screen Gate rely on client-side `localStorage` | `src/components/ScreenPinGate.tsx` | Appropriate for counter convenience, but a tech-savvy user could inspect client state. | Acceptable for single-store POS/KDS UX; pair with server-verified staff tokens for refund/void actions. |
| **Medium** | Admin recovery key fallback & GPS lock | `src/app/api/admin/route.ts` | Protected by username/password, 4-digit settings PIN (with lockout), optional GPS geofence, and 48h security logs + email alerts. | Ensure `ADMIN_RECOVERY_KEY` is always set to a strong secret in Vercel env vars. |
| **Low** | Base64 compressed images stored inside JSONB `state` | `src/lib/imageUtils.ts` | Increases row size in `sofra_tenants` if many high-res images are uploaded. | Migrate uploaded banners/logos/menu photos to **Supabase Storage** buckets and store only CDN URLs in JSONB. |

---

## 2. Scalability Assessment (100 / 1,000 / 10,000 Restaurants)

| Scale Target | Current Architecture Readiness | Bottleneck / What Must Change |
|---|---|---|
| **100 Restaurants** | **Ready** | Indexed `slug`, `ownerEmail`, `ownerPhone`, `updated_at`; `?since=` 17-byte polling; 80-order pruning keeps rows ~10–30 KB. |
| **1,000 Restaurants** | **Mostly Ready (needs image offloading)** | Move menu/banner images from base64 in JSONB to Supabase Storage; add server-side pagination in `/api/admin` (`fetchAllTenants`). |
| **10,000 Restaurants** | **Requires Normalization & Caching** | Split `orders` out of the `sofra_tenants.state` JSONB blob into a dedicated indexed `sofra_orders` PostgreSQL table; add Redis/edge caching for public `/m/[slug]` menus; enforce strict RLS + service-role writes. |
