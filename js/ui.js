/**
 * ui.js — Drawer system, toast notifications, long-press detection,
 *          modal management, and touch interaction utilities.
 */

const UI = (() => {
  /* ── Active drawer tracking ────────────────────────────────── */
  let _activeDrawer = null;
  const backdrop = document.getElementById('backdrop');

  /* ── Drawer open/close ─────────────────────────────────────── */
  function openDrawer(drawerId) {
    // Close any currently open drawer first
    if (_activeDrawer && _activeDrawer !== drawerId) {
      _closeDrawerEl(document.getElementById(_activeDrawer));
    }

    const el = document.getElementById(drawerId);
    if (!el) return;

    el.classList.remove('hidden');
    // Force reflow before adding 'open' to trigger CSS transition
    el.getBoundingClientRect();
    el.classList.add('open');

    backdrop.classList.remove('hidden');
    _activeDrawer = drawerId;

    // Trap focus inside drawer
    trapFocus(el);
  }

  function closeDrawer(drawerId) {
    const el = document.getElementById(drawerId);
    _closeDrawerEl(el);
  }

  function _closeDrawerEl(el) {
    if (!el) return;
    el.classList.remove('open');
    backdrop.classList.add('hidden');
    _activeDrawer = null;

    // Wait for transition before hiding (display:none)
    el.addEventListener('transitionend', () => {
      if (!el.classList.contains('open')) el.classList.add('hidden');
    }, { once: true });
  }

  function closeAllDrawers() {
    document.querySelectorAll('.drawer.open').forEach(el => _closeDrawerEl(el));
    backdrop.classList.add('hidden');
    _activeDrawer = null;
  }

  function isDrawerOpen(drawerId) {
    const el = document.getElementById(drawerId);
    return el && el.classList.contains('open');
  }

  /* ── Backdrop tap closes drawer ────────────────────────────── */
  backdrop.addEventListener('click', closeAllDrawers);

  /* ── Wire all [data-drawer-close] buttons ──────────────────── */
  document.querySelectorAll('[data-drawer-close]').forEach(btn => {
    btn.addEventListener('click', () => closeDrawer(btn.dataset.drawerClose));
  });

  /* ── Swipe-down-to-close on drawers ────────────────────────── */
  document.querySelectorAll('.drawer').forEach(drawer => {
    let startY = 0;
    let isDragging = false;

    const handle = drawer.querySelector('.drawer-handle');
    const dragTarget = handle || drawer;

    dragTarget.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
      isDragging = true;
    }, { passive: true });

    dragTarget.addEventListener('touchmove', (e) => {
      if (!isDragging) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0) {
        drawer.style.transform = `translateY(${dy}px)`;
      }
    }, { passive: true });

    dragTarget.addEventListener('touchend', (e) => {
      if (!isDragging) return;
      isDragging = false;
      const dy = e.changedTouches[0].clientY - startY;
      drawer.style.transform = '';
      if (dy > 80) {
        _closeDrawerEl(drawer);
      }
    }, { passive: true });
  });

  /* ── Context menus ─────────────────────────────────────────── */
  function showContextMenu(menuId) {
    const el = document.getElementById(menuId);
    if (!el) return;
    hideAllContextMenus();
    el.classList.remove('hidden');
    backdrop.classList.remove('hidden');
  }

  function hideContextMenu(menuId) {
    const el = document.getElementById(menuId);
    if (el) el.classList.add('hidden');
    backdrop.classList.add('hidden');
  }

  function hideAllContextMenus() {
    document.querySelectorAll('.context-menu').forEach(m => m.classList.add('hidden'));
  }

  /* ── Modal ─────────────────────────────────────────────────── */
  function showModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) {
      el.classList.remove('hidden');
      trapFocus(el);
    }
  }

  function hideModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add('hidden');
  }

  /* ── Toast notifications ────────────────────────────────────── */
  function toast(message, type = 'info', durationMs = 3000) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.3s';
      setTimeout(() => el.remove(), 300);
    }, durationMs);
  }

  /* ── Long-press detection ───────────────────────────────────── */
  /**
   * Attach a long-press handler to an element.
   * @param {Element} el
   * @param {Function} callback — called with the touch/mouse event
   * @param {number} delayMs — default 600ms
   * @returns {Function} — call to remove listeners
   */
  function onLongPress(el, callback, delayMs = 600) {
    let timer = null;
    let moved = false;

    function start(e) {
      moved = false;
      timer = setTimeout(() => {
        if (!moved) {
          callback(e);
        }
      }, delayMs);
    }

    function cancel() {
      clearTimeout(timer);
      timer = null;
    }

    function onMove() {
      moved = true;
      cancel();
    }

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', cancel, { passive: true });
    el.addEventListener('touchcancel', cancel, { passive: true });

    // Also support desktop right-click as stand-in
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      callback(e);
    });

    return function removeListeners() {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', cancel);
      el.removeEventListener('touchcancel', cancel);
      el.removeEventListener('contextmenu', callback);
    };
  }

  /* ── Focus trap for accessibility ──────────────────────────── */
  function trapFocus(el) {
    const focusable = el.querySelectorAll(
      'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable.length) return;
    focusable[0].focus({ preventScroll: true });
  }

  /* ── Set loading state on a button ─────────────────────────── */
  function setLoading(btn, loading) {
    if (loading) {
      btn._origText = btn.innerHTML;
      btn.innerHTML = '<div class="spinner"></div>';
      btn.disabled = true;
    } else {
      btn.innerHTML = btn._origText || btn.innerHTML;
      btn.disabled = false;
    }
  }

  /* ── Update inner text/HTML helpers ────────────────────────── */
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setHTML(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  /* ── Public API ─────────────────────────────────────────────── */
  return {
    openDrawer,
    closeDrawer,
    closeAllDrawers,
    isDrawerOpen,
    showContextMenu,
    hideContextMenu,
    hideAllContextMenus,
    showModal,
    hideModal,
    toast,
    onLongPress,
    setLoading,
    setText,
    setHTML,
  };
})();
