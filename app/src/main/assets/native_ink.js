/* Bridges TerraPage's existing floating UI to the native Jetpack Ink canvas behind the WebView.
   Does nothing in a normal browser or Node test run. */
(function () {
  'use strict';
  const B = window.CanvasDesk;
  if (!B || typeof B.hasNativeInk !== 'function' || !B.hasNativeInk()) return;

  // Reveal the hardware-accelerated native ink layer behind the transparent WebView.
  document.documentElement.classList.add('native-ink');
  const style = document.createElement('style');
  style.textContent = [
    'html.native-ink, html.native-ink body, html.native-ink #stage { background: transparent !important; }',
    'html.native-ink #cv { background: transparent !important; visibility: hidden; pointer-events: none !important; }'
  ].join('\n');
  document.head.appendChild(style);

  // One-time migration of existing strokes from WebView localStorage into native storage.
  try {
    if (typeof B.inkHasSavedCanvas === 'function' && !B.inkHasSavedCanvas() && window.TPStore && TPStore.loadItems) {
      const legacy = TPStore.loadItems();
      if (Array.isArray(legacy) && legacy.length) {
        B.inkImportLegacy(JSON.stringify(legacy));
      }
    }
  } catch (e) {}

  // Default stylus pressure preference (saved inside TerraPage's existing deskS).
  if (typeof S !== 'undefined' && S.pen && typeof S.pen.pressure !== 'boolean') {
    S.pen.pressure = true;
  }

  function pushPen() {
    const s = S.pen;
    B.inkSetPen(s.c || '#f5f5f7', +s.w || 4, +s.a || 1, s.pressure !== false);
  }
  function pushMark() {
    const s = S.mark;
    B.inkSetMark(s.c || '#ffd60a', +s.w || 16, +s.a || 0.4);
  }
  function pushErase() {
    const s = S.erase;
    B.inkSetErase(s.mode || 'pixel', +s.w || 20, !!s.scribble, +s.sens || 1.5);
  }

  // Add a Stylus pressure toggle into the existing Pen popover, matching Scribble-to-erase styling.
  function ensurePressureToggle() {
    const pop = document.getElementById('pop-pen');
    if (!pop || pop.querySelector('[data-pressure]')) return;
    const row = document.createElement('div');
    row.className = 'srow';
    row.innerHTML = '<span>Stylus pressure<br><small>Line width responds to press force</small></span>' +
      '<button class="tgl" data-pressure aria-pressed="true" aria-label="Stylus pressure"><i></i></button>';
    pop.appendChild(row);
    const btn = row.querySelector('[data-pressure]');
    btn.setAttribute('aria-pressed', S.pen.pressure !== false ? 'true' : 'false');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      S.pen.pressure = !(S.pen.pressure !== false);
      btn.setAttribute('aria-pressed', S.pen.pressure ? 'true' : 'false');
      if (window.hap) hap();
      if (window.saveS) saveS();
      pushPen();
      scheduleRects();
    });
  }
  ensurePressureToggle();

  // Keep native tool parameters synced whenever any popover slider, swatch, or toggle changes.
  document.addEventListener('input', function () {
    pushPen();
    pushMark();
    pushErase();
  });
  document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('button');
    if (!b) return;
    const d = b.dataset || {};
    if (d.tool) { B.inkSetTool(d.tool); scheduleRects(); }
    if (d.c || d.em || 'scribble' in d || 'pressure' in d) {
      pushPen();
      pushMark();
      pushErase();
    }
    if (d.act === 'undo') B.inkUndo();
    if (d.act === 'redo') B.inkRedo();
    if (d.act === 'zi') B.inkZoomBy(1.25);
    if (d.act === 'zo') B.inkZoomBy(0.8);
    if (d.act === 'z1') B.inkResetZoom();
    if (d.act === 'zlock') setTimeout(function () { B.inkSetZoomLock(!!zoomLock); }, 0);
    if (d.act === 'del') B.inkDeleteSel();
    if (d.act === 'dup') B.inkDuplicateSel();
    if (d.act === 'askai') B.inkAskSelectionAI();
    if (d.act === 'clear') {
      const didClear = B.inkClear();
      if (window.closePops) closePops();
      if (window.toast) toast(didClear ? 'Canvas cleared' : 'Canvas is already empty', didClear ? 'Undo' : undefined, didClear ? function () { B.inkUndo(); } : undefined);
    }
    scheduleRects();
  }, true);

  // Override JS canvas functions that should go straight to NativeInkView.
  window.setTool = function (t) {
    if (window.closePops) closePops();
    tool = t;
    B.inkSetTool(t);
    if (window.sync) sync();
    scheduleRects();
  };
  window.undo = function () { B.inkUndo(); };
  window.redo = function () { B.inkRedo(); };
  window.delSel = function () { B.inkDeleteSel(); };
  window.dupSel = function () { B.inkDuplicateSel(); };
  window.askSelectionAI = function () { B.inkAskSelectionAI(); };
  window.writeText = function (s) {
    B.inkAddText(String(s || ''), (COLORS && COLORS[0]) || '#f5f5f7');
    if (window.toast) toast('Added to canvas', 'Undo', function () { B.inkUndo(); });
  };
  window.zoomAt = function (k) { B.inkZoomBy(k); };
  window.resetZoom = function () { B.inkResetZoom(); };
  window.exportPng = function () {
    const name = 'TerraPage-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
    B.inkExportPng(name);
  };

  // Receive state updates from NativeInkView (zoom %, undo/redo buttons, selection bar).
  window.__nativeInkState = function (st) {
    if (!st) return;
    if (typeof st.zoom === 'number') {
      view.z = st.zoom;
      const zp = document.getElementById('zp');
      if (zp) zp.textContent = Math.round(st.zoom * 100) + '%';
    }
    if (typeof st.lock === 'boolean') {
      zoomLock = st.lock;
      const zb = document.querySelector('[data-act=zlock]');
      if (zb) zb.setAttribute('aria-pressed', zoomLock ? 'true' : 'false');
    }
    if (typeof st.canUndo === 'boolean' && bUndo) bUndo.disabled = !st.canUndo;
    if (typeof st.canRedo === 'boolean' && bRedo) bRedo.disabled = !st.canRedo;
    const bar = document.getElementById('selbar');
    if (bar) {
      bar.classList.toggle('show', !!st.selShow);
      if (st.selShow && typeof st.selX === 'number' && typeof st.selY === 'number') {
        bar.style.left = Math.max(140, Math.min(window.innerWidth - 140, st.selX)) + 'px';
        bar.style.top = st.selY + 'px';
      }
      scheduleRects();
    }
  };

  // Hide dock while drawing on empty canvas (matches TerraPage's existing behavior).
  window.__nativeInkActive = function (active) {
    if (active) {
      if (window.closePops) closePops();
      dock.classList.add('away');
    } else {
      dock.classList.remove('away');
    }
    scheduleRects();
  };

  // Report floating UI rects so touches outside them go directly to NativeInkView.
  const UI_SELECTORS = [
    '#dock', '.pop.open', '#cpop.open', '#zoom', '#topbar',
    '#calc:not([hidden])', '#aichat:not([hidden])',
    '#omr:not([hidden])', '#omrside.on',
    '#selbar.show', '#upop.open', '#toast.show',
    '#savewarn:not([hidden])'
  ].join(',');

  let rectRaf = 0;
  function sendUiRects() {
    rectRaf = 0;
    const rects = [];
    const nodes = document.querySelectorAll(UI_SELECTORS);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.id === 'dock' && el.classList.contains('away')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) {
        rects.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
      }
    }
    try { B.inkSetUiRects(JSON.stringify(rects)); } catch (e) {}
  }
  function scheduleRects() {
    if (!rectRaf) rectRaf = requestAnimationFrame(sendUiRects);
  }
  window.__tpScheduleRects = scheduleRects;

  const mo = new MutationObserver(scheduleRects);
  mo.observe(document.getElementById('stage') || document.body, {
    attributes: true,
    attributeFilter: ['class', 'hidden', 'style'],
    childList: true,
    subtree: true
  });
  window.addEventListener('resize', scheduleRects);
  window.addEventListener('pointerup', scheduleRects, true);
  setInterval(sendUiRects, 600);

  // Initial sync to native ink engine.
  pushPen();
  pushMark();
  pushErase();
  B.inkSetTool(tool || 'pen');
  B.inkSetZoomLock(!!zoomLock);
  try {
    const st = JSON.parse(B.inkGetState());
    window.__nativeInkState(st);
  } catch (e) {}
  scheduleRects();
})();
