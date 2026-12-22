/* AI chat and math solver card. One place for the Groq settings. */
(function () {
  'use strict';

  /* Only the address and the model live here. The user enters their own
     Groq API key in the card. It is stored on the device through the native
     bridge and never kept in this page, the repo or logs. */
  const GROQ = {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b'
  };

  const SYS = {
    chat: 'You are a friendly helper inside a handwriting app for a tablet. Answer in short, plain English. Keep it clear. Do not write long essays unless the user asks.',
    solver: 'You are a math solver. The user types a math question, short or long. Reply in this shape only: the first line starts with "Answer: " and holds the final answer by itself. Then one blank line. Then the steps, each on its own line, numbered 1., 2., 3. Be short. Use LaTeX for math when it helps, with fractions, roots, exponents, subscripts, Greek letters, vectors, matrices and aligned equations. No markdown headings, no code blocks and no emoji.'
  };
  const GREET = { chat: 'Hi Vishesh, how can I help?', solver: 'Type a math problem, or paste one.' };
  const PLACE = { chat: 'Ask anything…', solver: 'Ask a math problem…' };
  const MAXCTX = 10;
  const MAX_TOKENS = 4096;
  const MAX_TOKENS_RETRY = 8192;

  const A = {
    mode: 'chat',
    msgs: { chat: [], solver: [] },
    busy: { chat: false, solver: false },
    seq: 0,
    cbs: {},
    open: false,
    justClosed: 0,
    hasKey: false,
    keyEditing: false,
    keyError: ''
  };

  const css = document.createElement('style');
  css.textContent = `#aichat{position:fixed;left:12px;width:min(340px,calc(100% - 24px));z-index:47;display:flex;flex-direction:column;overflow:hidden;border-radius:26px;background:rgba(30,30,33,.93);border:.5px solid var(--line);box-shadow:0 18px 50px rgba(0,0,0,.6);-webkit-backdrop-filter:blur(26px) saturate(1.6);backdrop-filter:blur(26px) saturate(1.6);color:var(--ink)}
#aichat[hidden]{display:none}
.aihead{display:flex;align-items:center;gap:9px;padding:14px 12px 10px 16px;flex:none}
.aihead .aiico{display:grid;place-items:center;width:22px;height:22px;color:#dfe3ea;font-size:0}
.aititle{font-size:15px;font-weight:400;color:#f2f3f6;flex:1;letter-spacing:.01em}
.aix{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#cfd3da;background:none}
.aix:active{background:rgba(255,255,255,.08)}
.aidiv{height:.5px;background:rgba(255,255,255,.11);flex:none}
.aitabs{display:flex;justify-content:center;gap:9px;padding:10px 12px;flex:none}
.aitab{flex:none;padding:8px 18px;border-radius:999px;font-size:13px;font-weight:600;color:#a9aeb8;background:none;border:.5px solid transparent}
.aitab[aria-pressed=true]{background:#eceef2;border-color:rgba(255,255,255,.55);color:#16181c}
.aibody{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:4px 12px 10px;display:flex;flex-direction:column;gap:8px}
.aimsg{max-width:86%;padding:10px 12px;border-radius:16px;font-size:14.5px;line-height:1.4;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text}
.aimsg.assistant{align-self:flex-start;background:rgba(255,255,255,.09);color:#e9eaee;border-bottom-left-radius:6px}
.aimsg.user{align-self:flex-end;background:rgba(255,255,255,.15);color:#f7f8fa;border:.5px solid rgba(255,255,255,.13);border-bottom-right-radius:6px}
.aimsg .ans{display:block;margin:1px 0 7px;padding:7px 9px;border-radius:10px;background:rgba(255,255,255,.13);font-weight:700;color:#fff}
.aimsg .thinking{opacity:.72}
.airetry{display:block;margin-top:7px;padding:0;color:#c9cfda;font-weight:600;font-size:13px}
.airetry:active{opacity:.7}
.aifoot{flex:none;border-top:.5px solid rgba(255,255,255,.11);padding:10px 12px 14px}
.aibar{display:flex;align-items:center;gap:8px}
.aireset{width:32px;height:32px;border-radius:50%;flex:none;display:grid;place-items:center;color:#c3c8d1;background:none}
.aireset:active{background:rgba(255,255,255,.08)}
#aiinput{flex:1;min-width:0;height:40px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(140,146,158,.42);padding:0 14px;font:inherit;font-size:14.5px;color:#f2f3f6;outline:0;transition:border-color .35s ease,box-shadow .35s ease;-webkit-user-select:text;user-select:text}
#aiinput::placeholder{color:#8f949e}
#aichat.ai-key-on #aiinput{animation:aiKeyFade 2.8s ease-in-out infinite}
@keyframes aiKeyFade{0%,100%{border-color:rgba(86,220,140,.38);box-shadow:0 0 0 1px rgba(86,220,140,.06),0 0 8px rgba(86,220,140,.08)}50%{border-color:rgba(104,235,156,.78);box-shadow:0 0 0 1px rgba(104,235,156,.14),0 0 13px rgba(104,235,156,.18)}}
#aisend{width:44px;height:44px;border-radius:50%;flex:none;display:grid;place-items:center;background:#c6cfdc;color:#15171b;margin-bottom:8px;box-shadow:0 6px 16px rgba(0,0,0,.45);transition:filter .15s,opacity .15s}
#aisend:active{filter:brightness(1.12)}
#aisend:disabled{opacity:.45}
.aikeys{display:flex;gap:5px;margin:8px 0 2px}
.aikey{flex:1;height:30px;border-radius:9px;background:rgba(255,255,255,.06);border:.5px solid rgba(255,255,255,.09);color:#d6dae1;font-size:14px;font-weight:500}
.aikey:active{background:rgba(255,255,255,.14)}
.aikeys[hidden]{display:none}
.aimsg .katex{font-size:1.07em}
.aimsg .katex-display{display:block;overflow-x:auto;overflow-y:hidden;margin:.45em 0;padding:1px 0;-webkit-overflow-scrolling:touch}
.aimsg .ans .katex{font-size:1em}
.aimsg .ans{overflow-x:auto;-webkit-overflow-scrolling:touch}
.aimsg .aicode{margin:.4em 0;padding:8px 9px;border-radius:9px;background:rgba(0,0,0,.32);overflow-x:auto;white-space:pre;-webkit-overflow-scrolling:touch}
.aimsg .aicode code{font:12.5px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre}
.aimsg .aiic{padding:1px 4px;border-radius:5px;background:rgba(0,0,0,.32);font:12.5px/1.3 ui-monospace,Menlo,Consolas,monospace}
.aikeysetup{flex:none;margin:0 12px 8px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.06);border:.5px solid rgba(255,255,255,.1)}
.aikeysetup[hidden],.aikeysetup [hidden]{display:none}
.aikeyhead{font-size:13px;font-weight:600;color:#f2f3f6}
.aikeyhint{font-size:12px;line-height:1.35;color:#b6bcc7;margin-top:3px}
.aikeyrow{display:flex;align-items:center;gap:6px;margin-top:8px}
.aikeyrow input{flex:1;min-width:0;height:36px;border-radius:10px;background:rgba(0,0,0,.35);border:.5px solid rgba(255,255,255,.14);padding:0 10px;font:inherit;font-size:13.5px;color:#f2f3f6;outline:0;-webkit-user-select:text;user-select:text}
.aikeybtn{flex:none;height:36px;padding:0 12px;border-radius:10px;background:#eceef2;color:#16181c;font-size:13px;font-weight:600}
.aikeybtn.ghost{background:rgba(255,255,255,.12);color:#e6e9ee}
.aikeyerr{font-size:12px;color:#ff8f86;margin-top:6px}
.aimsg.ainokey{background:rgba(139,92,246,.16);border:.5px solid rgba(139,92,246,.4);color:#e7e3ff}
`;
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

  const card = document.createElement('section');
  card.id = 'aichat';
  card.hidden = true;
  card.setAttribute('aria-label', 'AI');
  card.innerHTML =
    '<div class="aihead">' +
      '<span class="aiico"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.8 3.6l1.5 4.3 4.3 1.5-4.3 1.5-1.5 4.3-1.5-4.3L5 9.4l4.3-1.5z"/><path d="M17.2 14.9l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/></svg></span>' +
      '<span class="aititle">AI</span>' +
      '<button class="aix" data-aiact="close" aria-label="Close">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>' +
      '</button>' +
    '</div>' +
    '<div class="aidiv"></div>' +
    '<div class="aitabs">' +
      '<button class="aitab" data-mode="chat" aria-pressed="true">Chat</button>' +
      '<button class="aitab" data-mode="solver" aria-pressed="false">Math Solver</button>' +
    '</div>' +
    '<div class="aikeysetup" id="aikeysetup">' +
      '<div id="aikeyempty">' +
        '<div class="aikeyhead" id="aikeyhead">Groq API key</div>' +
        '<div class="aikeyhint" id="aikeyhint">To use AI Chat and Math Solver, add your own Groq API key. It is saved only on this device.</div>' +
        '<div class="aikeyrow">' +
          '<input id="aikeyinput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your Groq API key" aria-label="Groq API key">' +
          '<button class="aikeybtn" id="aikeysave" type="button">Save</button>' +
        '</div>' +
      '</div>' +
      '<div id="aikeyset" hidden>' +
        '<div class="aikeyrow" style="margin-top:8px">' +
          '<button class="aikeybtn ghost" id="aikeyclear" type="button">Clear key</button>' +
        '</div>' +
      '</div>' +
      '<div class="aikeyerr" id="aikeyerr" hidden></div>' +
    '</div>' +
    '<div class="aibody" id="aibody"></div>' +
    '<div class="aifoot">' +
      '<div class="aibar">' +
        '<button class="aireset" aria-label="Clear conversation">' +
          '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4"/><path d="M4.2 4.6v4.2h4.2"/></svg>' +
        '</button>' +
        '<input id="aiinput" type="text" inputmode="text" enterkeyhint="send" placeholder="Ask anything…" aria-label="Message">' +
        '<button id="aisend" aria-label="Send">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 3.5L10.5 13.5"/><path d="M20.5 3.5l-6.4 17-3.6-7-7-3.6z"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="aikeys" id="aikeys" hidden>' +
        '<button class="aikey" data-k="+">+</button>' +
        '<button class="aikey" data-k="−">−</button>' +
        '<button class="aikey" data-k="×">×</button>' +
        '<button class="aikey" data-k="÷">÷</button>' +
        '<button class="aikey" data-k="=">=</button>' +
        '<button class="aikey" data-k="^">^</button>' +
        '<button class="aikey" data-k="√">√</button>' +
        '<button class="aikey" data-k="π">π</button>' +
      '</div>' +
    '</div>';
  $('#stage').appendChild(card);

  const body = card.querySelector('#aibody');
  const input = card.querySelector('#aiinput');
  const sendBtn = card.querySelector('#aisend');
  const keysRow = card.querySelector('#aikeys');
  const tabs = card.querySelectorAll('.aitab');
  const keySetup = card.querySelector('#aikeysetup');
  const keyInput = card.querySelector('#aikeyinput');
  const keyEmpty = card.querySelector('#aikeyempty');
  const keySet = card.querySelector('#aikeyset');
  const keyHead = card.querySelector('#aikeyhead');
  const keyHint = card.querySelector('#aikeyhint');
  const keyErr = card.querySelector('#aikeyerr');

  function showKeyError(msg) {
    A.keyError = msg || '';
    keyErr.textContent = A.keyError;
    keyErr.hidden = !A.keyError;
  }

  function bridgeHasKey() {
    try {
      if (window.CanvasDesk && typeof window.CanvasDesk.hasApiKey === 'function') {
        return !!window.CanvasDesk.hasApiKey();
      }
    } catch (e) { /* No bridge yet. */ }
    return false;
  }

  function refreshKeyState() {
    A.hasKey = bridgeHasKey();
    updateKeyUI();
    updateSend();
    return A.hasKey;
  }

  function updateKeyUI() {
    const editing = !A.hasKey || A.keyEditing;
    keySetup.hidden = !editing;
    keyEmpty.hidden = false;
    keySet.hidden = !(A.hasKey && A.keyEditing);
    card.classList.toggle('ai-key-on', A.hasKey);
    keyHead.textContent = A.hasKey ? 'Change Groq API key' : 'Groq API key';
    keyHint.textContent = A.hasKey
      ? 'Enter a new Groq API key. It is saved only on this device.'
      : 'To use AI Chat and Math Solver, add your own Groq API key. It is saved only on this device.';
    keyInput.placeholder = A.hasKey ? 'Paste a new Groq API key' : 'Paste your Groq API key';
    keyErr.hidden = !A.keyError;
    keyErr.textContent = A.keyError || '';
  }

  function updateSend() {
    if (typeof TPStore === 'undefined') return;
    const state = TPStore.aiSendState({ text: input.value, busy: A.busy[A.mode], hasKey: A.hasKey });
    sendBtn.disabled = state.disabled;
    const label = state.reason === 'key' ? 'Add your Groq API key first'
      : state.reason === 'busy' ? 'Waiting for the answer'
      : state.reason === 'empty' ? 'Type a message first'
      : 'Send';
    sendBtn.title = label;
    sendBtn.setAttribute('aria-label', label);
  }

  function saveKey() {
    const val = keyInput.value.trim();
    showKeyError('');
    if (!val) { showKeyError('Enter your Groq API key.'); return; }
    let ok = false;
    try {
      if (window.CanvasDesk && typeof window.CanvasDesk.saveApiKey === 'function') {
        ok = !!window.CanvasDesk.saveApiKey(val);
      }
    } catch (e) { ok = false; }
    if (!ok) { showKeyError('Could not save the key. Try again.'); return; }
    keyInput.value = '';
    A.keyEditing = false;
    refreshKeyState();
    render();
  }

  function clearKey() {
    showKeyError('');
    try {
      if (window.CanvasDesk && typeof window.CanvasDesk.clearApiKey === 'function') {
        window.CanvasDesk.clearApiKey();
      }
    } catch (e) { /* Key state refreshes below. */ }
    A.keyEditing = false;
    keyInput.value = '';
    refreshKeyState();
    render();
  }

  function startKeyChange() {
    showKeyError('');
    A.keyEditing = true;
    keyInput.value = '';
    updateKeyUI();
    try { keyInput.focus(); } catch (e) {}
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* Render LaTeX with the bundled KaTeX files. No network is needed. */
  const MATH_MARK = /[\uE000\uE001]/g;
  function katexHtml(tex, display) {
    if (!window.katex || typeof window.katex.renderToString !== 'function') return null;
    try {
      return window.katex.renderToString(tex, {
        displayMode: !!display,
        throwOnError: false,
        strict: 'ignore',
        trust: false
      });
    } catch (e) {
      return null;
    }
  }

  /* Pull code and math out of the raw text. Each part becomes a placeholder
     token, so all other text is escaped and can never inject HTML. */
  function tokenize(raw, add) {
    const s = String(raw == null ? '' : raw).replace(MATH_MARK, '');
    /* code first, so math inside code stays code */
    let out = '', i = 0;
    while (i < s.length) {
      if (s.slice(i, i + 3) === '```') {
        let start = i + 3, lang = '';
        const nl = s.indexOf('\n', start);
        if (nl !== -1 && nl - start <= 24 && !/`/.test(s.slice(start, nl))) {
          lang = s.slice(start, nl).trim();
          start = nl + 1;
        }
        const close = s.indexOf('```', start);
        if (close !== -1) {
          let body = s.slice(start, close);
          if (body.slice(-1) === '\n') body = body.slice(0, -1);
          out += add('<pre class="aicode"><code' + (lang ? ' class="lang-' + esc(lang) + '"' : '') + '>' + esc(body) + '</code></pre>');
          i = close + 3;
          continue;
        }
      }
      if (s[i] === '`') {
        const close = s.indexOf('`', i + 1);
        if (close !== -1 && s.slice(i + 1, close).indexOf('\n') === -1) {
          out += add('<code class="aiic">' + esc(s.slice(i + 1, close)) + '</code>');
          i = close + 1;
          continue;
        }
      }
      out += s[i++];
    }
    /* math: $$...$$, \[...\], \(...\), $...$, and bare environments */
    const t = out;
    out = ''; i = 0;
    while (i < t.length) {
      const c = t[i], n = t[i + 1];
      if (c === '\\') {
        if (n === '(' || n === '[') {
          const close = n === '(' ? '\\)' : '\\]';
          const end = t.indexOf(close, i + 2);
          if (end !== -1 && end > i + 2) {
            const html = katexHtml(t.slice(i + 2, end), n === '[');
            if (html != null) { out += add(html); i = end + 2; continue; }
          }
        }
        if (t.slice(i, i + 7) === '\\begin{') {
          const m = /^\\begin\{([A-Za-z*]+)\}/.exec(t.slice(i));
          if (m) {
            const close = '\\end{' + m[1] + '}';
            const end = t.indexOf(close, i + m[0].length);
            if (end !== -1) {
              const html = katexHtml(t.slice(i, end + close.length), true);
              if (html != null) { out += add(html); i = end + close.length; continue; }
            }
          }
        }
        out += c + (n || '');
        i += n ? 2 : 1;
        continue;
      }
      if (c === '$') {
        if (n === '$') {
          const end = t.indexOf('$$', i + 2);
          if (end !== -1 && end > i + 2) {
            const html = katexHtml(t.slice(i + 2, end), true);
            if (html != null) { out += add(html); i = end + 2; continue; }
          }
          out += '$$';
          i += 2;
          continue;
        }
        if (n && !/\s/.test(n)) {
          let j = i + 1, end = -1;
          while (j < t.length) {
            const ch = t[j];
            if (ch === '\n') break;
            if (ch === '\\') { j += 2; continue; }
            if (ch === '$') {
              const after = t[j + 1];
              if (j > i + 1 && !/\s/.test(t[j - 1]) && !(after && /[0-9]/.test(after))) end = j;
              break;
            }
            j++;
          }
          if (end !== -1) {
            const html = katexHtml(t.slice(i + 1, end), false);
            if (html != null) { out += add(html); i = end + 1; continue; }
          }
        }
        out += '$';
        i++;
        continue;
      }
      out += c;
      i++;
    }
    return out;
  }

  function inlineMd(line) {
    return line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }

  /* The answer line is white and bold on a lighter line. Math still renders. */
  function fmt(text, mode) {
    const tokens = [];
    const add = html => '\uE000' + (tokens.push(html) - 1) + '\uE001';
    const put = h => h.replace(/\uE000(\d+)\uE001/g, function (m, n) { return tokens[+n] || ''; });
    const marked = tokenize(text, add);
    if (mode === 'solver') {
      return marked.split('\n').map(function (line) {
        const m = line.match(/^\s*(?:\*\*)?\s*answer\s*:?\s*(?:\*\*)?\s*:?\s*(.*)$/i);
        if (m) return '<span class="ans">Answer: ' + put(inlineMd(esc(m[1]))) + '</span>';
        return '<div>' + (put(inlineMd(esc(line))) || '&nbsp;') + '</div>';
      }).join('');
    }
    return put(inlineMd(esc(marked)).replace(/\n/g, '<br>'));
  }

  function render() {
    const list = A.msgs[A.mode];
    let h = '';
    if (!A.hasKey) h += '<div class="aimsg assistant ainokey">Add your Groq API key above to use ' + (A.mode === 'solver' ? 'Math Solver' : 'AI Chat') + '.</div>';
    if (!list.length) h += '<div class="aimsg assistant">' + esc(GREET[A.mode]) + '</div>';
    list.forEach(function (m, i) {
      const cls = m.role === 'user' ? 'user' : 'assistant';
      let bubble = '<div class="aimsg ' + cls + '">' +
        (m.thinking ? '<span class="thinking">Thinking…</span>' : fmt(m.content, A.mode));
      if (m.retry) bubble += '<button class="airetry" data-ai-retry="' + i + '">Retry</button>';
      bubble += '</div>';
      h += bubble;
    });
    body.innerHTML = h;
    body.scrollTop = body.scrollHeight;
  }

  /* keep the card above the phone keyboard */
  function fit() {
    if (!A.open) return;
    const vv = window.visualViewport;
    const vh = vv ? Math.round(vv.height) : window.innerHeight;
    const top = vv ? Math.round(vv.offsetTop) : 0;
    const share = window.innerWidth >= 700 ? 0.72 : 0.62;
    const h = Math.max(240, Math.min(Math.round(vh * share), vh - 20));
    card.style.height = h + 'px';
    card.style.top = Math.round(top + (vh - h) * 0.42) + 'px';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fit);
    window.visualViewport.addEventListener('scroll', fit);
  }
  window.addEventListener('resize', fit);

  function setMode(mode) {
    A.mode = mode;
    tabs.forEach(function (t) { t.setAttribute('aria-pressed', t.dataset.mode === mode ? 'true' : 'false'); });
    input.placeholder = PLACE[mode];
    keysRow.hidden = mode !== 'solver';
    render();
    updateSend();
  }

  function open() {
    A.open = true;
    if (window.closeCalcCard) window.closeCalcCard();
    card.hidden = false;
    if (window.closePops) closePops();
    refreshKeyState();
    setMode(A.mode);
    fit();
    render();
    setTimeout(function () { fit(); try { input.focus(); } catch (e) {} }, 180);
    setTimeout(fit, 420);
  }

  function close() {
    A.open = false;
    A.justClosed = Date.now();
    card.hidden = true;
    try { input.blur(); } catch (e) {}
  }
  window.closeAI = close;

  /* called from the selection menu: send the crop straight to Google Lens.
     The chat card and the text box stay closed. */
  window.aiAskSelection = function (dataUrl) {
    if (!dataUrl) return;
    if (A.open) close();
    if (window.CanvasDesk && typeof window.CanvasDesk.lensSearch === 'function') {
      try { window.CanvasDesk.lensSearch(dataUrl); }
      catch (e) { if (window.toast) toast('Could not open Google Lens'); }
      return;
    }
    if (window.toast) toast('Google Lens is not ready');
  };

  aiBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (Date.now() - A.justClosed < 400) return;
    if (window.hap) hap();
    open();
  });

  /* a tap outside the card closes it, and does not draw on the canvas */
  document.addEventListener('pointerdown', function (e) {
    if (!A.open || card.contains(e.target)) return;
    if (e.target.closest && e.target.closest('#dock')) { close(); return; }
    e.preventDefault();
    e.stopPropagation();
    close();
  }, true);

  /* one call through the native bridge, which holds the key */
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
      if (!A.hasKey) { finish(-2, ''); return; }
      A.cbs[id] = finish;
      timer = setTimeout(function () { finish(0, ''); }, 120000);
      if (window.CanvasDesk && typeof window.CanvasDesk.aiChat === 'function') {
        try { window.CanvasDesk.aiChat(JSON.stringify(payload), id); }
        catch (e) { finish(0, ''); }
        return;
      }
      /* no bridge means no key: -2 shows "Key missing" */
      finish(-2, '');
    });
  }

  window.__aiCb = function (id, status, text) {
    const f = A.cbs[id];
    if (f) f(+status || 0, text);
  };

  function readReply(res) {
    if (res.status !== 200) return '';
    try {
      const j = JSON.parse(res.body);
      const c = j && j.choices && j.choices[0] && j.choices[0].message;
      /* content only, never the reasoning field */
      const t = c && typeof c.content === 'string' ? c.content.trim() : '';
      return t;
    } catch (e) {
      return '';
    }
  }

  function statusMsg(status) {
    if (status === 429) return 'Limit reached. Wait a moment and try again.';
    if (status === 401 || status === 403) return 'Key problem. Check your Groq API key.';
    return 'Something went wrong. Try again.';
  }

  async function runRequest(mode, list, think) {
    const raw = list.filter(function (m) {
      return !m.thinking && !m.error && !m.greet && m.content;
    }).slice(-MAXCTX);
    const ctx = raw.map(function (m) {
      return { role: m.role, content: m.content };
    });

    const base = {
      model: GROQ.model,
      messages: [{ role: 'system', content: SYS[mode] }].concat(ctx),
      stream: false,
      max_tokens: MAX_TOKENS
    };

    let res = await ask(base);
    let reply = '';
    let msg = '';
    let canRetry = false;

    if (res.status === 0) msg = 'No internet';
    else if (res.status === -2) msg = 'Key missing';
    else {
      reply = readReply(res);
      if (!reply && res.status === 200) {
        /* the model spent its budget thinking: try once with more room */
        res = await ask(Object.assign({}, base, { max_tokens: MAX_TOKENS_RETRY }));
        if (res.status === 0) msg = 'No internet';
        else if (res.status === -2) msg = 'Key missing';
        else {
          reply = readReply(res);
          if (!reply) {
            msg = res.status === 200 ? 'No answer. Try again.' : statusMsg(res.status);
            canRetry = res.status !== 429;
          }
        }
      } else if (!reply) {
        msg = statusMsg(res.status);
        canRetry = res.status !== 429;
      }
    }

    think.thinking = false;
    if (reply) {
      think.content = reply;
    } else {
      think.content = msg;
      think.error = true;
      if (canRetry) think.retry = true;
    }
    A.busy[mode] = false;
    if (res.status === -2 || res.status === 401 || res.status === 403) {
      refreshKeyState();
      if (res.status === 401 || res.status === 403) {
        A.keyEditing = true;
        showKeyError('Groq did not accept this key. Check it or save a new key.');
        updateKeyUI();
      }
    }
    updateSend();
    render();
  }

  function send() {
    const mode = A.mode;
    const typed = input.value.trim();
    if (A.busy[mode]) return;
    if (!A.hasKey) refreshKeyState();
    if (!A.hasKey) {
      showKeyError('Add your Groq API key to send a message.');
      updateKeyUI();
      updateSend();
      render();
      try { keyInput.focus(); } catch (e) {}
      return;
    }
    if (!typed) { updateSend(); return; }
    const list = A.msgs[mode];
    const um = { role: 'user', content: typed };
    input.value = '';
    list.push(um);
    A.busy[mode] = true;
    updateSend();
    render();

    const think = { role: 'assistant', thinking: true, content: '' };
    list.push(think);
    render();
    body.scrollTop = body.scrollHeight;

    if (navigator.onLine === false) {
      think.thinking = false;
      think.content = 'No internet';
      think.error = true;
      A.busy[mode] = false;
      updateSend();
      render();
      return;
    }

    runRequest(mode, list, think);
  }

  /* send the same question again, without a second user bubble */
  function retryAt(i) {
    const mode = A.mode;
    const list = A.msgs[mode];
    const m = list[i];
    if (!m || !m.retry || A.busy[mode]) return;
    if (!A.hasKey) refreshKeyState();
    if (!A.hasKey) {
      showKeyError('Add your Groq API key to send a message.');
      updateKeyUI();
      updateSend();
      return;
    }
    list.splice(i, 1);
    const think = { role: 'assistant', thinking: true, content: '' };
    list.push(think);
    A.busy[mode] = true;
    updateSend();
    render();
    runRequest(mode, list, think);
  }

  card.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.aiact === 'close') { close(); return; }
    if (b.dataset.mode) { setMode(b.dataset.mode); return; }
    if (b.id === 'aikeysave') { saveKey(); return; }
    if (b.id === 'aikeyclear') { clearKey(); return; }
    if (b.id === 'aisend') { send(); return; }
    if (b.classList.contains('aireset')) {
      A.msgs[A.mode].length = 0;
      updateSend();
      render();
      return;
    }
    if (b.classList.contains('aikey')) {
      input.value += b.dataset.k;
      updateSend();
      input.focus();
      return;
    }
    if (b.dataset.aiRetry != null) { retryAt(+b.dataset.aiRetry); return; }
  });

  input.addEventListener('input', updateSend);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      send();
    }
  });

  /* hold the text box to change or clear a saved key */
  let keyHold = 0;
  function cancelKeyHold() { clearTimeout(keyHold); keyHold = 0; }
  input.addEventListener('pointerdown', function () {
    if (!A.hasKey || A.keyEditing) return;
    cancelKeyHold();
    keyHold = setTimeout(function () {
      keyHold = 0;
      startKeyChange();
    }, 550);
  });
  input.addEventListener('pointerup', cancelKeyHold);
  input.addEventListener('pointercancel', cancelKeyHold);
  input.addEventListener('pointermove', cancelKeyHold);
  keyInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveKey();
    }
  });

  refreshKeyState();

  /* the hardware back button closes the card first */
  const backPlain = window.AndroidBack;
  window.AndroidBack = function () {
    if (A.open) { close(); return true; }
    return backPlain ? backPlain() : false;
  };
})();
