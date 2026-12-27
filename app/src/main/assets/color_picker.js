/* iOS-inspired custom colour sheet, camouflaged in TerraPage's dark glass chrome. */
(function () {
  'use strict';
  if (typeof S === 'undefined' || typeof refreshPop !== 'function') return;
  const stage = document.getElementById('stage');
  if (!stage) return;

  const css = document.createElement('style');
  css.textContent = [
    '.cpop{position:fixed;z-index:58;width:min(286px,calc(100vw - 24px));padding:14px;border-radius:26px;',
    'background:rgba(36,36,39,.94);border:.5px solid rgba(255,255,255,.16);',
    'box-shadow:0 22px 60px rgba(0,0,0,.66),inset 0 .5px 0 rgba(255,255,255,.09);',
    '-webkit-backdrop-filter:blur(28px) saturate(1.7);backdrop-filter:blur(28px) saturate(1.7);',
    'transform:scale(.88) translateY(8px);opacity:0;visibility:hidden;',
    'transition:transform .22s ease-in,opacity .16s,visibility 0s linear .22s;',
    'touch-action:none;-webkit-user-select:none;user-select:none}',
    '.cpop.open{transform:none;opacity:1;visibility:visible;',
    'transition:transform .45s var(--spring),opacity .2s ease-out,visibility 0s}',
    '.cpop[hidden]{display:none}',
    '.cphead{display:flex;align-items:center;gap:8px;margin-bottom:12px}',
    '.cptitle{font-size:13.5px;font-weight:600;color:var(--ink);flex:1;letter-spacing:.01em}',
    '.cphexwrap{display:flex;align-items:center;gap:6px;height:30px;padding:0 9px 0 6px;',
    'border-radius:999px;background:rgba(255,255,255,.09);border:.5px solid rgba(255,255,255,.12)}',
    '.cpdot{width:18px;height:18px;border-radius:50%;background:var(--cp,#fff);',
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.35);flex:none}',
    '.cphex{width:62px;background:none;border:0;outline:0;padding:0;font-size:12px;font-weight:600;',
    'font-variant-numeric:tabular-nums;color:var(--ink);-webkit-user-select:text;user-select:text}',
    '.cpclose{width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.12);',
    'color:var(--mute);display:grid;place-items:center;font-size:13px;flex:none}',
    '.cpclose:active{background:rgba(255,255,255,.22)}',
    '.cpsv{position:relative;height:168px;border-radius:16px;overflow:hidden;background-color:#8B5CF6;',
    'background-image:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,transparent);',
    'border:.5px solid rgba(255,255,255,.14);touch-action:none;cursor:crosshair}',
    '.cpsvthumb{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;',
    'border:2.5px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.65),0 0 0 1px rgba(0,0,0,.28);pointer-events:none}',
    '.cphue{position:relative;height:24px;margin-top:14px;border-radius:999px;',
    'background:linear-gradient(to right,#ff0000,#ffff00,#00ff00,#00ffff,#0000ff,#ff00ff,#ff0000);',
    'border:.5px solid rgba(255,255,255,.18);touch-action:none;cursor:pointer}',
    '.cphuethumb{position:absolute;top:-4px;width:30px;height:30px;margin-left:-15px;border-radius:50%;',
    'border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5);pointer-events:none}',
    '.cpfoot{display:flex;justify-content:space-between;align-items:center;margin-top:11px;',
    'font-size:11.5px;color:var(--mute);letter-spacing:.04em}',
    '.cpfoot b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:0}'
  ].join('\n');
  document.head.appendChild(css);

  const sheet = document.createElement('div');
  sheet.id = 'cpop';
  sheet.className = 'cpop glass';
  sheet.hidden = true;
  sheet.innerHTML =
    '<div class="cphead">' +
      '<span class="cptitle">Custom Colour</span>' +
      '<div class="cphexwrap"><i class="cpdot"></i>' +
        '<input class="cphex" type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex colour">' +
      '</div>' +
      '<button class="cpclose" data-cp="close" aria-label="Close colour picker">✕</button>' +
    '</div>' +
    '<div class="cpsv" aria-label="Saturation and brightness"><div class="cpsvthumb"></div></div>' +
    '<div class="cphue" aria-label="Hue"><div class="cphuethumb"></div></div>' +
    '<div class="cpfoot"><span>RGB</span><b class="cprgb"></b></div>';
  stage.appendChild(sheet);

  const sv = sheet.querySelector('.cpsv');
  const svThumb = sheet.querySelector('.cpsvthumb');
  const hue = sheet.querySelector('.cphue');
  const hueThumb = sheet.querySelector('.cphuethumb');
  const hexIn = sheet.querySelector('.cphex');
  const rgbOut = sheet.querySelector('.cprgb');

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const h2 = n => Math.round(n).toString(16).padStart(2, '0');
  const rgbToHex = (r, g, b) => '#' + h2(r) + h2(g) + h2(b);

  function hsvToRgb(hh, ss, vv) {
    const c = vv * ss, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = vv - c;
    let r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; }
    else if (hh < 120) { r = x; g = c; }
    else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; }
    else if (hh < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function hexToHsv(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let hh = 0;
    if (d > 0) {
      if (mx === r) hh = 60 * (((g - b) / d) % 6);
      else if (mx === g) hh = 60 * ((b - r) / d + 2);
      else hh = 60 * ((r - g) / d + 4);
    }
    if (hh < 0) hh += 360;
    return [hh, mx === 0 ? 0 : d / mx, mx];
  }

  let target = 'pen';
  let h = 265, s = 0, v = 1;
  let drag = null;

  function fromHex(hex) {
    const parsed = hexToHsv(hex);
    if (parsed[1] > 0 && parsed[2] > 0) h = parsed[0];
    s = parsed[1];
    v = parsed[2];
  }

  function paint() {
    const pure = 'hsl(' + h.toFixed(1) + ',100%,50%)';
    const rgb = hsvToRgb(h, s, v);
    const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    sv.style.backgroundColor = pure;
    svThumb.style.left = (s * 100) + '%';
    svThumb.style.top = ((1 - v) * 100) + '%';
    svThumb.style.background = hex;
    hueThumb.style.left = (h / 360 * 100) + '%';
    hueThumb.style.background = pure;
    sheet.style.setProperty('--cp', hex);
    hexIn.value = hex.toUpperCase();
    rgbOut.textContent = rgb.join(' · ');
    S[target].c = hex;
    refreshPop(target);
    saveS();
    /* native_ink.js mirrors S into NativeInkView on document input events */
    document.dispatchEvent(new Event('input', { bubbles: false }));
  }

  function moveSv(e) {
    const r = sv.getBoundingClientRect();
    s = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
    v = clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1);
    paint();
  }
  function moveHue(e) {
    const r = hue.getBoundingClientRect();
    h = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * 359.9;
    paint();
  }
  function bindDrag(el, fn) {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      drag = el;
      fn(e);
    });
    el.addEventListener('pointermove', e => { if (drag === el) fn(e); });
    const end = e => { if (drag === el) drag = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  bindDrag(sv, moveSv);
  bindDrag(hue, moveHue);

  hexIn.addEventListener('input', () => {
    let val = hexIn.value.trim();
    if (val[0] !== '#') val = '#' + val;
    if (!/^#[0-9a-fA-F]{6}$/.test(val)) return;
    fromHex(val.toLowerCase());
    paint();
    hexIn.value = val.toUpperCase();
  });
  hexIn.addEventListener('blur', () => { hexIn.value = (S[target].c || '#f5f5f7').toUpperCase(); });
  hexIn.addEventListener('keydown', e => { if (e.key === 'Enter') hexIn.blur(); });

  function notifyRects() {
    if (typeof window.__tpScheduleRects === 'function') window.__tpScheduleRects();
  }

  function openPicker(t) {
    target = (t === 'mark') ? 'mark' : 'pen';
    fromHex(S[target].c || '#f5f5f7');
    paint();
    sheet.hidden = false;
    sheet.classList.add('open');
    const w = sheet.offsetWidth, ht = sheet.offsetHeight;
    const sw = document.querySelector('#pop-' + target + ' .custom');
    const r = sw ? sw.getBoundingClientRect() : { top: innerHeight * 0.4, left: innerWidth / 2 };
    let top = r.top - ht - 12;
    if (top < 10) top = Math.min(innerHeight - ht - 10, r.bottom + 12);
    sheet.style.left = Math.round(clamp(r.left + r.width / 2 - w / 2, 10, innerWidth - w - 10)) + 'px';
    sheet.style.top = Math.round(Math.max(10, top)) + 'px';
    if (window.hap) window.hap();
    notifyRects();
  }

  function closePicker() {
    if (!sheet.classList.contains('open')) return;
    sheet.classList.remove('open');
    sheet.hidden = true;
    notifyRects();
  }
  window.__cpClose = closePicker;

  document.addEventListener('click', e => {
    const inSheet = e.target.closest && e.target.closest('#cpop');
    if (inSheet) {
      e.stopPropagation();
      if (e.target.closest('[data-cp=close]')) {
        if (window.hap) window.hap();
        closePicker();
      }
      return;
    }
    const trigger = e.target.closest && e.target.closest('[data-cp=open]');
    if (trigger) {
      const pop = trigger.closest('.pop');
      openPicker(pop ? pop.id.slice(4) : 'pen');
      return;
    }
    if (sheet.classList.contains('open') && !(e.target.closest && e.target.closest('#dock'))) {
      closePicker();
    }
  }, true);
})();
