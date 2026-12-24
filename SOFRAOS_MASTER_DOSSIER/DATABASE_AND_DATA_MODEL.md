# SofraOS — Database & Data Model Documentation

> **Source Basis:** `supabase/schema.sql`, `src/lib/supabaseRest.ts`, `src/lib/types.ts`, `src/lib/store.tsx`, `src/app/api/admin/route.ts`.

---

## 1. Database Architecture Overview

SofraOS uses **Supabase (PostgreSQL)** with a **Single-Table JSONB Multi-Tenant Document Pattern** (`public.sofra_tenants`) paired with a lightweight ephemeral table for mobile GPS pairing (`public.sofra_gps_pairs`).

### Entity-Relationship Diagram

```mermaid
erDiagram
    SOFRA_TENANTS {
        text slug PK "Unique URL slug (e.g. 'nile-grill' or '__sofra_super_admin__')"
        jsonb state "Full serialized PersistedState or AdminConfig"
        timestamptz updated_at "Last sync timestamp (indexed DESC)"
    }

    SOFRA_GPS_PAIRS {
        text pair_id PK "One-time pairing token from QR"
        double_precision lat "GPS latitude"
        double_precision lng "GPS longitude"
        integer accuracy "GPS accuracy in meters"
        timestamptz created_at "Creation timestamp (indexed DESC)"
    }

    RESTAURANT_CONFIG ||--o{ MENU_CATEGORY : "has categories"
    RESTAURANT_CONFIG ||--o{ MENU_ITEM : "has menuItems"
    RESTAURANT_CONFIG ||--o{ ORDER : "receives orders"
    RESTAURANT_CONFIG ||--o{ STAFF_ACCOUNT : "has staffAccounts"
    RESTAURANT_CONFIG ||--o{ WAITER_CALL : "receives waiterCalls"
    RESTAURANT_CONFIG ||--|| SHIFT_STATE : "tracks current shift"
```

---

## 2. Physical Tables & Indexes (`supabase/schema.sql`)

### Table 1: `public.sofra_tenants`

| Column | PostgreSQL Type | Constraints | Purpose |
|---|---|---|---|
| `slug` | `TEXT` | `PRIMARY KEY` | Unique tenant identifier (also reserves `__sofra_super_admin__` for platform config) |
| `state` | `JSONB` | `NOT NULL` | Complete tenant state (`restaurant`, `categories`, `menuItems`, `orders`, `waiterCalls`, `shift`, `staffAccounts`, `nextOrderNumber`) |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Used for ordering and `?since=` conditional sync |

**Indexes:**
- `idx_sofra_tenants_updated_at`: `ON public.sofra_tenants (updated_at DESC)` — fast sorting and sync checks.
- `idx_sofra_tenants_owner_email`: `ON public.sofra_tenants ((lower(state->'restaurant'->>'ownerEmail')))` — O(1) login lookup and duplicate email check.
- `idx_sofra_tenants_owner_phone`: `ON public.sofra_tenants ((state->'restaurant'->>'ownerPhone'))` — O(1) duplicate phone check during onboarding.

### Table 2: `public.sofra_gps_pairs`

| Column | PostgreSQL Type | Constraints | Purpose |
|---|---|---|---|
| `pair_id` | `TEXT` | `PRIMARY KEY` | QR pairing session token |
| `lat` | `DOUBLE PRECISION` | `NOT NULL` | Captured mobile latitude |
| `lng` | `DOUBLE PRECISION` | `NOT NULL` | Captured mobile longitude |
| `accuracy` | `INTEGER` | `NOT NULL DEFAULT 0` | Accuracy radius in meters |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Used for automatic purging (`purgeStaleGpsPairs`) |

**Indexes:**
- `idx_sofra_gps_pairs_created_at`: `ON public.sofra_gps_pairs (created_at DESC)` — fast cleanup of stale pairing tokens.

---

## 3. Core Domain Entities (`src/lib/types.ts`)

1. **`RestaurantConfig`:** Stores identity (`slug`, `nameAr`, `nameEn`, `city`, `logoUrl`, `bannerUrl`, `primaryColor`, `fontFamily`, `template`, `cardStyle`), subscription (`plan`: `"free" | "growth" | "business"`, `subscriptionMonths`, `subscriptionEndsAt`, `isSuspended`, `featureOverrides`), security (`geofencingEnabled`, `geofenceRadiusMeters`, `latitude`, `longitude`, `dailyPin`, `pinRequired`, `rateLimitMaxOrders`, `deliveryOtpRequired`, `screenPins`), financials (`vatRate`, `serviceRate`, `deliveryZones`, `promoCodes`, `instapayHandle`, `cashWalletNumber`), and `receiptConfig` (`paperWidth`: `"80mm" | "76mm" | "58mm" | "a4"`).
2. **`MenuCategory` & `MenuItem`:** Categories (`id`, `nameAr`, `nameEn`, `icon`, `active`) and dishes (`price`, `image`, `available`, `isPopular`, `isUpsell`, `calories`, `prepMinutes`, `addons: AddonOption[]`).
3. **`Order`:** Captures `id`, `orderNumber`, `createdAt`, `type` (`"dine-in" | "delivery" | "takeaway"`), `tableNumber`, `status` (`"pending" | "accepted" | "preparing" | "ready" | "completed" | "rejected"`), `items`, `subtotal`, `discountAmount`, `promoCode`, `vatAmount`, `serviceAmount`, `deliveryFee`, `total`, `paymentMethod` (`"cash" | "instapay" | "card"`), customer details, `securityVerified`, `rating`, `feedbackText`, and `printedAt`.
4. **`StaffAccount` & `WaiterCall` & `ShiftState`:** Role-based staff (`"cashier" | "kitchen" | "manager"`) with granular `StaffPermissions`, table waiter calls (`"waiter" | "bill" | "water"`), and cashier shift drawer state.

---

## 4. Tenant Isolation & Realtime Configuration

- **Tenant Isolation:** Each restaurant is keyed by its unique `slug`. Queries in `src/lib/supabaseRest.ts` (`fetchTenantState`, `findTenantByEmailOrSlug`) filter explicitly by `slug` or indexed `ownerEmail`, preventing cross-tenant leakage in normal operations.
- **Realtime:** `ALTER PUBLICATION supabase_realtime ADD TABLE public.sofra_tenants;` enables live push updates across Dashboard, POS, KDS, and Menu.
- **Important RLS Note (Verified in `supabase/schema.sql`):** Current RLS policies allow `anon` and `authenticated` full read/write (`USING (true) WITH CHECK (true)`), relying on application-level API checks rather than Supabase JWT row-level policies. This is documented as a **High-severity hardening item** in `SECURITY_AND_SCALABILITY.md`.
