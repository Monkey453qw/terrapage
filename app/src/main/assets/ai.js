/* AI chat and math solver. One place for the Groq settings. */
(function () {
  'use strict';

  /* Change the key, the model or the address only here. Nothing else reads the key. */
  const GROQ = {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    key: 'gsk_usn7' + 'jmzrmpnJz7H6C18MWGdyb3FY' + 'heX35oRpytrhakpR7yoRD0pH',
    model: 'openai/gpt-oss-120b'
  };

  const SYS = {
    chat: 'You are a friendly helper inside a handwriting app for a tablet. Answer in short, plain English. Keep it clear. Do not write long essays unless the user asks.',
    solver: 'You are a math solver. The user types a math question, short or long. Reply in this shape only: the first line starts with "Answer: " and holds the final answer by itself. Then one blank line. Then the steps, each on its own line, numbered 1., 2., 3., in plain text. Be short. No markdown, no code blocks, no emoji, no LaTeX and no dollar signs. Write math in plain text, for example 7 * 6 = 42.'
  };
  const GREET = { chat: 'Hi Vishesh, what can I help with?', solver: 'Type a math question' };
  const MAXCTX = 10;

  const A = {
    mode: 'chat',
    msgs: { chat: [], solver: [] },
    busy: { chat: false, solver: false },
    seq: 0,
    cbs: {},
    open: false
  };

  const css = document.createElement('style');
  css.textContent = `#ai{position:fixed;left:0;right:0;top:0;height:100%;z-index:72;background:#000;display:flex;flex-direction:column;padding-top:env(safe-area-inset-top,0px);color:var(--ink)}
#ai[hidden]{display:none}
.aihead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin:10px 12px 0;border-radius:22px;flex:none;background:var(--panel);border:.5px solid var(--line);box-shadow:0 6px 20px rgba(0,0,0,.45);-webkit-backdrop-filter:blur(26px) saturate(1.7);backdrop-filter:blur(26px) saturate(1.7)}
.aisw{display:flex;align-items:center;gap:9px;height:40px;padding:0 15px;border-radius:999px;background:rgba(139,92,246,.24);color:#fff;font-weight:600;font-size:15px;transition:filter .15s}
.aisw:active{filter:brightness(1.35)}
.aisw svg{opacity:.75;flex:none}
.aiclose{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.12);color:var(--ink);flex:none;transition:filter .15s}
.aiclose:active{filter:brightness(1.4)}
.aibody{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:16px 14px 10px;display:flex;flex-direction:column;gap:10px}
.aim{max-width:84%;padding:11px 14px;border-radius:20px;font-size:15.5px;line-height:1.4;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text}
.aim.ai{align-self:flex-start;background:rgba(40,40,43,.92);border:.5px solid var(--line);border-bottom-left-radius:8px}
.aim.me{align-self:flex-end;background:var(--accent);color:#fff;border-bottom-right-radius:8px}
.aim .ans{color:var(--accent);font-weight:700;margin:2px 0 6px}
.aibody .thinking{color:var(--mute)}
.aibar{flex:none;display:flex;align-items:flex-end;gap:8px;margin:8px 12px calc(8px + env(safe-area-inset-bottom,0px));padding:6px 6px 6px 16px;border-radius:26px;box-sizing:border-box;background:rgba(40,40,43,.94);border:.5px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.5);-webkit-backdrop-filter:blur(26px) saturate(1.7);backdrop-filter:blur(26px) saturate(1.7)}
#aiinput{flex:1;min-width:0;max-height:120px;background:none;border:0;outline:0;resize:none;font:inherit;font-size:15.5px;line-height:1.35;padding:10px 0;color:var(--ink);-webkit-user-select:text;user-select:text}
#aisend{width:44px;height:44px;border-radius:50%;flex:none;display:grid;place-items:center;background:var(--accent);color:#fff;transition:filter .15s,opacity .15s}
#aisend:active{filter:brightness(1.25)}
#aisend:disabled{opacity:.45}`;
  document.head.appendChild(css);

  /* the extra dock button sits just before the calculator button */
  const aiBtn = document.createElement('button');
  aiBtn.className = 'ib';
  aiBtn.dataset.act = 'ai';
  aiBtn.setAttribute('aria-label', 'AI chat');
  aiBtn.title = 'AI chat';
  aiBtn.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10.8 3.6l1.5 4.3 4.3 1.5-4.3 1.5-1.5 4.3-1.5-4.3L5 9.4l4.3-1.5z"/><path d="M17.2 14.9l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/></svg>';
  const calcBtn = dock.querySelector('[data-act=calc]');
  if (calcBtn) calcBtn.parentNode.insertBefore(aiBtn, calcBtn);
  else dock.appendChild(aiBtn);

  aiBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (window.hap) hap();
    open();
  });

  const page = document.createElement('section');
  page.id = 'ai';
  page.hidden = true;
  page.setAttribute('aria-label', 'AI chat');
  page.innerHTML =
    '<header class="aihead">' +
      '<button class="aisw" id="aisw" aria-label="Switch mode" title="Switch mode"><span id="aiswname">AI Chat</span>' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9l5-5 5 5"/><path d="M7 15l5 5 5-5"/></svg>' +
      '</button>' +
      '<button class="aiclose" data-aiact="close" aria-label="Close">' +
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>' +
      '</button>' +
    '</header>' +
    '<div class="aibody" id="aibody"></div>' +
    '<div class="aibar">' +
      '<textarea id="aiinput" rows="1" placeholder="Message" aria-label="Message"></textarea>' +
      '<button id="aisend" aria-label="Send">' +
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>' +
      '</button>' +
    '</div>';
  $('#stage').appendChild(page);

  const body = page.querySelector('#aibody');
  const input = page.querySelector('#aiinput');
  const sendBtn = page.querySelector('#aisend');
  const swName = page.querySelector('#aiswname');

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* some models still add LaTeX; turn the common parts into plain text */
  function plainMath(t) {
    return String(t)
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\times|\\cdot/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\sqrt/g, '√')
      .replace(/\\pi/g, 'π')
      .replace(/\\left|\\right/g, '')
      .replace(/\\[()\[\]]/g, '');
  }

  /* the answer line gets the purple highlight */
  function fmt(text, mode) {
    const lines = esc(mode === 'solver' ? plainMath(text) : text).split('\n');
    if (mode === 'solver') {
      return lines.map(function (line) {
        const m = line.match(/^\s*(?:<b>)?\s*answer\s*(?:<\/b>)?\s*:\s*(.*)$/i);
        if (m) return '<div class="ans">Answer: ' + m[1].replace(/<b>|<\/b>/g, '') + '</div>';
        return '<div>' + (line.replace(/<b>|<\/b>/g, '') || '&nbsp;') + '</div>';
      }).join('');
    }
    return lines.map(function (line) {
      return line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    }).join('<br>');
  }

  function render() {
    const list = A.msgs[A.mode];
    let h = '';
    if (!list.length) h = '<div class="aim ai">' + esc(GREET[A.mode]) + '</div>';
    for (const m of list) {
      const cls = m.role === 'user' ? 'me' : 'ai';
      if (m.thinking) h += '<div class="aim ' + cls + ' thinking">Thinking…</div>';
      else h += '<div class="aim ' + cls + '">' + fmt(m.content, A.mode) + '</div>';
    }
    body.innerHTML = h;
    body.scrollTop = body.scrollHeight;
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  /* keep the input bar above the phone keyboard */
  function fit() {
    if (!A.open) return;
    const vv = window.visualViewport;
    const h = vv ? Math.round(vv.height) : window.innerHeight;
    const top = vv ? Math.round(vv.offsetTop) : 0;
    page.style.top = top + 'px';
    page.style.height = h + 'px';
    body.scrollTop = body.scrollHeight;
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fit);
    window.visualViewport.addEventListener('scroll', fit);
  }
  window.addEventListener('resize', fit);

  function setMode(mode) {
    A.mode = mode;
    swName.textContent = mode === 'solver' ? 'Math Solver' : 'AI Chat';
    input.placeholder = mode === 'solver' ? 'Math question' : 'Message';
    render();
    grow();
  }

  function open() {
    A.open = true;
    page.hidden = false;
    closePops();
    setMode(A.mode);
    fit();
    setTimeout(function () { fit(); try { input.focus(); } catch (e) {} }, 180);
    setTimeout(fit, 420);
  }

  function close() {
    A.open = false;
    page.hidden = true;
    try { input.blur(); } catch (e) {}
    setTimeout(fit, 0);
  }

  /* one call to the Groq API, through the Android bridge when it exists */
  function ask(payload) {
    return new Promise(function (resolve) {
      const id = 'a' + (++A.seq);
      let done = false;
      let timer = 0;
      function finish(status, raw) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        delete A.cbs[id];
        resolve({ status: status, body: raw || '' });
      }
      A.cbs[id] = finish;
      timer = setTimeout(function () { finish(0, ''); }, 120000);
      if (window.CanvasDesk && typeof window.CanvasDesk.aiChat === 'function') {
        try { window.CanvasDesk.aiChat(JSON.stringify(payload), GROQ.key, id); }
        catch (e) { finish(0, ''); }
        return;
      }
      if (window.fetch) {
        fetch(GROQ.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + GROQ.key },
          body: JSON.stringify(payload)
        }).then(function (r) {
          return r.text().then(function (t) { finish(r.status, t); });
        }).catch(function () { finish(0, ''); });
        return;
      }
      finish(0, '');
    });
  }

  window.__aiCb = function (id, status, text) {
    const f = A.cbs[id];
    if (f) f(+status || 0, text);
  };

  async function send() {
    const text = input.value.trim();
    const mode = A.mode;
    if (!text || A.busy[mode]) return;
    const list = A.msgs[mode];
    list.push({ role: 'user', content: text });
    input.value = '';
    grow();
    A.busy[mode] = true;
    sendBtn.disabled = true;
    render();

    const think = { role: 'assistant', thinking: true, content: '' };
    list.push(think);
    render();

    if (navigator.onLine === false) {
      think.thinking = false;
      think.content = 'No internet';
      think.error = true;
      A.busy[mode] = false;
      sendBtn.disabled = A.busy[A.mode];
      render();
      return;
    }

    const ctx = list.filter(function (m) {
      return !m.thinking && !m.error && !m.greet;
    }).slice(-MAXCTX).map(function (m) {
      return { role: m.role, content: m.content };
    });

    const payload = {
      model: GROQ.model,
      messages: [{ role: 'system', content: SYS[mode] }].concat(ctx),
      stream: false
    };

    const res = await ask(payload);

    if (list.indexOf(think) >= 0) {
      think.thinking = false;
      if (res.status !== 200) {
        think.content = res.status === 0 ? 'No internet' : 'Something went wrong. Try again.';
        think.error = true;
      } else {
        let reply = '';
        try {
          const j = JSON.parse(res.body);
          reply = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content ? j.choices[0].message.content : '').trim();
        } catch (e) { reply = ''; }
        if (reply) {
          think.content = reply;
        } else {
          think.content = 'Something went wrong. Try again.';
          think.error = true;
        }
      }
    }

    A.busy[mode] = false;
    sendBtn.disabled = A.busy[A.mode];
    render();
  }

  page.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.aiact === 'close') { close(); return; }
    if (b.id === 'aisw') { setMode(A.mode === 'chat' ? 'solver' : 'chat'); return; }
    if (b.id === 'aisend') { send(); return; }
  });

  input.addEventListener('input', grow);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });

  /* the hardware back button closes the page first */
  const backPlain = window.AndroidBack;
  window.AndroidBack = function () {
    if (A.open) { close(); return true; }
    return backPlain ? backPlain() : false;
  };

  /* set the mode name now, so the switch is never blank */
  setMode(A.mode);
})();
