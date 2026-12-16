from pathlib import Path
import re, sys

base = Path('app/src/main/assets')
def must(s, old, new, name):
    if old not in s:
        sys.exit('missing: ' + name)
    return s.replace(old, new, 1)

# ai.js: remove Groq vision + image-reading flow, keep text chat and Lens bridge
p = base / 'ai.js'
s = p.read_text()
s = must(s, "    model: 'openai/gpt-oss-120b',\n    vision: 'qwen/qwen3.8-27b'\n", "    model: 'openai/gpt-oss-120b'\n", 'vision model')
s, n = re.subn(r"  const VNOTE = .*?  const MAXCTX = 10;", "  const MAXCTX = 10;", s, count=1, flags=re.S)
if n != 1: sys.exit('missing: vision prompts')
s = must(s, "    open: false,\n    att: null,\n    pend: null,\n    justClosed: 0", "    open: false,\n    justClosed: 0", 'A att/pend')
s = must(s, "    input.placeholder = A.att ? 'Ask about the selected part…' : (A.pend && A.pend.mode === A.mode ? 'Check the text, fix if wrong, then send' : PLACE[mode]);", "    input.placeholder = PLACE[mode];", 'setMode placeholder')
s, n = re.subn(r"  function showAtt\(\) \{.*?\n  \}\n\n", "", s, count=1, flags=re.S)
if n != 1: sys.exit('missing: showAtt')
s = must(s, " + pic +\n", " +\n", 'render pic')
s, n = re.subn(r"  /\* first step for a picture: read the handwriting, show it, save it \*/\n  async function readPicture\(mode, think, um\) \{.*?\n  \}\n\n  async function runRequest", "  async function runRequest", s, count=1, flags=re.S)
if n != 1: sys.exit('missing: readPicture')
new_req = """    const ctx = raw.map(function (m) {
      return { role: m.role, content: m.content };
    });

    const base = {
      model: GROQ.model,
      messages: [{ role: 'system', content: SYS[mode] }].concat(ctx),
      stream: false,
      max_tokens: MAX_TOKENS
    };

    let res = await ask(base);"""
s, n = re.subn(r"    let lastUser = -1;.*?    \};\n\n    let res = await ask\(base\);", new_req, s, count=1, flags=re.S)
if n != 1: sys.exit('missing: runRequest vision branch')
new_send = """  function send() {
    const mode = A.mode;
    const typed = input.value.trim();
    if (!typed || A.busy[mode]) return;
    const list = A.msgs[mode];
    const um = { role: 'user', content: typed };
    input.value = '';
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
  }"""
s, n = re.subn(r"  function send\(\) \{.*?\n  \}\n\n  /\* send the same question again", new_send + "\n\n  /* send the same question again", s, count=1, flags=re.S)
if n != 1: sys.exit('missing: send')
s = re.sub(r"\.aimsg \.aimg\{[^}]*\}", "", s, count=1)
drop = ['.aiatt', 'id="aiatt"', 'const attRow', 'const attImg', 'm.image ?', 'status === 413', "b.classList.contains('aiattx')", 'A.att = null;', 'A.pend = null;', 'showAtt();']
s = ''.join(line for line in s.splitlines(True) if not any(x in line for x in drop))
for bad in ['qwen', 'GROQ.vision', 'readPicture', 'aiatt', 'VNOTE', 'READNOTE', 'READ_MAX', 'DEFAULTQ', 'A.att', 'A.pend', 'showAtt', 'm.image']:
    if bad in s:
        sys.exit('leftover in ai.js: ' + bad)
p.write_text(s)

# app.js: keep original stroke width and dot size for the Google Lens crop
p = base / 'app.js'
s = p.read_text()
s = must(s, "/* draw only the selected strokes on a black canvas, as a small picture for the AI */", "/* draw only the selected strokes on a black canvas, at their original size, for Google Lens */", 'crop comment')
s = must(s, " /* strokes get a minimum width in picture pixels, so small marks stay clear */\n const minW=16/scale,minDot=4/scale;\n", "", 'minW lines')
s = must(s, "g.lineWidth=Math.max(it.w,minW)", "g.lineWidth=it.w", 'stroke width')
s = must(s, "Math.max(it.w/2,minDot)", "Math.max(it.w/2,.6)", 'dot width')
if 'minW' in s or 'minDot' in s:
    sys.exit('leftover thickening in app.js')
p.write_text(s)
print('patched ai.js and app.js')
