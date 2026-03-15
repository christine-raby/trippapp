/**
 * ai.js — AI-powered layer generation using Claude (claude-sonnet-4-20250514).
 *
 * The user describes what they want in plain English. Claude returns a JSON
 * array of pins. Those pins are added as a new layer.
 *
 * Note: The Anthropic API key is used client-side. This is acceptable for a
 * private-URL personal app. For a public app, proxy through a backend.
 */

const AI = (() => {
  const MODEL = 'claude-sonnet-4-20250514';
  const API_URL = 'https://api.anthropic.com/v1/messages';

  const SYSTEM_PROMPT = `You are a New Zealand travel assistant helping plan a road trip.

When the user describes places they want to visit, you return a JSON array of pins.
Each pin has this exact structure:
{
  "name": "Place Name",
  "lat": -43.532,
  "lng": 172.636,
  "category": "restaurant",
  "notes": "Optional note about this place"
}

Valid category values: beach, restaurant, hotel, activity, rest_stop, doc, parking, custom

Rules:
- Return ONLY a valid JSON array, no markdown, no explanation, no \`\`\` fences.
- Use accurate New Zealand GPS coordinates.
- Include 5–20 pins unless the user specifies a number.
- If you don't know exact coordinates, use the approximate centre of the town/area.
- For "petrol stations between X and Y", list major towns along the route with a note about petrol.
- For scenic spots, lookouts, or viewpoints, use the activity category.
- For DOC huts, tracks, or conservation areas, use the doc category.
- For beaches, swimming holes, use beach.
- Prioritise well-known, publicly accessible places.`;

  /* ── Init ───────────────────────────────────────────────────── */
  function init() {
    _wireUI();
  }

  /* ── Wire UI ─────────────────────────────────────────────────── */
  function _wireUI() {
    // Example chips
    document.querySelectorAll('.example-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const textarea = document.getElementById('ai-prompt');
        if (textarea) textarea.value = chip.dataset.example;
        textarea?.focus();
      });
    });

    // Generate button
    document.getElementById('btn-generate-ai').addEventListener('click', generate);

    // Also submit on Ctrl/Cmd+Enter in textarea
    document.getElementById('ai-prompt').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') generate();
    });
  }

  /* ── Main generate function ──────────────────────────────────── */
  async function generate() {
    const promptEl   = document.getElementById('ai-prompt');
    const loadingEl  = document.getElementById('ai-loading');
    const resultEl   = document.getElementById('ai-result');
    const generateBtn = document.getElementById('btn-generate-ai');

    const prompt = promptEl.value.trim();
    if (!prompt) {
      UI.toast('Please describe what places you want', 'warning');
      return;
    }

    const apiKey = CONFIG.ANTHROPIC_KEY;
    if (!apiKey || apiKey.startsWith('REPLACE')) {
      UI.toast('Anthropic API key not configured', 'error');
      return;
    }

    loadingEl.classList.remove('hidden');
    resultEl.classList.add('hidden');
    UI.setLoading(generateBtn, true);

    try {
      const pins = await _callClaude(prompt, apiKey);

      if (!pins.length) {
        throw new Error('No pins returned. Try a more specific request.');
      }

      loadingEl.classList.add('hidden');
      resultEl.className = 'ai-result';
      resultEl.innerHTML = `Found <strong>${pins.length}</strong> places — creating layer…`;
      resultEl.classList.remove('hidden');

      // Create layer named after the prompt (truncated)
      const layerName = prompt.length > 40 ? prompt.slice(0, 40) + '…' : prompt;
      const layer = await Layers.createLayer(layerName, '#6366f1');

      // Map to pin data
      const pinData = pins.map(p => ({
        name:     p.name || 'Unnamed',
        category: p.category || 'custom',
        lat:      Number(p.lat),
        lng:      Number(p.lng),
        notes:    p.notes || null,
        address:  null,
        phone:    null,
      })).filter(p => !isNaN(p.lat) && !isNaN(p.lng));

      const created = await Pins.addPinsToLayer(pinData, layer.id);
      Layers.updateCount(layer.id, created.length);

      resultEl.className = 'ai-result success';
      resultEl.innerHTML = `
        ✅ Created layer "<strong>${_esc(layerName)}</strong>"
        with <strong>${created.length}</strong> pins.
        <br><br>
        <button class="btn-primary" id="ai-view-layer" style="margin-top:8px">View on map</button>
      `;

      document.getElementById('ai-view-layer').addEventListener('click', () => {
        UI.closeDrawer('drawer-ai');
        UI.openDrawer('drawer-layers');
      });

      promptEl.value = '';
      UI.toast(`Layer "${layerName}" created with ${created.length} pins`, 'success');
    } catch (e) {
      loadingEl.classList.add('hidden');
      resultEl.className = 'ai-result error';
      resultEl.textContent = `❌ ${e.message}`;
      resultEl.classList.remove('hidden');
      UI.toast('AI generation failed', 'error');
    } finally {
      UI.setLoading(generateBtn, false);
    }
  }

  /* ── Call Claude API ─────────────────────────────────────────── */
  async function _callClaude(userPrompt, apiKey) {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-calls': 'true',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages: [
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `API error ${response.status}`);
    }

    const data = await response.json();
    const rawText = data.content?.[0]?.text || '';

    // Parse the JSON array from Claude's response
    try {
      // Strip any accidental markdown fences
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/m, '')
        .replace(/```\s*$/m, '')
        .trim();
      return JSON.parse(cleaned);
    } catch {
      throw new Error('Claude returned invalid JSON. Try rephrasing your request.');
    }
  }

  function _esc(str) {
    return String(str || '')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;');
  }

  return { init, generate };
})();
