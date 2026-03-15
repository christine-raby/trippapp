/**
 * database.js — Supabase client and all database operations.
 *
 * Schema (run this SQL in your Supabase SQL editor):
 *
 * CREATE TABLE layers (
 *   id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 *   name       text NOT NULL,
 *   color      text NOT NULL DEFAULT '#0f766e',
 *   is_system  boolean NOT NULL DEFAULT false,
 *   created_at timestamptz DEFAULT now()
 * );
 *
 * CREATE TABLE pins (
 *   id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 *   name       text NOT NULL,
 *   category   text NOT NULL DEFAULT 'custom',
 *   lat        double precision NOT NULL,
 *   lng        double precision NOT NULL,
 *   address    text,
 *   phone      text,
 *   notes      text,
 *   created_at timestamptz DEFAULT now()
 * );
 *
 * CREATE TABLE pin_layers (
 *   pin_id    uuid REFERENCES pins(id)   ON DELETE CASCADE,
 *   layer_id  uuid REFERENCES layers(id) ON DELETE CASCADE,
 *   PRIMARY KEY (pin_id, layer_id)
 * );
 *
 * -- Enable Row Level Security and allow anon key full access
 * ALTER TABLE layers    ENABLE ROW LEVEL SECURITY;
 * ALTER TABLE pins      ENABLE ROW LEVEL SECURITY;
 * ALTER TABLE pin_layers ENABLE ROW LEVEL SECURITY;
 *
 * CREATE POLICY "allow_all" ON layers     FOR ALL TO anon USING (true) WITH CHECK (true);
 * CREATE POLICY "allow_all" ON pins       FOR ALL TO anon USING (true) WITH CHECK (true);
 * CREATE POLICY "allow_all" ON pin_layers FOR ALL TO anon USING (true) WITH CHECK (true);
 */

