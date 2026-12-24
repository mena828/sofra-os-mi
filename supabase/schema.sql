-- ============================================================================
-- SofraOS_MI Hardened Enterprise Database Schema & Safe Migration SQL
-- Idempotent: Safe to run on existing Supabase databases without deleting data.
-- Run in: Supabase -> SQL Editor -> New Query
-- ============================================================================

-- 1. Core Tenants Table + Explicit Indexed Columns (Soft Delete & Lifecycle)
CREATE TABLE IF NOT EXISTS public.sofra_tenants (
  slug TEXT PRIMARY KEY,
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sofra_tenants
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS parent_slug TEXT,
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_code TEXT;

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_updated_at
  ON public.sofra_tenants (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_plan_status
  ON public.sofra_tenants (plan, is_suspended, deleted_at);

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_owner_email
  ON public.sofra_tenants ((lower(state->'restaurant'->>'ownerEmail')));

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_owner_phone
  ON public.sofra_tenants ((state->'restaurant'->>'ownerPhone'));

-- 2. Public Sanitized Realtime Pulse Table (ONLY non-sensitive live flags for anon WS)
CREATE TABLE IF NOT EXISTS public.sofra_public_pulse (
  slug TEXT PRIMARY KEY REFERENCES public.sofra_tenants(slug) ON DELETE CASCADE,
  is_open BOOLEAN NOT NULL DEFAULT true,
  delivery_paused BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Normalized Orders Table (ON DELETE RESTRICT prevents accidental order wipe)
CREATE TABLE IF NOT EXISTS public.sofra_orders (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL,
  order_number INTEGER NOT NULL,
  order_type TEXT NOT NULL,
  status TEXT NOT NULL,
  total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  table_number INTEGER,
  customer_name TEXT,
  customer_phone TEXT,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'sofra_orders'
      AND constraint_name = 'sofra_orders_tenant_slug_fkey'
  ) THEN
    ALTER TABLE public.sofra_orders DROP CONSTRAINT sofra_orders_tenant_slug_fkey;
  END IF;
  ALTER TABLE public.sofra_orders
    ADD CONSTRAINT sofra_orders_tenant_slug_fkey
    FOREIGN KEY (tenant_slug) REFERENCES public.sofra_tenants(slug) ON DELETE RESTRICT;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_sofra_orders_tenant_created
  ON public.sofra_orders (tenant_slug, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_orders_tenant_status
  ON public.sofra_orders (tenant_slug, status);

-- 4. Ephemeral GPS Pairing Table (1-hour retention)
CREATE TABLE IF NOT EXISTS public.sofra_gps_pairs (
  pair_id TEXT PRIMARY KEY,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_gps_pairs_created_at
  ON public.sofra_gps_pairs (created_at DESC);

-- 5. Financial & Subscription Tables (Zero Permanent Screenshot Storage)
CREATE TABLE IF NOT EXISTS public.sofra_billing_requests (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL,
  target_plan TEXT NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  amount_egp NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'instapay',
  tx_ref TEXT NOT NULL,
  coupon_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reject_reason TEXT,
  reviewed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

ALTER TABLE public.sofra_billing_requests
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'instapay',
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT;

DO $$
BEGIN
  ALTER TABLE public.sofra_billing_requests
    DROP CONSTRAINT IF EXISTS chk_billing_status;
  ALTER TABLE public.sofra_billing_requests
    ADD CONSTRAINT chk_billing_status CHECK (status IN ('pending', 'approved', 'rejected'));

  ALTER TABLE public.sofra_billing_requests
    DROP CONSTRAINT IF EXISTS chk_billing_plan;
  ALTER TABLE public.sofra_billing_requests
    ADD CONSTRAINT chk_billing_plan CHECK (target_plan IN ('free', 'growth', 'business'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Prevent duplicate tx_ref unless previous request was rejected
CREATE UNIQUE INDEX IF NOT EXISTS idx_sofra_billing_unique_tx_ref
  ON public.sofra_billing_requests (tx_ref)
  WHERE status <> 'rejected';

CREATE INDEX IF NOT EXISTS idx_sofra_billing_status_created
  ON public.sofra_billing_requests (status, created_at DESC);

-- 6. Platform Coupons Table with Integrity Checks
CREATE TABLE IF NOT EXISTS public.sofra_platform_coupons (
  code TEXT PRIMARY KEY,
  discount_percent INTEGER NOT NULL DEFAULT 10,
  max_uses INTEGER NOT NULL DEFAULT 50,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.sofra_platform_coupons
    DROP CONSTRAINT IF EXISTS chk_coupon_discount;
  ALTER TABLE public.sofra_platform_coupons
    ADD CONSTRAINT chk_coupon_discount CHECK (discount_percent BETWEEN 1 AND 100);

  ALTER TABLE public.sofra_platform_coupons
    DROP CONSTRAINT IF EXISTS chk_coupon_uses;
  ALTER TABLE public.sofra_platform_coupons
    ADD CONSTRAINT chk_coupon_uses CHECK (used_count >= 0 AND max_uses >= 1 AND used_count <= max_uses);
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 7. Audit Logs & Support Tickets
CREATE TABLE IF NOT EXISTS public.sofra_audit_logs (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_slug TEXT,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_audit_created
  ON public.sofra_audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.sofra_support_tickets (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.sofra_support_tickets
    DROP CONSTRAINT IF EXISTS chk_ticket_status;
  ALTER TABLE public.sofra_support_tickets
    ADD CONSTRAINT chk_ticket_status CHECK (status IN ('open', 'replied', 'closed'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_sofra_tickets_status_created
  ON public.sofra_support_tickets (status, created_at DESC);

-- 8. Missing Enterprise Tables (Platform Settings, Monthly Quotas, Security Events, Affiliates)
CREATE TABLE IF NOT EXISTS public.sofra_platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'global',
  plans_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  kill_switches JSONB NOT NULL DEFAULT '{}'::jsonb,
  grace_days INTEGER NOT NULL DEFAULT 3,
  announcement_text TEXT NOT NULL DEFAULT '',
  announcement_type TEXT NOT NULL DEFAULT 'feature',
  landing_cms JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sofra_usage_monthly (
  tenant_slug TEXT NOT NULL REFERENCES public.sofra_tenants(slug) ON DELETE RESTRICT,
  month_key TEXT NOT NULL,
  ai_images_count INTEGER NOT NULL DEFAULT 0,
  ai_chat_count INTEGER NOT NULL DEFAULT 0,
  otp_sent_count INTEGER NOT NULL DEFAULT 0,
  topup_ai_images INTEGER NOT NULL DEFAULT 0,
  topup_ai_chat INTEGER NOT NULL DEFAULT 0,
  topup_otp INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_slug, month_key)
);

CREATE TABLE IF NOT EXISTS public.sofra_security_events (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT,
  event_type TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_security_events_created
  ON public.sofra_security_events (created_at DESC);

CREATE TABLE IF NOT EXISTS public.sofra_alert_state (
  error_key TEXT PRIMARY KEY,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message TEXT
);

CREATE TABLE IF NOT EXISTS public.sofra_affiliates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  city TEXT NOT NULL DEFAULT 'أسوان',
  phone TEXT,
  commission_percent INTEGER NOT NULL DEFAULT 15,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. LOCK DOWN ROW LEVEL SECURITY (Zero Public Anon Access to Sensitive Tables!)
-- All sensitive reads/writes happen strictly on the Server via SUPABASE_SERVICE_ROLE_KEY.
ALTER TABLE public.sofra_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_public_pulse ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_gps_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_billing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_platform_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_usage_monthly ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_alert_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_affiliates ENABLE ROW LEVEL SECURITY;

-- Revoke dangerous public privileges from anon & authenticated
REVOKE ALL ON TABLE public.sofra_tenants FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_orders FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_gps_pairs FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_billing_requests FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_platform_coupons FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_audit_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_support_tickets FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_platform_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_usage_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_security_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_alert_state FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_affiliates FROM anon, authenticated;

-- Drop all old wide-open USING (true) policies
DROP POLICY IF EXISTS "Allow public read/write sofra_tenants" ON public.sofra_tenants;
DROP POLICY IF EXISTS "Allow public read/write sofra_orders" ON public.sofra_orders;
DROP POLICY IF EXISTS "Allow public read/write sofra_gps_pairs" ON public.sofra_gps_pairs;
DROP POLICY IF EXISTS "Allow public read/write sofra_billing_requests" ON public.sofra_billing_requests;
DROP POLICY IF EXISTS "Allow public read/write sofra_platform_coupons" ON public.sofra_platform_coupons;
DROP POLICY IF EXISTS "Allow public read/write sofra_audit_logs" ON public.sofra_audit_logs;
DROP POLICY IF EXISTS "Allow public read/write sofra_support_tickets" ON public.sofra_support_tickets;

-- ONLY sofra_public_pulse allows read-only SELECT for anon/authenticated (no PII/secrets)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE ALL ON TABLE public.sofra_public_pulse FROM anon, authenticated;
GRANT SELECT ON TABLE public.sofra_public_pulse TO anon, authenticated;

DROP POLICY IF EXISTS "Allow public read sofra_public_pulse" ON public.sofra_public_pulse;
CREATE POLICY "Allow public read sofra_public_pulse"
  ON public.sofra_public_pulse
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 10. Realtime Publication on Sanitized Pulse Table + Ephemeral GPS Cleanup Function
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sofra_public_pulse'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sofra_public_pulse;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.purge_stale_gps_pairs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.sofra_gps_pairs
  WHERE created_at < now() - interval '1 hour';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_stale_gps_pairs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_stale_gps_pairs() TO service_role;
