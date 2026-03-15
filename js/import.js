/**
 * import.js — KML file import.
 *
 * Parses KML files exported from Google My Maps.
 * Each <Placemark> becomes a pin; all pins are added to a new
 * layer named after the file.
 */

const Import = (() => {
  /* ── Init ───────────────────────────────────────────────────── */
  function init() {
    _wireUI();
  }

  /* ── Wire the import drawer UI ───────────────────────────────── */
  function _wireUI() {
    const input   = document.getElementById('kml-file-input');
    const dropZone = document.getElementById('kml-drop-zone');
    const label   = document.getElementById('kml-drop-label');

    // File input change
    input.addEventListener('change', () => {
      if (input.files?.length) {
        label.textContent = input.files[0].name;
        _processFile(input.files[0]);
      }
    });

    // Drag and drop
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file && (file.name.endsWith('.kml') || file.name.endsWith('.kmz'))) {
        label.textContent = file.name;
        _processFile(file);
      } else {
        UI.toast('Please drop a .kml file', 'warning');
      }
    });
  }

  /* ── Process a KML file ──────────────────────────────────────── */
  async function _processFile(file) {
    const progressEl  = document.getElementById('import-progress');
    const progressBar = document.getElementById('import-progress-bar');
    const statusText  = document.getElementById('import-status-text');
    const resultEl    = document.getElementById('import-result');

    progressEl.classList.remove('hidden');
    resultEl.classList.add('hidden');
    progressBar.style.width = '10%';
    statusText.textContent = 'Reading file…';

    try {
      const text = await file.text();
      progressBar.style.width = '30%';
      statusText.textContent = 'Parsing KML…';

      const placemarks = _parseKML(text);
      if (!placemarks.length) {
        throw new Error('No placemarks found in this KML file.');
      }

      progressBar.style.width = '50%';
      statusText.textContent = `Found ${placemarks.length} pins — creating layer…`;

      // Layer name = filename without extension
      const layerName = file.name.replace(/\.(kml|kmz)$/i, '');
      const layer = await Layers.createLayer(layerName);

      progressBar.style.width = '70%';
      statusText.textContent = `Saving ${placemarks.length} pins…`;

      // Map placemarks to pin data
      const pinData = placemarks.map(p => ({
        name:     p.name || 'Unnamed pin',
        category: _guessCategory(p.name || '', p.description || ''),
        lat:      p.lat,
        lng:      p.lng,
        notes:    p.description || null,
        address:  null,
        phone:    null,
      }));

      const created = await Pins.addPinsToLayer(pinData, layer.id);

      progressBar.style.width = '100%';
      statusText.textContent = 'Done!';

      Layers.updateCount(layer.id, created.length);

      resultEl.className = 'import-result success';
      resultEl.innerHTML = `
        ✅ Imported <strong>${created.length}</strong> pins into layer
        "<strong>${_esc(layerName)}</strong>".
      `;
      resultEl.classList.remove('hidden');

      UI.toast(`Imported ${created.length} pins`, 'success');

      setTimeout(() => progressEl.classList.add('hidden'), 2000);
    } catch (e) {
      progressEl.classList.add('hidden');
      resultEl.className = 'import-result error';
      resultEl.textContent = `❌ Import failed: ${e.message}`;
      resultEl.classList.remove('hidden');
      UI.toast('Import failed: ' + e.message, 'error');
    }
  }

  /* ── Parse KML XML ────────────────────────────────────────────── */
  function _parseKML(kmlText) {
    const parser = new DOMParser();
    const doc    = parser.parseFromString(kmlText, 'application/xml');

    // Check for parse error
    const parseError = doc.querySelector('parsererror');
    if (parseError) throw new Error('Invalid KML file: ' + parseError.textContent.trim().slice(0, 100));

    const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
    const results = [];

    for (const pm of placemarks) {
      const name = _getTagText(pm, 'name');

      // Get description (strip CDATA and HTML)
      let description = _getTagText(pm, 'description');
      if (description) {
        // Remove CDATA wrapper if present
        description = description.replace(/<!\[CDATA\[|\]\]>/g, '').trim();
        // Strip HTML tags
        const tmp = document.createElement('div');
        tmp.innerHTML = description;
        description = tmp.textContent || tmp.innerText || '';
        description = description.trim();
      }

      // Try Point coordinates first
      const coordsEl = pm.querySelector('Point coordinates');
      if (coordsEl) {
        const [lng, lat] = coordsEl.textContent.trim().split(',').map(Number);
        if (!isNaN(lat) && !isNaN(lng)) {
          results.push({ name, description, lat, lng });
          continue;
        }
      }

      // Try LineString / Polygon centroid (take first coordinate)
      const altCoordsEl = pm.querySelector('LineString coordinates, Polygon coordinates, outerBoundaryIs coordinates');
      if (altCoordsEl) {
        const pairs = altCoordsEl.textContent.trim().split(/\s+/);
        const [lng, lat] = pairs[0].split(',').map(Number);
        if (!isNaN(lat) && !isNaN(lng)) {
          results.push({ name, description, lat, lng });
        }
      }
    }

    return results;
  }

  function _getTagText(el, tag) {
    const child = el.querySelector(tag);
    return child ? child.textContent.trim() : '';
  }

  /* ── Guess a category from name/description keywords ────────── */
  function _guessCategory(name, desc) {
    const text = (name + ' ' + desc).toLowerCase();
    if (/beach|bay|coast|surf|swim/.test(text))              return 'beach';
    if (/restaurant|cafe|coffee|food|eat|bar|pub|pizza/.test(text)) return 'restaurant';
    if (/hotel|motel|lodge|hostel|accommodation|stay/.test(text))   return 'hotel';
    if (/doc|conservation|hut|track|trail|walk|tramp/.test(text))   return 'doc';
    if (/park|parking|carpark/.test(text))                   return 'parking';
    if (/rest.?stop|rest.?area|picnic/.test(text))           return 'rest_stop';
    if (/museum|gallery|tour|attraction|sight|view|lookout/.test(text)) return 'activity';
    return 'custom';
  }

  function _esc(str) {
    return String(str || '')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;');
  }

  return { init };
})();
