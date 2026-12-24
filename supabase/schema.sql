-- SofraOS_MI Enterprise Cloud Database Schema
-- Run this in Supabase -> SQL Editor -> New Query

-- 1. Core Tenants Table (Restaurant Config, Menu, Categories, Staff)
CREATE TABLE IF NOT EXISTS public.sofra_tenants (
  slug TEXT PRIMARY KEY,
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_updated_at
  ON public.sofra_tenants (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_owner_email
  ON public.sofra_tenants ((lower(state->'restaurant'->>'ownerEmail')));

CREATE INDEX IF NOT EXISTS idx_sofra_tenants_owner_phone
  ON public.sofra_tenants ((state->'restaurant'->>'ownerPhone'));

-- 2. Normalized Orders Table (Fast Reporting, Z-Reports & High-Volume Scale)
CREATE TABLE IF NOT EXISTS public.sofra_orders (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL REFERENCES public.sofra_tenants(slug) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_sofra_orders_tenant_created
  ON public.sofra_orders (tenant_slug, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sofra_orders_tenant_status
  ON public.sofra_orders (tenant_slug, status);

-- 3. Ephemeral GPS Pairing Table (Auto-cleaned)
CREATE TABLE IF NOT EXISTS public.sofra_gps_pairs (
  pair_id TEXT PRIMARY KEY,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_gps_pairs_created_at
  ON public.sofra_gps_pairs (created_at DESC);

-- 4. Financial & Subscription Tables (Zero Permanent Screenshot Storage)
CREATE TABLE IF NOT EXISTS public.sofra_billing_requests (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL,
  target_plan TEXT NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  amount_egp NUMERIC(10, 2) NOT NULL DEFAULT 0,
  tx_ref TEXT NOT NULL,
  coupon_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reject_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sofra_billing_status_created
  ON public.sofra_billing_requests (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sofra_platform_coupons (
  code TEXT PRIMARY KEY,
  discount_percent INTEGER NOT NULL DEFAULT 10,
  max_uses INTEGER NOT NULL DEFAULT 50,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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

CREATE INDEX IF NOT EXISTS idx_sofra_tickets_status_created
  ON public.sofra_support_tickets (status, created_at DESC);

-- 5. Row Level Security (RLS)
ALTER TABLE public.sofra_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_gps_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_billing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_platform_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_support_tickets ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_tenants TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_orders TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_gps_pairs TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_billing_requests TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_platform_coupons TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_audit_logs TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_support_tickets TO anon, authenticated;

DROP POLICY IF EXISTS "Allow public read/write sofra_tenants" ON public.sofra_tenants;
CREATE POLICY "Allow public read/write sofra_tenants"
  ON public.sofra_tenants
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_orders" ON public.sofra_orders;
CREATE POLICY "Allow public read/write sofra_orders"
  ON public.sofra_orders
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_gps_pairs" ON public.sofra_gps_pairs;
CREATE POLICY "Allow public read/write sofra_gps_pairs"
  ON public.sofra_gps_pairs
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_billing_requests" ON public.sofra_billing_requests;
CREATE POLICY "Allow public read/write sofra_billing_requests"
  ON public.sofra_billing_requests
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_platform_coupons" ON public.sofra_platform_coupons;
CREATE POLICY "Allow public read/write sofra_platform_coupons"
  ON public.sofra_platform_coupons
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_audit_logs" ON public.sofra_audit_logs;
CREATE POLICY "Allow public read/write sofra_audit_logs"
  ON public.sofra_audit_logs
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write sofra_support_tickets" ON public.sofra_support_tickets;
CREATE POLICY "Allow public read/write sofra_support_tickets"
  ON public.sofra_support_tickets
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 6. Enable Realtime Push Updates for Tenants & Orders
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sofra_tenants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sofra_tenants;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sofra_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sofra_orders;
  END IF;
END $$;
