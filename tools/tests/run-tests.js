'use strict';

/* Lightweight tests for the shared browser logic. No third-party packages. */
const assert = require('assert');
const path = require('path');

const storePath = path.join(__dirname, '..', '..', 'app', 'src', 'main', 'assets', 'store.js');
const TPStore = require(storePath);

let data = {};
let shouldFail = false;

global.localStorage = {
  getItem: function (key) {
    return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
  },
  setItem: function (key, value) {
    if (shouldFail) {
      const e = new Error('QuotaExceededError');
      e.name = 'QuotaExceededError';
      throw e;
    }
    data[key] = String(value);
  },
  removeItem: function (key) { delete data[key]; },
  clear: function () { data = {}; }
};

function resetStorage() {
  shouldFail = false;
  if (!global.localStorage) {
    global.localStorage = {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
      setItem: function (key, value) {
        if (shouldFail) throw new Error('QuotaExceededError');
        data[key] = String(value);
      },
      removeItem: function (key) { delete data[key]; },
      clear: function () { data = {}; }
    };
  }
  TPStore.flush();
  data = {};
}

const tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('storage failure shows warning and retries on flush', function () {
  resetStorage();
  let shown = 0;
  let hidden = 0;
  TPStore.setUI(function () { shown++; }, function () { hidden++; });

  shouldFail = true;
  assert.strictEqual(TPStore.write('deskv1', '[]'), false);
  assert.strictEqual(TPStore.isWarning(), true);
  assert.deepStrictEqual(TPStore.pendingKeys(), ['deskv1']);
  assert.ok(shown >= 1);

  shouldFail = false;
  assert.strictEqual(TPStore.flush(), true);
  assert.strictEqual(data.deskv1, '[]');
  assert.strictEqual(TPStore.isWarning(), false);
  assert.deepStrictEqual(TPStore.pendingKeys(), []);
  assert.ok(hidden >= 1);
});

test('warning stays on while any failed save is still pending', function () {
  resetStorage();
  shouldFail = true;
  assert.strictEqual(TPStore.write('deskS', '{}'), false);
  assert.strictEqual(TPStore.isWarning(), true);

  shouldFail = false;
  assert.strictEqual(TPStore.write('deskV', '{}'), true);
  assert.strictEqual(TPStore.isWarning(), true, 'warning must stay while deskS is unsaved');
  assert.deepStrictEqual(TPStore.pendingKeys(), ['deskS']);

  assert.strictEqual(TPStore.flush(), true);
  assert.strictEqual(TPStore.isWarning(), false);
  assert.strictEqual(data.deskS, '{}');
});

test('a later successful save of the same key clears the warning', function () {
  resetStorage();
  shouldFail = true;
  assert.strictEqual(TPStore.write('deskO', '{"step":2}'), false);
  assert.strictEqual(TPStore.isWarning(), true);
  shouldFail = false;
  assert.strictEqual(TPStore.write('deskO', '{"step":3}'), true);
  assert.strictEqual(TPStore.isWarning(), false);
  assert.strictEqual(data.deskO, '{"step":3}');
});

test('missing localStorage does not throw and keeps the warning on', function () {
  resetStorage();
  const real = global.localStorage;
  global.localStorage = undefined;
  assert.strictEqual(TPStore.write('deskV', '[1]'), false);
  assert.strictEqual(TPStore.isWarning(), true);
  assert.strictEqual(TPStore.flush(), false);
  assert.strictEqual(TPStore.isWarning(), true);
  global.localStorage = real;
  assert.strictEqual(TPStore.flush(), true);
  assert.strictEqual(TPStore.isWarning(), false);
  assert.strictEqual(data.deskV, '[1]');
});

test('OMR data validation rejects bad count, step, marks and key', function () {
  const clean = TPStore.sanitizeOmr({
    count: 2,
    step: 9,
    scroll: -5,
    marks: { '1': 'A', '2': 'Z', '0': 'A', '3': 'B', '__proto__': 'A', 'x': 'C' },
    key: { '1': 'B', '2': 'C', '501': 'A' }
  });
  assert.strictEqual(clean.count, 2);
  assert.strictEqual(clean.step, 1);
  assert.strictEqual(clean.scroll, 0);
  assert.deepStrictEqual(clean.marks, { '1': 'A' });
  assert.deepStrictEqual(clean.key, { '1': 'B', '2': 'C' });

  assert.strictEqual(TPStore.sanitizeOmr({ count: 9999 }).count, 500);
  assert.strictEqual(TPStore.sanitizeOmr({ count: '50' }).count, 50);
  assert.strictEqual(TPStore.sanitizeOmr(null).count, 50);
  const arr = TPStore.sanitizeOmr({ count: 5, marks: ['A', 'B'], key: 7 });
  assert.deepStrictEqual(arr.marks, {});
  assert.deepStrictEqual(arr.key, {});
});

