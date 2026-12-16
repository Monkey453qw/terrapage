import sys, os
root = sys.argv[1] if len(sys.argv) > 1 else '.'
def rd(p): return open(os.path.join(root, p), encoding='utf-8').read()
def wr(p, s): open(os.path.join(root, p), 'w', encoding='utf-8').write(s)
def rep(s, old, new, name):
    c = s.count(old)
    if c != 1: raise SystemExit('anchor %s count %d' % (name, c))
    return s.replace(old, new)

# ---------- index.html ----------
h = rd('app/src/main/assets/index.html')
h = rep(h,
"""check:'<path d="M4.5 12.5l4.6 4.6L19.5 6.7"/>'};""",
"""check:'<path d="M4.5 12.5l4.6 4.6L19.5 6.7"/>',
ai:'<path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z"/><path d="M17.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>'};""",
'icon')
h = rep(h,
"""<div id="selbar" class="glass"><button class="sb" data-act="dup">""",
"""<div id="selbar" class="glass"><button class="sb" data-act="askai"><span data-ic="ai"></span>Ask AI</button><button class="sb" data-act="dup">""",
'selbar')
h = rep(h,
""".sb{display:flex;align-items:center;gap:6px;height:42px;padding:0 14px;border-radius:999px;font-weight:600;font-size:14px}""",
""".sb{display:flex;align-items:center;gap:5px;height:42px;padding:0 12px;border-radius:999px;font-weight:600;font-size:13.5px;white-space:nowrap}
#selbar{gap:2px}""",
'sbcss')
h = rep(h,
"""bar.style.left=clamp(mx,110,W-110)+'px';""",
"""bar.style.left=clamp(mx,140,W-140)+'px';""",
'clamp')
wr('app/src/main/assets/index.html', h)

# ---------- app.js ----------
a = rd('app/src/main/assets/app.js')
a = rep(a,
"""function dupSel(){if(!sel.size)return;const ns=new Set(),add=[...sel].map(it=>{const m=mv(it,28,28);ns.add(m);return m});commit([...items,...add]);setSel(ns)}""",
"""function dupSel(){if(!sel.size)return;const ns=new Set(),add=[...sel].map(it=>{const m=mv(it,28,28);ns.add(m);return m});commit([...items,...add]);setSel(ns)}
/* draw only the selected strokes on a black canvas, as a small picture for the AI */
function selectionImage(){
 if(!sel.size)return '';
 const b=bounds([...sel]),pad=28,w=b.x1-b.x0+2*pad,h=b.y1-b.y0+2*pad;
 if(!(w>0)||!(h>0))return '';
 const long=Math.max(w,h),scale=Math.min(1024/long,Math.max(1,640/long));
 const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w*scale));c.height=Math.max(1,Math.ceil(h*scale));
 const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);
 g.setTransform(scale,0,0,scale,-(b.x0-pad)*scale,-(b.y0-pad)*scale);g.lineCap=g.lineJoin='round';
 for(const it of sel){
  if(it.t==='x'){g.globalAlpha=1;g.fillStyle=col(it.c);g.font=FONT;g.fillText(it.s,it.x,it.y);continue}
  const p=it.p;g.globalAlpha=it.a;g.lineWidth=it.w;g.strokeStyle=col(it.c);
  if(p.length<4){g.beginPath();g.arc(p[0],p[1],Math.max(it.w/2,.6),0,6.2832);g.fillStyle=col(it.c);g.fill();continue}
  g.beginPath();g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length-2;i+=2)g.quadraticCurveTo(p[i],p[i+1],(p[i]+p[i+2])/2,(p[i+1]+p[i+3])/2);
  g.lineTo(p[p.length-2],p[p.length-1]);g.stroke();
 }
 return c.toDataURL('image/jpeg',.92);
}
function askSelectionAI(){
 if(!sel.size){toast('Select something first');return}
 const url=selectionImage();
 if(!url){toast('Could not read the selection');return}
 if(window.aiAskSelection)window.aiAskSelection(url);
 else toast('AI is not ready');
}""",
'appjs-fn')
a = rep(a,
"""if(a==='del')delSel();if(a==='dup')dupSel();""",
"""if(a==='del')delSel();if(a==='dup')dupSel();if(a==='askai')askSelectionAI();""",
'appjs-click')
wr('app/src/main/assets/app.js', a)

