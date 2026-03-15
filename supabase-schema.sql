-- ============================================================
-- supabase-schema.sql
-- Run this in your Supabase project → SQL Editor → New query
-- ============================================================

-- ── Layers ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS layers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  color      text NOT NULL DEFAULT '#0f766e',
  is_system  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Pins ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pins (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  category   text NOT NULL DEFAULT 'custom',
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  address    text,
  phone      text,
  notes      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Pin ↔ Layer junction ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pin_layers (
  pin_id    uuid NOT NULL REFERENCES pins(id)   ON DELETE CASCADE,
  layer_id  uuid NOT NULL REFERENCES layers(id) ON DELETE CASCADE,
  PRIMARY KEY (pin_id, layer_id)
);

-- ── Indexes ───────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_pin_layers_layer ON pin_layers (layer_id);
CREATE INDEX IF NOT EXISTS idx_pin_layers_pin   ON pin_layers (pin_id);
CREATE INDEX IF NOT EXISTS idx_pins_category    ON pins (category);

-- ── Row Level Security ────────────────────────────────────────────
-- This app uses no authentication. We allow all operations via the anon key.
-- The app URL itself is the access control.

ALTER TABLE layers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE pins      ENABLE ROW LEVEL SECURITY;
ALTER TABLE pin_layers ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if re-running this script
DROP POLICY IF EXISTS "allow_all" ON layers;
DROP POLICY IF EXISTS "allow_all" ON pins;
DROP POLICY IF EXISTS "allow_all" ON pin_layers;

CREATE POLICY "allow_all" ON layers
  FOR ALL TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "allow_all" ON pins
  FOR ALL TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "allow_all" ON pin_layers
  FOR ALL TO anon
  USING (true)
  WITH CHECK (true);