const DB = (() => {
  let _client = null;

  /* ── Init Supabase client ───────────────────────────────────── */
  function init() {
    const { url, key } = { url: CONFIG.SUPABASE_URL, key: CONFIG.SUPABASE_ANON_KEY };
    if (!url || url.startsWith('REPLACE') || !key || key.startsWith('REPLACE')) {
      console.warn('[DB] Supabase not configured — running in offline/cache mode.');
      return false;
    }
    _client = supabase.createClient(url, key);
    return true;
  }

  function isReady() { return !!_client; }

  /* ── Error helper ────────────────────────────────────────────── */
  function check(result, label) {
    if (result.error) {
      console.error(`[DB] ${label}:`, result.error.message);
      throw new Error(result.error.message);
    }
    return result.data;
  }

  /* ═══════════════════════════════════════════════════════════════
     LAYERS
  ═══════════════════════════════════════════════════════════════ */

  async function getLayers() {
    if (!_client) return [];
    const data = check(
      await _client.from('layers').select('*').order('created_at', { ascending: true }),
      'getLayers'
    );
    return data;
  }

  async function createLayer({ name, color = '#0f766e', is_system = false }) {
    if (!_client) throw new Error('DB not ready');
    const data = check(
      await _client.from('layers').insert({ name, color, is_system }).select().single(),
      'createLayer'
    );
    return data;
  }

  async function renameLayer(id, name) {
    if (!_client) throw new Error('DB not ready');
    return check(
      await _client.from('layers').update({ name }).eq('id', id).select().single(),
      'renameLayer'
    );
  }

  async function deleteLayer(id) {
    if (!_client) throw new Error('DB not ready');
    check(await _client.from('layers').delete().eq('id', id), 'deleteLayer');
  }

  /* ═══════════════════════════════════════════════════════════════
     PINS
  ═══════════════════════════════════════════════════════════════ */

  async function getPins() {
    if (!_client) return [];
    const data = check(
      await _client
        .from('pins')
        .select(`*, pin_layers(layer_id)`)
        .order('created_at', { ascending: false }),
      'getPins'
    );
    return data;
  }

  async function getPinsForLayer(layerId) {
    if (!_client) return [];
    const data = check(
      await _client
        .from('pins')
        .select(`*, pin_layers!inner(layer_id)`)
        .eq('pin_layers.layer_id', layerId)
        .order('created_at', { ascending: false }),
      'getPinsForLayer'
    );
    return data;
  }

  async function createPin({ name, category, lat, lng, address, phone, notes }) {
    if (!_client) throw new Error('DB not ready');
    const data = check(
      await _client
        .from('pins')
        .insert({ name, category, lat, lng, address, phone, notes })
        .select()
        .single(),
      'createPin'
    );
    return data;
  }

  async function updatePin(id, fields) {
    if (!_client) throw new Error('DB not ready');
    return check(
      await _client.from('pins').update(fields).eq('id', id).select().single(),
      'updatePin'
    );
  }

  async function deletePin(id) {
    if (!_client) throw new Error('DB not ready');
    check(await _client.from('pins').delete().eq('id', id), 'deletePin');
  }

  /* ── Bulk insert pins (for imports / auto-layers) ────────────── */
  async function bulkInsertPins(pinsArray) {
    if (!_client) throw new Error('DB not ready');
    const CHUNK = 50;
    const results = [];
    for (let i = 0; i < pinsArray.length; i += CHUNK) {
      const chunk = pinsArray.slice(i, i + CHUNK);
      const data = check(
        await _client.from('pins').insert(chunk).select(),
        'bulkInsertPins'
      );
      results.push(...data);
    }
    return results;
  }

  /* ═══════════════════════════════════════════════════════════════
     PIN ↔ LAYER ASSIGNMENTS
  ═══════════════════════════════════════════════════════════════ */

  async function assignPinToLayer(pinId, layerId) {
    if (!_client) throw new Error('DB not ready');
    check(
      await _client
        .from('pin_layers')
        .upsert({ pin_id: pinId, layer_id: layerId }, { onConflict: 'pin_id,layer_id' }),
      'assignPinToLayer'
    );
  }

  async function removePinFromLayer(pinId, layerId) {
    if (!_client) throw new Error('DB not ready');
    check(
      await _client
        .from('pin_layers')
        .delete()
        .eq('pin_id', pinId)
        .eq('layer_id', layerId),
      'removePinFromLayer'
    );
  }

  async function bulkAssignPinsToLayer(pinIds, layerId) {
    if (!_client) throw new Error('DB not ready');
    const CHUNK = 100;
    for (let i = 0; i < pinIds.length; i += CHUNK) {
      const rows = pinIds.slice(i, i + CHUNK).map(pin_id => ({ pin_id, layer_id: layerId }));
      check(
        await _client.from('pin_layers').upsert(rows, { onConflict: 'pin_id,layer_id' }),
        'bulkAssignPinsToLayer'
      );
    }
  }

  /* ── Get layer IDs for a given pin ──────────────────────────── */
  async function getLayerIdsForPin(pinId) {
    if (!_client) return [];
    const data = check(
      await _client.from('pin_layers').select('layer_id').eq('pin_id', pinId),
      'getLayerIdsForPin'
    );
    return data.map(r => r.layer_id);
  }

  /* ── Move pin: remove from one layer, add to another ────────── */
  async function movePinToLayer(pinId, fromLayerId, toLayerId) {
    await removePinFromLayer(pinId, fromLayerId);
    await assignPinToLayer(pinId, toLayerId);
  }

  /* ── Ensure system layers exist ──────────────────────────────── */
  async function ensureSystemLayers() {
    if (!_client) return { master: null, today: null };
    const existing = check(
      await _client.from('layers').select('*').eq('is_system', true),
      'ensureSystemLayers'
    );

    const hasMaster = existing.some(l => l.name === 'Master');
    const hasToday  = existing.some(l => l.name === 'Today');

    if (!hasMaster) {
      await createLayer({ name: 'Master', color: '#0f766e', is_system: true });
    }
    if (!hasToday) {
      await createLayer({ name: 'Today', color: '#0ea5e9', is_system: true });
    }

    const all = check(
      await _client.from('layers').select('*').eq('is_system', true),
      'ensureSystemLayers2'
    );
    return {
      master: all.find(l => l.name === 'Master'),
      today:  all.find(l => l.name === 'Today'),
    };
  }

  return {
    init,
    isReady,
    // Layers
    getLayers,
    createLayer,
    renameLayer,
    deleteLayer,
    ensureSystemLayers,
    // Pins
    getPins,
    getPinsForLayer,
    createPin,
    updatePin,
    deletePin,
    bulkInsertPins,
    // Pin-layer relationships
    assignPinToLayer,
    removePinFromLayer,
    bulkAssignPinsToLayer,
    getLayerIdsForPin,
    movePinToLayer,
  };
})();