test('OMR scoring ignores invalid data and counts correctly', function () {
  const r = TPStore.omrScore({
    count: 4,
    step: 4,
    marks: { '1': 'A', '2': 'B', '3': 'C', '4': 'H', '99': 'A' },
    key: { '1': 'A', '2': 'D', '4': 'A', '5': 'A' }
  });
  assert.strictEqual(r.c, 4);
  assert.strictEqual(r.cor, 1);
  assert.strictEqual(r.wr, 2);
  assert.strictEqual(r.att, 3);
  assert.strictEqual(r.blank, 1);
  assert.strictEqual(Math.round(r.acc * 10) / 10, 33.3);
  assert.strictEqual(r.rows[0].cls, 'ok');
  assert.strictEqual(r.rows[1].cls, 'no');
  assert.strictEqual(r.rows[2].cls, 'no');
  assert.strictEqual(r.rows[3].cls, 'bl');
});

test('page items validation drops bad shapes and keeps valid ones', function () {
  const items = TPStore.sanitizeItems([
    { t: 's', p: [1, 2, 3, 4], c: '#f5f5f7', w: 4, a: 1 },
    { t: 's', p: [1, 2, 3], c: '#f5f5f7', w: 4, a: 1 },
    { t: 's', p: [1, 2, NaN, 4], c: '#f5f5f7', w: 4, a: 1 },
    { t: 's', p: [1, 2], c: 'red', w: 4, a: 1 },
    { t: 's', p: [1, 2], c: '#f5f5f7', w: 999, a: 1 },
    { t: 'x', s: '<img src=x onerror=alert(1)>', x: 10.5, y: 20.5, c: '#ffd60a' },
    { t: 'x', s: '', x: 1, y: 2, c: '#ffd60a' },
    { t: 'x', s: 'ok', x: Infinity, y: 2, c: '#ffd60a' },
    { t: 'z', p: [1, 2] },
    null,
    'bad'
  ]);
  assert.strictEqual(items.length, 2);
  assert.strictEqual(items[0].t, 's');
  assert.deepStrictEqual(items[0].p, [1, 2, 3, 4]);
  assert.strictEqual(items[1].t, 'x');
  assert.strictEqual(items[1].s, '<img src=x onerror=alert(1)>');
  assert.deepStrictEqual(TPStore.sanitizeItems({ t: 's' }), []);
  assert.deepStrictEqual(TPStore.sanitizeItems('bad'), []);
});

test('settings, view and dock validation use safe fallbacks', function () {
  const s = TPStore.sanitizeSettings({
    pen: { c: '#123456', w: 999, a: 5 },
    mark: { c: 'bad', w: 'x', a: -1 },
    erase: { w: 7, mode: 'lasso', sens: 99, scribble: true }
  });
  assert.strictEqual(s.pen.c, '#123456');
  assert.strictEqual(s.pen.w, 24);
  assert.strictEqual(s.pen.a, 1);
  assert.strictEqual(s.mark.c, '#ffd60a');
  assert.strictEqual(s.mark.w, 16);
  assert.strictEqual(s.mark.a, 0.05);
  assert.strictEqual(s.erase.mode, 'lasso');
  assert.strictEqual(s.erase.sens, 4);
  assert.strictEqual(s.erase.scribble, true);

  const v = TPStore.sanitizeView({ x: 10, y: 'bad', z: 99, lock: 'yes' });
  assert.deepStrictEqual(v, { x: 10, y: 0, z: 6, lock: false });
  assert.strictEqual(TPStore.sanitizeDock({ x: '1', y: 2 }), null);
  assert.deepStrictEqual(TPStore.sanitizeDock({ x: 5, y: 6 }), { x: 5, y: 6 });
  assert.strictEqual(TPStore.sanitizeDock(null), null);
});

