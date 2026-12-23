-- SofraOS_MI Cloud Database Schema (Independent from DAWRAK)
-- Run this once in Supabase -> SQL Editor -> New Query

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

CREATE TABLE IF NOT EXISTS public.sofra_gps_pairs (
  pair_id TEXT PRIMARY KEY,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sofra_gps_pairs_created_at
  ON public.sofra_gps_pairs (created_at DESC);

ALTER TABLE public.sofra_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sofra_gps_pairs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_tenants TO anon, authenticated;
GRANT ALL ON TABLE public.sofra_gps_pairs TO anon, authenticated;

DROP POLICY IF EXISTS "Allow public read/write sofra_tenants" ON public.sofra_tenants;
CREATE POLICY "Allow public read/write sofra_tenants"
  ON public.sofra_tenants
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

-- Enable Realtime push updates for sofra_tenants
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sofra_tenants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sofra_tenants;
  END IF;
END $$;
