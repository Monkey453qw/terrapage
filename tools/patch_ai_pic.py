import re
def rep(s,a,b,n=1):
    c=s.count(a)
    assert c==n, (c,n,a[:70])
    return s.replace(a,b)

# ---- app.js: sharper capture, min stroke width in picture pixels ----
pa='app/src/main/assets/app.js'
t=open(pa,encoding='utf-8').read()
t=rep(t," const b=bounds([...sel]),pad=28,w=b.x1-b.x0+2*pad,h=b.y1-b.y0+2*pad;\n if(!(w>0)||!(h>0))return '';\n const long=Math.max(w,h),scale=Math.min(1024/long,Math.max(1,640/long));",
" const b=bounds([...sel]),pad=32,w=b.x1-b.x0+2*pad,h=b.y1-b.y0+2*pad;\n if(!(w>0)||!(h>0))return '';\n const long=Math.max(w,h),scale=Math.min(1024/long,Math.max(1,768/long));\n /* strokes get a minimum width in picture pixels, so small marks stay clear */\n const minW=16/scale,minDot=4/scale;")
t=rep(t,"  const p=it.p;g.globalAlpha=it.a;g.lineWidth=it.w;g.strokeStyle=col(it.c);\n  if(p.length<4){g.beginPath();g.arc(p[0],p[1],Math.max(it.w/2,.6),0,6.2832);g.fillStyle=col(it.c);g.fill();continue}",
"  const p=it.p;g.globalAlpha=it.a;g.lineWidth=Math.max(it.w,minW);g.strokeStyle=col(it.c);\n  if(p.length<4){g.beginPath();g.arc(p[0],p[1],Math.max(it.w/2,minDot),0,6.2832);g.fillStyle=col(it.c);g.fill();continue}")
open(pa,'w',encoding='utf-8').write(t)

# ---- ai.js: read handwriting first, show it for fixing, then answer with text model ----
p='app/src/main/assets/ai.js'
s=open(p,encoding='utf-8').read()
s=rep(s,"  const VNOTE = 'A picture is attached. It shows one part of the user canvas, drawn by hand with pen strokes on a black background. Read the drawing carefully and answer the question about it. If the question asks what it is, name it and explain what is drawn. If something is unclear, say what you see. Keep the answer short.';",
"""  const VNOTE = 'A picture is attached. It shows one part of the user canvas, drawn by hand with pen strokes on a black background. Read the drawing carefully and answer the question about it. If the question asks what it is, name it and explain what is drawn. If something is unclear, say what you see. Keep the answer short.';
  const READNOTE = 'You only read handwriting. The picture shows one part of a user canvas: hand-drawn strokes on a black background. Write the text, numbers, symbols and labels exactly as written, in reading order. Rough handwriting tip: a 4 can look like u, a 1 like l, a 6 like b, a 2 like z. Output only the text. Do not answer or explain.';
  const READ_MAX = 300;
  const DEFAULTQ = 'What is this? Explain it.';""")
s=rep(s,"    att: null,\n    justClosed: 0", "    att: null,\n    pend: null,\n    justClosed: 0")
s,n=re.subn(r"input\.placeholder = A\.att \? 'Ask about the selected part…' : PLACE\[(mode|A\.mode)\];",
  "input.placeholder = A.att ? 'Ask about the selected part…' : (A.pend && A.pend.mode === A.mode ? 'Check the text, fix if wrong, then send' : PLACE[\\1]);", s)
assert n==2,n
s=rep(s,"    A.att = dataUrl;\n    A.mode = 'chat';\n    open();",
    "    A.att = dataUrl;\n    A.pend = null;\n    A.mode = 'chat';\n    open();")
s=rep(s,"  async function runRequest(mode, list, think) {",
"""  /* first step for a picture: read the handwriting, show it, save it */
  async function readPicture(mode, think, um) {
    const body = {
      model: GROQ.vision,
      messages: [
        { role: 'system', content: READNOTE },
        { role: 'user', content: [
          { type: 'text', text: 'Write the text in this picture.' },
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
      text = text.replace(/\\s*\\n+\\s*/g, ' ').trim().slice(0, 200);
      A.pend = { image: um.image, question: um.q || '', mode: mode };
      think.content = 'I read: ' + text + '\\nFix it in the box below if wrong, then tap send.';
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

  async function runRequest(mode, list, think) {""")
s=rep(s,"    for (let i = raw.length - 1; i >= 0; i--) if (raw[i].role === 'user') { lastUser = i; break; }",
    "    for (let i = raw.length - 1; i >= 0; i--) if (raw[i].role === 'user') { lastUser = i; break; }\n    if (lastUser >= 0 && raw[lastUser].image) { readPicture(mode, think, raw[lastUser]); return; }")
s=rep(s,"""  function send() {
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
"""  function send() {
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
      um = { role: 'user', content: 'The picture I drew reads: "' + typed + '"\\n' + q };
      input.value = '';
    } else {
      const text = typed || DEFAULTQ;
      um = { role: 'user', content: text, q: text };
      if (pic) { um.image = pic; A.pend = null; }
      A.att = null;
      showAtt();
      input.value = '';
    }
    list.push(um);""")
s=rep(s,"    if (b.classList.contains('aireset')) {\n      A.msgs[A.mode].length = 0;\n      A.att = null;\n      showAtt();",
    "    if (b.classList.contains('aireset')) {\n      A.msgs[A.mode].length = 0;\n      A.att = null;\n      A.pend = null;\n      showAtt();")
open(p,'w',encoding='utf-8').write(s)
print('patched ok')
