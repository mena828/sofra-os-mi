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

-- ============================================================================
-- 11. Task 1B — Idempotent, Additive-Only Enterprise Migration
-- ============================================================================

-- 11A. Safe Additive Columns on Existing Tables
ALTER TABLE public.sofra_tenants
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_coupon TEXT,
  ADD COLUMN IF NOT EXISTS payment_methods_json JSONB,
  ADD COLUMN IF NOT EXISTS shift_policy_json JSONB;

ALTER TABLE public.sofra_billing_requests
  ADD COLUMN IF NOT EXISTS screenshot_public_id TEXT,
  ADD COLUMN IF NOT EXISTS screenshot_url TEXT,
  ADD COLUMN IF NOT EXISTS previous_plan TEXT,
  ADD COLUMN IF NOT EXISTS previous_plan_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS tenant_slug_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS tenant_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  ALTER TABLE public.sofra_billing_requests
    DROP CONSTRAINT IF EXISTS chk_billing_status;
  ALTER TABLE public.sofra_billing_requests
    ADD CONSTRAINT chk_billing_status
    CHECK (status IN ('pending', 'approved', 'rejected', 'reversed'));
END $$;

ALTER TABLE public.sofra_audit_logs
  ADD COLUMN IF NOT EXISTS tenant_slug_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS tenant_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS is_financial BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_sofra_audit_financial_created
  ON public.sofra_audit_logs (is_financial, created_at DESC);

DO $$
BEGIN
  IF to_regclass('public.sofra_orders') IS NOT NULL THEN
    ALTER TABLE public.sofra_orders
      ADD COLUMN IF NOT EXISTS cashier_name TEXT,
      ADD COLUMN IF NOT EXISTS shift_id TEXT,
      ADD COLUMN IF NOT EXISTS void_reason TEXT,
      ADD COLUMN IF NOT EXISTS reprint_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS ready_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS payment_method TEXT,
      ADD COLUMN IF NOT EXISTS payment_status TEXT,
      ADD COLUMN IF NOT EXISTS tx_ref TEXT,
      ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS client_order_id TEXT;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_sofra_orders_tenant_client_order_id
      ON public.sofra_orders (tenant_slug, client_order_id)
      WHERE client_order_id IS NOT NULL;
  END IF;
END $$;

ALTER TABLE public.sofra_public_pulse
  ADD COLUMN IF NOT EXISTS config_version BIGINT NOT NULL DEFAULT 1;

ALTER TABLE public.sofra_affiliates
  ADD COLUMN IF NOT EXISTS owner_label TEXT,
  ADD COLUMN IF NOT EXISTS owner_type TEXT NOT NULL DEFAULT 'campaign',
  ADD COLUMN IF NOT EXISTS partner_phone TEXT,
  ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reward_days INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allowed_plans TEXT[],
  ADD COLUMN IF NOT EXISTS first_payment_only BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_per_tenant INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS clicks_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payout_paid_egp NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note TEXT;

ALTER TABLE public.sofra_platform_coupons
  ADD COLUMN IF NOT EXISTS owner_label TEXT,
  ADD COLUMN IF NOT EXISTS owner_type TEXT NOT NULL DEFAULT 'campaign',
  ADD COLUMN IF NOT EXISTS affiliate_id TEXT REFERENCES public.sofra_affiliates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS partner_phone TEXT,
  ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reward_days INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allowed_plans TEXT[],
  ADD COLUMN IF NOT EXISTS first_payment_only BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_per_tenant INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS clicks_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payout_paid_egp NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note TEXT;