test('AI send button state follows text, busy flag and API key', function () {
  assert.deepStrictEqual(TPStore.aiSendState({ text: 'hi', busy: false, hasKey: false }), { disabled: true, reason: 'key' });
  assert.deepStrictEqual(TPStore.aiSendState({ text: 'hi', busy: false, hasKey: true }), { disabled: false, reason: '' });
  assert.deepStrictEqual(TPStore.aiSendState({ text: '   ', busy: false, hasKey: true }), { disabled: true, reason: 'empty' });
  assert.deepStrictEqual(TPStore.aiSendState({ text: 'hi', busy: true, hasKey: true }), { disabled: true, reason: 'busy' });
  assert.deepStrictEqual(TPStore.aiSendState({ text: '', busy: true, hasKey: false }), { disabled: true, reason: 'key' });
  assert.deepStrictEqual(TPStore.aiSendState({ text: 'hi', busy: false, hasKey: true }).disabled, false);
});

test('drawing undo and redo history works with a 10 step limit', function () {
  const hist = [];
  const fut = [];
  let items = [];
  const a = [{ t: 'x', s: 'a', x: 1, y: 1, c: '#f5f5f7' }];
  const b = [{ t: 'x', s: 'b', x: 2, y: 2, c: '#f5f5f7' }];
  items = TPStore.history.push(hist, fut, items, a);
  items = TPStore.history.push(hist, fut, items, b);
  assert.deepStrictEqual(items, b);
  items = TPStore.history.undo(hist, fut, items);
  assert.deepStrictEqual(items, a);
  items = TPStore.history.undo(hist, fut, items);
  assert.deepStrictEqual(items, []);
  assert.strictEqual(TPStore.history.undo(hist, fut, items), null);
  items = TPStore.history.redo(hist, fut, items);
  assert.deepStrictEqual(items, a);
  items = TPStore.history.redo(hist, fut, items);
  assert.deepStrictEqual(items, b);
  assert.strictEqual(TPStore.history.redo(hist, fut, items), null);

  for (let i = 0; i < 15; i++) items = TPStore.history.push(hist, fut, items, [i]);
  assert.strictEqual(hist.length, 10);
  const next = [{ t: 'x', s: 'new', x: 0, y: 0, c: '#f5f5f7' }];
  items = TPStore.history.push(hist, fut, items, next);
  assert.strictEqual(fut.length, 0);
});

test('chunked document storage saves only changed chunks and reloads', function () {
  resetStorage();
  const stroke = n => ({ t: 's', p: [n, n, n + 1, n + 1], c: '#f5f5f7', w: 4, a: 1 });
  const initial = [];
  for (let i = 0; i < 85; i++) initial.push(stroke(i));
  data.deskv1 = JSON.stringify(initial);
  let loaded = TPStore.loadItems();
  assert.strictEqual(loaded.length, 85);

  const origSet = global.localStorage.setItem;
  const writes = [];
  global.localStorage.setItem = function (k, v) { writes.push(k); origSet.call(this, k, v); };
  try {
    assert.strictEqual(TPStore.saveItems(loaded), true);
    assert.strictEqual(data.deskv1, undefined, 'legacy snapshot should be removed after migration');
    const chunkKeys = () => Object.keys(data).filter(k => k.indexOf('deskv1.c.') === 0);
    assert.strictEqual(chunkKeys().length, 2);

    writes.length = 0;
    const appended = loaded.concat([stroke(999)]);
    assert.strictEqual(TPStore.saveItems(appended), true);
    assert.strictEqual(writes.filter(k => k.indexOf('deskv1.c.') === 0).length, 1, 'append should write one chunk');
    assert.ok(!writes.includes('deskv1.m'), 'manifest should stay unchanged on append');

    loaded = TPStore.loadItems();
    assert.strictEqual(loaded.length, 86);

    writes.length = 0;
    const edited = loaded.slice();
    edited[3] = Object.assign({}, loaded[3]);
    assert.strictEqual(TPStore.saveItems(edited), true);
    assert.strictEqual(writes.filter(k => k.indexOf('deskv1.c.') === 0).length, 1, 'one edited item should write one chunk');

    assert.strictEqual(TPStore.saveItems(loaded.slice(80)), true);
    assert.strictEqual(TPStore.loadItems().length, 6);
    assert.strictEqual(TPStore.saveItems(loaded), true, 'restoring items from a removed chunk should work');
    assert.strictEqual(TPStore.loadItems().length, 86);
  } finally {
    global.localStorage.setItem = origSet;
  }
});

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log('PASS ' + t.name);
  } catch (e) {
    failed++;
    console.error('FAIL ' + t.name);
    console.error(e && e.stack ? e.stack : e);
  }
}
console.log(tests.length - failed + '/' + tests.length + ' tests passed');
process.exit(failed ? 1 : 0);
