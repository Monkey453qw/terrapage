/* Shared storage safety, data validation and small pure helpers.
   Loaded before the page script, omr.js, app.js and ai.js. No DOM access here,
   so the same file can run in the Node test suite. */
(function (root) {
  'use strict';

  const PENDING = Object.create(null);
  let uiShow = null;
  let uiHide = null;
  let warning = false;

  function storage() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  function pendingEmpty() {
    return Object.keys(PENDING).length === 0;
  }

  function notify() {
    if (warning) {
      if (uiShow) uiShow();
    } else if (uiHide) {
      uiHide();
    }
  }

  function setUI(show, hide) {
    uiShow = typeof show === 'function' ? show : null;
    uiHide = typeof hide === 'function' ? hide : null;
    notify();
  }

  /* Write one value. On a quota or security error the value stays pending and
     the unsaved warning stays on until a write or flush succeeds. */
  function write(key, value) {
    const s = storage();
    const text = String(value);
    if (!s) {
      PENDING[key] = text;
      warning = true;
      notify();
      return false;
    }
    try {
      s.setItem(key, text);
      delete PENDING[key];
      if (pendingEmpty()) warning = false;
      notify();
      return true;
    } catch (e) {
      PENDING[key] = text;
      warning = true;
      notify();
      return false;
    }
  }

  function flush() {
    const s = storage();
    if (!pendingEmpty()) {
      if (!s) {
        warning = true;
        notify();
        return false;
      }
      for (const key of Object.keys(PENDING)) {
        try {
          s.setItem(key, PENDING[key]);
          delete PENDING[key];
        } catch (e) {
          /* Keep this value pending. */
        }
      }
    }
    warning = !pendingEmpty();
    notify();
    return !warning;
  }

  function pendingKeys() {
    return Object.keys(PENDING);
  }

  function isWarning() {
    return warning;
  }

  function read(key, fallback) {
    try {
      const s = storage();
      if (!s) return fallback;
      const v = s.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function remove(key) {
    const s = storage();
    if (!s) return false;
    try {
      s.removeItem(key);
      delete PENDING[key];
      if (pendingEmpty()) warning = false;
      notify();
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- chunked document storage ---------- */
  const DOC_KEY = 'deskv1';
  const MANIFEST_KEY = 'deskv1.m';
  const CHUNK_PREFIX = 'deskv1.c.';
  const CHUNK_MAX = 80;
  let docChunks = new Map();
  let itemChunk = new WeakMap();
  let nextChunkId = 1;
  let lastIdsJson = '';

  function loadItems() {
    docChunks = new Map();
    itemChunk = new WeakMap();
    nextChunkId = 1;
    lastIdsJson = '';
    const mText = read(MANIFEST_KEY, null);
    if (mText != null) {
      let ids = null;
      try {
        const m = JSON.parse(mText);
        if (isObj(m) && Array.isArray(m.ids)) ids = m.ids;
      } catch (e) {
        ids = null;
      }
      if (ids) {
        const all = [];
        const kept = [];
        for (const id of ids) {
          if (!isInt(id) || id < 1) continue;
          const cText = read(CHUNK_PREFIX + id, null);
          if (cText == null) continue;
          let arr = null;
          try { arr = sanitizeItems(JSON.parse(cText)); } catch (e) { arr = null; }
          if (!arr || !arr.length) continue;
          docChunks.set(id, { items: arr, json: JSON.stringify(arr) });
          kept.push(id);
          if (id >= nextChunkId) nextChunkId = id + 1;
          for (const it of arr) {
            itemChunk.set(it, id);
            all.push(it);
          }
        }
        lastIdsJson = JSON.stringify(kept);
        return all.slice(0, 5000);
      }
    }
    try {
      return sanitizeItems(JSON.parse(read(DOC_KEY, '[]')));
    } catch (e) {
      return [];
    }
  }

  /* Saves only chunks whose items changed. Unchanged chunks keep their stored JSON. */
  function saveItems(items) {
    if (!Array.isArray(items)) return false;
    const oldChunks = docChunks;
    const groups = [];
    const usedOld = new Set();
    for (const it of items) {
      const oldId = itemChunk.get(it);
      let g = groups.length ? groups[groups.length - 1] : null;
      if (oldId != null && oldChunks.has(oldId) && !usedOld.has(oldId)) {
        if (!g || g.id !== oldId) {
          g = { id: oldId, items: [] };
          groups.push(g);
        }
        usedOld.add(oldId);
        g.items.push(it);
      } else {
        if (!g || g.items.length >= CHUNK_MAX) {
          g = { id: nextChunkId++, items: [] };
          groups.push(g);
        }
        g.items.push(it);
      }
    }
    let allOk = true;
    const newChunks = new Map();
    for (const g of groups) {
      const old = oldChunks.get(g.id);
      let json = old ? old.json : null;
      let same = !!old && old.items.length === g.items.length;
      if (same) {
        for (let i = 0; i < g.items.length; i++) {
          if (old.items[i] !== g.items[i]) { same = false; break; }
        }
      }
      if (!same) {
        json = JSON.stringify(g.items);
        if (!write(CHUNK_PREFIX + g.id, json)) allOk = false;
      }
      newChunks.set(g.id, { items: g.items.slice(), json: json });
      for (const it of g.items) itemChunk.set(it, g.id);
    }
    const ids = groups.map(g => g.id);
    const idsJson = JSON.stringify(ids);
    const pendingChunk = pendingKeys().some(k => k.indexOf(CHUNK_PREFIX) === 0);
    if (idsJson !== lastIdsJson && allOk && !pendingChunk) {
      if (write(MANIFEST_KEY, JSON.stringify({ v: 1, ids: ids }))) lastIdsJson = idsJson;
      else allOk = false;
    }
    docChunks = newChunks;
    if (allOk) {
      for (const id of oldChunks.keys()) if (!newChunks.has(id)) remove(CHUNK_PREFIX + id);
      remove(DOC_KEY);
      return true;
    }
    return false;
  }

  /* ---------- validation helpers ---------- */
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const isInt = v => isNum(v) && Math.floor(v) === v;
  const isColor = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const OPT = ['A', 'B', 'C', 'D'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function sanitizeSettings(raw) {
    const out = {
      pen: { c: '#f5f5f7', w: 4, a: 1 },
      mark: { c: '#ffd60a', w: 16, a: 0.4 },
      erase: { w: 20, mode: 'pixel', sens: 1.5, scribble: false }
    };
    if (!isObj(raw)) return out;
    for (const t of ['pen', 'mark']) {
      const src = raw[t];
      if (!isObj(src)) continue;
      if (isColor(src.c)) out[t].c = src.c;
      if (isNum(src.w)) out[t].w = clamp(src.w, t === 'pen' ? 1 : 6, t === 'pen' ? 24 : 48);
      if (isNum(src.a)) out[t].a = clamp(src.a, 0.05, 1);
    }
    const e = raw.erase;
    if (isObj(e)) {
      if (isNum(e.w)) out.erase.w = clamp(e.w, 6, 60);
      if (e.mode === 'pixel' || e.mode === 'stroke' || e.mode === 'lasso') out.erase.mode = e.mode;
      if (isNum(e.sens)) out.erase.sens = clamp(e.sens, 0.5, 4);
      if (typeof e.scribble === 'boolean') out.erase.scribble = e.scribble;
    }
    return out;
  }

  function sanitizeView(raw) {
    const out = { x: 0, y: 0, z: 1, lock: false };
    if (!isObj(raw)) return out;
    if (isNum(raw.x)) out.x = clamp(raw.x, -1e6, 1e6);
    if (isNum(raw.y)) out.y = clamp(raw.y, -1e6, 1e6);
    if (isNum(raw.z)) out.z = clamp(raw.z, 0.15, 6);
    if (raw.lock === true) out.lock = true;
    return out;
  }

  function sanitizeDock(raw) {
    if (!isObj(raw)) return null;
    if (!isNum(raw.x) || !isNum(raw.y)) return null;
    return { x: clamp(raw.x, -1e6, 1e6), y: clamp(raw.y, -1e6, 1e6) };
  }

  function sanitizeItems(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const max = Math.min(raw.length, 5000);
    for (let i = 0; i < max; i++) {
      const it = raw[i];
      if (!isObj(it)) continue;
      if (it.t === 's') {
        if (!Array.isArray(it.p) || it.p.length < 2 || it.p.length % 2 !== 0 || it.p.length > 40000) continue;
        if (!isColor(it.c) || !isNum(it.w) || it.w <= 0 || it.w > 200 || !isNum(it.a) || it.a < 0 || it.a > 1) continue;
        const p = new Array(it.p.length);
        let ok = true;
        for (let j = 0; j < it.p.length; j++) {
          const v = it.p[j];
          if (!isNum(v) || Math.abs(v) > 1e7) { ok = false; break; }
          p[j] = +v.toFixed(1);
        }
        if (!ok) continue;
        out.push({ t: 's', p: p, c: it.c, w: it.w, a: it.a });
      } else if (it.t === 'x') {
        if (typeof it.s !== 'string' || it.s.length === 0 || it.s.length > 10000) continue;
        if (!isNum(it.x) || !isNum(it.y) || Math.abs(it.x) > 1e7 || Math.abs(it.y) > 1e7) continue;
        if (!isColor(it.c)) continue;
        out.push({ t: 'x', s: it.s, x: it.x, y: it.y, c: it.c });
      }
    }
    return out;
  }

  function cleanMarkMap(raw, count) {
    const out = {};
    if (!isObj(raw)) return out;
    for (const key of Object.keys(raw)) {
      if (!/^[1-9]\d*$/.test(key)) continue;
      const q = Number(key);
      if (!Number.isSafeInteger(q) || q < 1 || q > count) continue;
      const val = raw[key];
      if (typeof val !== 'string' || OPT.indexOf(val) === -1) continue;
      out[String(q)] = val;
    }
    return out;
  }

  function sanitizeOmr(raw) {
    const out = { count: 50, marks: {}, key: {}, step: 1, scroll: 0 };
    if (!isObj(raw)) return out;
    if (isInt(raw.count)) out.count = clamp(raw.count, 1, 500);
    if (isInt(raw.step) && raw.step >= 1 && raw.step <= 4) out.step = raw.step;
    if (isNum(raw.scroll) && raw.scroll >= 0) out.scroll = clamp(raw.scroll, 0, 1e7);
    out.marks = cleanMarkMap(raw.marks, out.count);
    out.key = cleanMarkMap(raw.key, out.count);
    return out;
  }

  function omrScore(omr) {
    const data = sanitizeOmr(omr);
    const m = data.marks;
    const k = data.key;
    const c = data.count;
    let cor = 0;
    let wr = 0;
    let att = 0;
    const rows = [];
    for (let q = 1; q <= c; q++) {
      const a = Object.prototype.hasOwnProperty.call(m, q) ? m[q] : '';
      const b = Object.prototype.hasOwnProperty.call(k, q) ? k[q] : '';
      if (a) att++;
      let cls = 'bl';
      let lab = '–';
      if (a && b) {
        if (a === b) { cor++; cls = 'ok'; lab = a; }
        else { wr++; cls = 'no'; lab = a + ' · ' + b; }
      } else if (a && !b) {
        wr++; cls = 'no'; lab = a;
      }
      rows.push({ q: q, cls: cls, lab: lab });
    }
    return { c: c, cor: cor, wr: wr, att: att, blank: c - att, acc: att ? cor / att * 100 : 0, rows: rows };
  }

  function aiSendState(state) {
    const text = state && typeof state.text === 'string' ? state.text.trim() : '';
    const hasKey = !!(state && state.hasKey);
    const busy = !!(state && state.busy);
    let reason = '';
    if (!hasKey) reason = 'key';
    else if (busy) reason = 'busy';
    else if (!text) reason = 'empty';
    return { disabled: reason !== '', reason: reason };
  }

  /* ---------- undo / redo history ---------- */
  const HIST_MAX = 10;

  function trimHist(arr) {
    if (arr.length > HIST_MAX) arr.splice(0, arr.length - HIST_MAX);
  }

  function histPush(hist, fut, items, next) {
    hist.push(items);
    trimHist(hist);
    fut.length = 0;
    return next;
  }

  function histUndo(hist, fut, items) {
    if (!hist.length) return null;
    fut.push(items);
    trimHist(fut);
    return hist.pop();
  }

  function histRedo(hist, fut, items) {
    if (!fut.length) return null;
    hist.push(items);
    trimHist(hist);
    return fut.pop();
  }

  const api = {
    write: write,
    flush: flush,
    pendingKeys: pendingKeys,
    isWarning: isWarning,
    setUI: setUI,
    read: read,
    remove: remove,
    loadItems: loadItems,
    saveItems: saveItems,
    sanitizeSettings: sanitizeSettings,
    sanitizeView: sanitizeView,
    sanitizeDock: sanitizeDock,
    sanitizeItems: sanitizeItems,
    sanitizeOmr: sanitizeOmr,
    omrScore: omrScore,
    aiSendState: aiSendState,
    history: {
      push: histPush,
      undo: histUndo,
      redo: histRedo
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TPStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
