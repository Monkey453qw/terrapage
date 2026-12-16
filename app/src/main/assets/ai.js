/* AI chat and math solver card. One place for the Groq settings. */
(function () {
  'use strict';

  /* Only the address and the model live here. The key comes from the build
     (BuildConfig.GROQ_KEY) and stays in the native bridge. */
  const GROQ = {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b',
    vision: 'qwen/qwen3.8-27b'
  };

  const SYS = {
    chat: 'You are a friendly helper inside a handwriting app for a tablet. Answer in short, plain English. Keep it clear. Do not write long essays unless the user asks.',
    solver: 'You are a math solver. The user types a math question, short or long. Reply in this shape only: the first line starts with "Answer: " and holds the final answer by itself. Then one blank line. Then the steps, each on its own line, numbered 1., 2., 3., in plain text. Be short. No markdown, no code blocks, no emoji, no LaTeX and no dollar signs. Write math in plain text, for example 7 * 6 = 42.'
  };
  const GREET = { chat: 'Hi Vishesh, how can I help?', solver: 'Type a math problem, or paste one.' };
  const PLACE = { chat: 'Ask anything…', solver: 'Ask a math problem…' };
  const VNOTE = 'A picture is attached. It shows one part of the user canvas, drawn by hand with pen strokes on a black background. Read the drawing carefully and answer the question about it. If the question asks what it is, name it and explain what is drawn. If something is unclear, say what you see. Keep the answer short.';
  const READNOTE = 'You read hand-drawn notes, handwriting and diagrams. The picture shows one part of a user canvas: hand-drawn strokes on a black background. Write the text, numbers, symbols and labels exactly as written, in reading order. Rough handwriting tip: a 4 can look like u, a 1 like l, a 6 like b, a 2 like z. If it is a chemical structure or a diagram, write the main chain and every branch at its exact position using brackets, for example C=C(-C)-C-C or C-C(-C)=C-C, and keep every = and - bond. Write the result on one line. Output only the transcription. Do not answer or explain.';
  const READ_MAX = 300;
  const DEFAULTQ = 'What is this? Explain it.';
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
    att: null,
    pend: null,
    justClosed: 0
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
#aiinput{flex:1;min-width:0;height:40px;border-radius:999px;background:rgba(255,255,255,.08);border:.5px solid rgba(255,255,255,.11);padding:0 14px;font:inherit;font-size:14.5px;color:#f2f3f6;outline:0;-webkit-user-select:text;user-select:text}
#aiinput::placeholder{color:#8f949e}
#aisend{width:44px;height:44px;border-radius:50%;flex:none;display:grid;place-items:center;background:#c6cfdc;color:#15171b;margin-bottom:8px;box-shadow:0 6px 16px rgba(0,0,0,.45);transition:filter .15s,opacity .15s}
#aisend:active{filter:brightness(1.12)}
#aisend:disabled{opacity:.45}
.aikeys{display:flex;gap:5px;margin:8px 0 2px}
.aikey{flex:1;height:30px;border-radius:9px;background:rgba(255,255,255,.06);border:.5px solid rgba(255,255,255,.09);color:#d6dae1;font-size:14px;font-weight:500}
.aikey:active{background:rgba(255,255,255,.14)}
.aikeys[hidden]{display:none}
.aiatt{display:flex;align-items:center;gap:8px;margin:0 0 8px;padding:5px 8px;border-radius:12px;background:rgba(255,255,255,.07);border:.5px solid rgba(255,255,255,.11);font-size:12.5px;color:#c9ced8}
.aiatt[hidden]{display:none}
.aiatt img{width:42px;height:42px;border-radius:8px;object-fit:cover;background:#000;flex:none}
.aiatt span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aiattx{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;color:#cfd3da;font-size:18px;line-height:1}
.aimsg .aimg{display:block;max-width:100%;max-height:180px;border-radius:10px;margin-bottom:6px;background:#000}`;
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
    '<div class="aibody" id="aibody"></div>' +
    '<div class="aifoot">' +
      '<div class="aiatt" id="aiatt" hidden><img id="aiattimg" alt="Selected part"><span>Canvas selection attached</span><button class="aiattx" aria-label="Remove attachment">×</button></div>' +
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
  const attRow = card.querySelector('#aiatt');
  const attImg = card.querySelector('#aiattimg');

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

  /* the answer line is white and bold on a lighter line */
  function fmt(text, mode) {
    const lines = esc(mode === 'solver' ? plainMath(text) : text).split('\n');
    if (mode === 'solver') {
      return lines.map(function (line) {
        const m = line.match(/^\s*(?:<b>)?\s*answer\s*(?:<\/b>)?\s*:\s*(.*)$/i);
        if (m) return '<span class="ans">Answer: ' + m[1].replace(/<b>|<\/b>/g, '') + '</span>';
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
    if (!list.length) h = '<div class="aimsg assistant">' + esc(GREET[A.mode]) + '</div>';
    list.forEach(function (m, i) {
      const cls = m.role === 'user' ? 'user' : 'assistant';
      const pic = m.image ? '<img class="aimg" src="' + m.image + '" alt="Selected canvas part">' : '';
      let bubble = '<div class="aimsg ' + cls + '">' + pic +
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
    input.placeholder = A.att ? 'Ask about the selected part…' : (A.pend && A.pend.mode === A.mode ? 'Check the text, fix if wrong, then send' : PLACE[mode]);
    keysRow.hidden = mode !== 'solver';
    render();
  }

  function open() {
    A.open = true;
    if (window.closeCalcCard) window.closeCalcCard();
    card.hidden = false;
    if (window.closePops) closePops();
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

  function showAtt() {
    attRow.hidden = !A.att;
    if (A.att) attImg.src = A.att;
    input.placeholder = A.att ? 'Ask about the selected part…' : (A.pend && A.pend.mode === A.mode ? 'Check the text, fix if wrong, then send' : PLACE[A.mode]);
  }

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
    if (status === 413) return 'Picture is too large. Select a smaller part.';
    if (status === 401 || status === 403) return 'Key problem. Try again later.';
    return 'Something went wrong. Try again.';
  }

  /* first step for a picture: read the handwriting, show it, save it */
  async function readPicture(mode, think, um) {
    const body = {
      model: GROQ.vision,
      messages: [
        { role: 'system', content: READNOTE },
        { role: 'user', content: [
          { type: 'text', text: 'Transcribe this picture.' },
          { type: 'image_url', image_url: { url: um.image } }
        ] }
      ],
      temperature: 0,
      reasoning_effort: 'none',
      max_tokens: READ_MAX,
      stream: false
    };
    const res = await ask(body);
    let text = readReply(res);
    let msg = '';
    let canRetry = false;
    if (res.status === 0) msg = 'No internet';
    else if (res.status === -2) msg = 'Key missing';
    else if (res.status !== 200) { msg = statusMsg(res.status); canRetry = res.status !== 429; }
    else if (!text) { msg = 'Could not read the picture. Try again.'; canRetry = true; }

    think.thinking = false;
    if (text) {
      text = text.replace(/\s*\n+\s*/g, ' ').trim().slice(0, 200);
      A.pend = { image: um.image, question: um.q || '', mode: mode };
      think.content = 'I read: ' + text + '\nFix it in the box below if wrong, then tap send.';
      input.value = text;
      try { input.focus(); } catch (e) {}
    } else {
      think.content = msg;
      think.error = true;
      if (canRetry) think.retry = true;
    }
    A.busy[mode] = false;
    sendBtn.disabled = A.busy[A.mode];
    showAtt();
    render();
  }

  async function runRequest(mode, list, think) {
    const raw = list.filter(function (m) {
      return !m.thinking && !m.error && !m.greet && m.content;
    }).slice(-MAXCTX);
    let lastUser = -1;
    for (let i = raw.length - 1; i >= 0; i--) if (raw[i].role === 'user') { lastUser = i; break; }
    if (lastUser >= 0 && raw[lastUser].image) { readPicture(mode, think, raw[lastUser]); return; }
    let pic = false;
    const ctx = raw.map(function (m, i) {
      if (i === lastUser && m.image) {
        pic = true;
        return { role: 'user', content: [ { type: 'text', text: m.content }, { type: 'image_url', image_url: { url: m.image } } ] };
      }
      return { role: m.role, content: m.content };
    });

    const base = {
      model: pic ? GROQ.vision : GROQ.model,
      messages: [{ role: 'system', content: SYS[mode] + (pic ? ' ' + VNOTE : '') }].concat(ctx),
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
    sendBtn.disabled = A.busy[A.mode];
    render();
  }

  function send() {
    const mode = A.mode;
    const pic = A.att;
    const pend = (!pic && A.pend && A.pend.mode === mode) ? A.pend : null;
    const typed = input.value.trim();
    if ((!typed && !pic) || A.busy[mode]) return;
    const list = A.msgs[mode];
    let um;
    if (pend) {
      if (!typed) return;
      A.pend = null;
      const q = pend.question && pend.question !== DEFAULTQ ? pend.question : DEFAULTQ;
      um = { role: 'user', content: 'The picture I drew reads: "' + typed + '"\n' + q };
      input.value = '';
    } else {
      const text = typed || DEFAULTQ;
      um = { role: 'user', content: text, q: text };
      if (pic) { um.image = pic; A.pend = null; }
      A.att = null;
      showAtt();
      input.value = '';
    }
    list.push(um);
    A.busy[mode] = true;
    sendBtn.disabled = true;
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
      sendBtn.disabled = A.busy[A.mode];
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
    list.splice(i, 1);
    const think = { role: 'assistant', thinking: true, content: '' };
    list.push(think);
    A.busy[mode] = true;
    sendBtn.disabled = true;
    render();
    runRequest(mode, list, think);
  }

  card.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('aiattx')) { A.att = null; showAtt(); return; }
    if (b.dataset.aiact === 'close') { close(); return; }
    if (b.dataset.mode) { setMode(b.dataset.mode); return; }
    if (b.id === 'aisend') { send(); return; }
    if (b.classList.contains('aireset')) {
      A.msgs[A.mode].length = 0;
      A.att = null;
      A.pend = null;
      showAtt();
      sendBtn.disabled = A.busy[A.mode];
      render();
      return;
    }
    if (b.classList.contains('aikey')) {
      input.value += b.dataset.k;
      input.focus();
      return;
    }
    if (b.dataset.aiRetry != null) { retryAt(+b.dataset.aiRetry); return; }
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      send();
    }
  });

  /* the hardware back button closes the card first */
  const backPlain = window.AndroidBack;
  window.AndroidBack = function () {
    if (A.open) { close(); return true; }
    return backPlain ? backPlain() : false;
  };
})();