# ---------- ai.js ----------
j = rd('app/src/main/assets/ai.js')
j = rep(j,
"""    model: 'openai/gpt-oss-120b'
  };""",
"""    model: 'openai/gpt-oss-120b',
    vision: 'qwen/qwen3.8-27b'
  };""",
'groq')
j = rep(j,
"""  const PLACE = { chat: 'Ask anything…', solver: 'Ask a math problem…' };""",
"""  const PLACE = { chat: 'Ask anything…', solver: 'Ask a math problem…' };
  const VNOTE = 'A picture is attached. It shows one part of the user canvas, drawn by hand with pen strokes on a black background. Read the drawing carefully and answer the question about it. If the question asks what it is, name it and explain what is drawn. If something is unclear, say what you see. Keep the answer short.';""",
'vnote')
j = rep(j,
"""    open: false,
    justClosed: 0""",
"""    open: false,
    att: null,
    justClosed: 0""",
'state')
j = rep(j,
""".aikeys[hidden]{display:none}`;""",
""".aikeys[hidden]{display:none}
.aiatt{display:flex;align-items:center;gap:8px;margin:0 0 8px;padding:5px 8px;border-radius:12px;background:rgba(255,255,255,.07);border:.5px solid rgba(255,255,255,.11);font-size:12.5px;color:#c9ced8}
.aiatt[hidden]{display:none}
.aiatt img{width:42px;height:42px;border-radius:8px;object-fit:cover;background:#000;flex:none}
.aiatt span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aiattx{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;color:#cfd3da;font-size:18px;line-height:1}
.aimsg .aimg{display:block;max-width:100%;max-height:180px;border-radius:10px;margin-bottom:6px;background:#000}`;""",
'css')
j = rep(j,
"""    '<div class="aifoot">' +
      '<div class="aibar">' +""",
"""    '<div class="aifoot">' +
      '<div class="aiatt" id="aiatt" hidden><img id="aiattimg" alt="Selected part"><span>Canvas selection attached</span><button class="aiattx" aria-label="Remove attachment">×</button></div>' +
      '<div class="aibar">' +""",
'html')
j = rep(j,
"""  const tabs = card.querySelectorAll('.aitab');""",
"""  const tabs = card.querySelectorAll('.aitab');
  const attRow = card.querySelector('#aiatt');
  const attImg = card.querySelector('#aiattimg');""",
'els')
j = rep(j,
"""      let bubble = '<div class="aimsg ' + cls + '">' +
        (m.thinking ? '<span class="thinking">Thinking…</span>' : fmt(m.content, A.mode));""",
"""      const pic = m.image ? '<img class="aimg" src="' + m.image + '" alt="Selected canvas part">' : '';
      let bubble = '<div class="aimsg ' + cls + '">' + pic +
        (m.thinking ? '<span class="thinking">Thinking…</span>' : fmt(m.content, A.mode));""",
'render')
j = rep(j,
"""    input.placeholder = PLACE[mode];""",
"""    input.placeholder = A.att ? 'Ask about the selected part…' : PLACE[mode];""",
'ph')
j = rep(j,
"""  window.closeAI = close;""",
"""  window.closeAI = close;

  function showAtt() {
    attRow.hidden = !A.att;
    if (A.att) attImg.src = A.att;
    input.placeholder = A.att ? 'Ask about the selected part…' : PLACE[A.mode];
  }

  /* called from the selection menu: open the chat with that picture attached */
  window.aiAskSelection = function (dataUrl) {
    if (!dataUrl) return;
    A.att = dataUrl;
    A.mode = 'chat';
    open();
    showAtt();
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 220);
  };""",
'api')
j = rep(j,
"""  async function runRequest(mode, list, think) {
    const ctx = list.filter(function (m) {
      return !m.thinking && !m.error && !m.greet && m.content;
    }).slice(-MAXCTX).map(function (m) {
      return { role: m.role, content: m.content };
    });

    const base = {
      model: GROQ.model,
      messages: [{ role: 'system', content: SYS[mode] }].concat(ctx),
      stream: false,
      max_tokens: MAX_TOKENS
    };""",
"""  function statusMsg(status) {
    if (status === 429) return 'Limit reached. Wait a moment and try again.';
    if (status === 413) return 'Picture is too large. Select a smaller part.';
    if (status === 401 || status === 403) return 'Key problem. Try again later.';
    return 'Something went wrong. Try again.';
  }

  async function runRequest(mode, list, think) {
    const raw = list.filter(function (m) {
      return !m.thinking && !m.error && !m.greet && m.content;
    }).slice(-MAXCTX);
    let lastUser = -1;
    for (let i = raw.length - 1; i >= 0; i--) if (raw[i].role === 'user') { lastUser = i; break; }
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
    };""",
'run')
j = rep(j,
"""          if (!reply) {
            msg = res.status === 200 ? 'No answer. Try again.' : 'Something went wrong. Try again.';
            canRetry = true;
          }""",
"""          if (!reply) {
            msg = res.status === 200 ? 'No answer. Try again.' : statusMsg(res.status);
            canRetry = res.status !== 429;
          }""",
'err1')
j = rep(j,
"""      } else if (!reply) {
        msg = 'Something went wrong. Try again.';
        canRetry = true;
      }""",
"""      } else if (!reply) {
        msg = statusMsg(res.status);
        canRetry = res.status !== 429;
      }""",
'err2')
j = rep(j,
"""  function send() {
    const text = input.value.trim();
    const mode = A.mode;
    if (!text || A.busy[mode]) return;
    const list = A.msgs[mode];
    list.push({ role: 'user', content: text });
    input.value = '';""",
"""  function send() {
    const mode = A.mode;
    const pic = A.att;
    const text = input.value.trim() || (pic ? 'What is this? Explain it.' : '');
    if (!text || A.busy[mode]) return;
    const list = A.msgs[mode];
    const um = { role: 'user', content: text };
    if (pic) um.image = pic;
    list.push(um);
    A.att = null;
    showAtt();
    input.value = '';""",
'send')
j = rep(j,
"""    if (b.dataset.aiact === 'close') { close(); return; }""",
"""    if (b.classList.contains('aiattx')) { A.att = null; showAtt(); return; }
    if (b.dataset.aiact === 'close') { close(); return; }""",
'clickatt')
j = rep(j,
"""    if (b.classList.contains('aireset')) {
      A.msgs[A.mode].length = 0;""",
"""    if (b.classList.contains('aireset')) {
      A.msgs[A.mode].length = 0;
      A.att = null;
      showAtt();""",
'reset')
wr('app/src/main/assets/ai.js', j)
print('PATCH OK')
