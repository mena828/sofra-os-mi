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

-- 4. Row Level Security (RLS)
ALTER TABLE public.sofra_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_gps_pairs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_tenants TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_orders TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_gps_pairs TO anon, authenticated;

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

-- 5. Enable Realtime Push Updates for Tenants & Orders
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