-- 11B. Safe Additive Tables
CREATE TABLE IF NOT EXISTS public.sofra_plan_configs (
  plan_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  monthly_price_egp NUMERIC(10,2) NOT NULL DEFAULT 0,
  yearly_price_egp NUMERIC(10,2) NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  quotas JSONB NOT NULL DEFAULT '{}'::jsonb,
  show_branding BOOLEAN NOT NULL DEFAULT true,
  is_popular BOOLEAN NOT NULL DEFAULT false,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  allowed_payment_methods TEXT[] NOT NULL DEFAULT ARRAY['instapay','wallet']::text[],
  grandfather_existing BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sofra_cms_config (
  id TEXT PRIMARY KEY DEFAULT 'global',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  og_image_url TEXT,
  sections_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  promo_banner_text TEXT NOT NULL DEFAULT '',
  promo_banner_starts_at TIMESTAMPTZ,
  promo_banner_expires_at TIMESTAMPTZ,
  promo_banner_is_active BOOLEAN NOT NULL DEFAULT false,
  promo_snippets JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshots JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sofra_broadcasts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  targeting JSONB NOT NULL DEFAULT '{}'::jsonb,
  role_target TEXT NOT NULL DEFAULT 'both',
  cta JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_broadcast_role_target CHECK (role_target IN ('manager', 'both'))
);

CREATE TABLE IF NOT EXISTS public.sofra_broadcast_reads (
  broadcast_id TEXT NOT NULL REFERENCES public.sofra_broadcasts(id) ON DELETE CASCADE,
  tenant_slug TEXT NOT NULL,
  manager_id TEXT NOT NULL DEFAULT 'default',
  read_at TIMESTAMPTZ,
  clicked_at TIMESTAMPTZ,
  PRIMARY KEY (broadcast_id, tenant_slug, manager_id)
);

CREATE INDEX IF NOT EXISTS idx_sofra_broadcast_reads_tenant
  ON public.sofra_broadcast_reads (tenant_slug, read_at);

CREATE TABLE IF NOT EXISTS public.sofra_shifts (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL REFERENCES public.sofra_tenants(slug) ON DELETE CASCADE,
  cashier_name TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  expected_cash_egp NUMERIC(12,2) NOT NULL DEFAULT 0,
  actual_cash_egp NUMERIC(12,2),
  cash_diff_egp NUMERIC(12,2),
  total_expenses_egp NUMERIC(12,2) NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0,
  voids_count INTEGER NOT NULL DEFAULT 0,
  reprints_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  CONSTRAINT chk_shift_status CHECK (status IN ('open', 'closed'))
);

CREATE INDEX IF NOT EXISTS idx_sofra_shifts_tenant_opened
  ON public.sofra_shifts (tenant_slug, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_shifts_tenant_status
  ON public.sofra_shifts (tenant_slug, status);

CREATE TABLE IF NOT EXISTS public.sofra_expenses (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL REFERENCES public.sofra_tenants(slug) ON DELETE CASCADE,
  shift_id TEXT REFERENCES public.sofra_shifts(id) ON DELETE SET NULL,
  amount_egp NUMERIC(12,2) NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'general',
  note TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_expenses_tenant_created
  ON public.sofra_expenses (tenant_slug, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_expenses_shift
  ON public.sofra_expenses (shift_id);

-- 11C. FK Survival on Tenant Hard Delete (ON DELETE SET NULL)
DO $$
DECLARE
  r RECORD;
BEGIN
  -- Preserve snapshots & clear any orphaned references before adding ON DELETE SET NULL FKs
  ALTER TABLE public.sofra_billing_requests
    ALTER COLUMN tenant_slug DROP NOT NULL;

  UPDATE public.sofra_billing_requests br
  SET tenant_slug_snapshot = COALESCE(br.tenant_slug_snapshot, br.tenant_slug),
      tenant_slug = NULL
  WHERE br.tenant_slug IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.sofra_tenants t WHERE t.slug = br.tenant_slug);

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.sofra_billing_requests'::regclass
      AND contype = 'f'
      AND confrelid = 'public.sofra_tenants'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.sofra_billing_requests DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.sofra_billing_requests
    ADD CONSTRAINT sofra_billing_requests_tenant_slug_fkey
    FOREIGN KEY (tenant_slug) REFERENCES public.sofra_tenants(slug) ON DELETE SET NULL;

  ALTER TABLE public.sofra_audit_logs
    ALTER COLUMN target_slug DROP NOT NULL;

  UPDATE public.sofra_audit_logs al
  SET tenant_slug_snapshot = COALESCE(al.tenant_slug_snapshot, al.target_slug),
      target_slug = NULL
  WHERE al.target_slug IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.sofra_tenants t WHERE t.slug = al.target_slug);

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.sofra_audit_logs'::regclass
      AND contype = 'f'
      AND confrelid = 'public.sofra_tenants'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.sofra_audit_logs DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.sofra_audit_logs
    ADD CONSTRAINT sofra_audit_logs_target_slug_fkey
    FOREIGN KEY (target_slug) REFERENCES public.sofra_tenants(slug) ON DELETE SET NULL;
END $$;

-- 11D. Locked RLS on New Tables + Explicit service_role Grants on All Tables
ALTER TABLE public.sofra_plan_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_cms_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_broadcast_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_expenses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sofra_plan_configs FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_cms_config FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_broadcasts FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_broadcast_reads FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_shifts FROM anon, authenticated;
REVOKE ALL ON TABLE public.sofra_expenses FROM anon, authenticated;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.sofra_tenants,
  public.sofra_public_pulse,
  public.sofra_orders,
  public.sofra_gps_pairs,
  public.sofra_billing_requests,
  public.sofra_platform_coupons,
  public.sofra_audit_logs,
  public.sofra_support_tickets,
  public.sofra_platform_settings,
  public.sofra_usage_monthly,
  public.sofra_security_events,
  public.sofra_alert_state,
  public.sofra_affiliates,
  public.sofra_plan_configs,
  public.sofra_cms_config,
  public.sofra_broadcasts,
  public.sofra_broadcast_reads,
  public.sofra_shifts,
  public.sofra_expenses
TO service_role;
