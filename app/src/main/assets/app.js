/* popups */
const bUndo=dock.querySelector('[data-act=undo]'),bRedo=dock.querySelector('[data-act=redo]');
const hap=()=>navigator.vibrate&&navigator.vibrate(5);
const SW=COLORS.map(c=>`<button class="sw" data-c="${c}" aria-label="Colour ${c}" style="--c:${c}"></button>`).join('');
const RNG=(k,min,max,step=1)=>`<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" aria-label="${k==='a'?'Opacity':k==='sens'?'Sensitivity':'Size'}">`;
const DESC={pixel:'Erases only the part you touch.',stroke:'Removes whole strokes you touch.',lasso:'Draw a loop to delete everything inside.'};
const SEGS=[['pixel','Pixel'],['stroke','Stroke'],['lasso','Lasso']];
if(!S.erase.sens)S.erase.sens=1.5;
if(S.erase.mode==='scribble')S.erase.mode='pixel';
const sens=()=>+S.erase.sens||1.5;
function buildPops(){
 for(const t of['pen','mark'])$('#pop-'+t).innerHTML=`<div class="well"><svg viewBox="0 0 240 60" width="100%" height="60"><path d="M16 40C54 6 86 6 114 30s70 22 110-14" fill="none" stroke-linecap="round"/></svg></div><div class="lab"><span>Colour</span></div><div class="swatches">${SW}<label class="sw custom" aria-label="Custom colour"><input type="color" data-k="c"></label></div><div class="lab"><span>Size</span><b data-v="w"></b></div>${RNG('w',t==='pen'?1:6,t==='pen'?24:48)}<div class="lab"><span>Opacity</span><b data-v="a"></b></div>${RNG('a',10,100,5)}`;
 $('#pop-erase').innerHTML=`<div class="seg">${SEGS.map(([m,l])=>`<button data-em="${m}">${l}</button>`).join('')}</div><p class="desc"></p><div class="szrow"><div class="lab"><span>Size</span><b data-v="w"></b></div>${RNG('w',6,60)}</div><div class="srow"><span>Scribble to erase<br><small>Scrub to and fro over the same ink</small></span><button class="tgl" data-scribble aria-pressed="false" aria-label="Scribble to erase"><i></i></button></div><div class="sensrow"><div class="lab"><span>Sensitivity</span><b data-v="sens"></b></div>${RNG('sens',0.5,4,0.5)}<p class="desc">Low needs more passes, so writing stays safe.</p></div><button class="danger" data-act="clear">Clear canvas</button>`}
function refreshPop(t){const el=$('#pop-'+t),s=S[t];
 el.querySelectorAll('input[type=range]').forEach(r=>{const k=r.dataset.k;
  const v=k==='a'?Math.round(s.a*100):k==='sens'?sens():s.w;
  r.value=v;r.style.setProperty('--p',(v-r.min)/(r.max-r.min)*100+'%');
  const b=el.querySelector(`[data-v=${k}]`);if(b)b.textContent=k==='a'?v+'%':k==='sens'?(+v).toFixed(1):v+(t==='erase'?' px':' pt')});
 if(t==='erase'){el.querySelectorAll('[data-em]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.em===s.mode));el.querySelector('.desc').textContent=DESC[s.mode]||'';
  const tg=el.querySelector('[data-scribble]');if(tg)tg.setAttribute('aria-pressed',S.erase.scribble?'true':'false');
  const sr=el.querySelector('.sensrow');if(sr)sr.hidden=!S.erase.scribble;
  return}
 el.querySelectorAll('.sw[data-c]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===s.c));
 const cu=el.querySelector('.custom'),own=!COLORS.includes(s.c);cu.setAttribute('aria-pressed',own);own?cu.style.setProperty('--c',s.c):cu.style.removeProperty('--c');
 const pa=el.querySelector('path');pa.setAttribute('stroke',s.c);pa.setAttribute('stroke-width',Math.min(s.w,40));pa.setAttribute('opacity',s.a)}
function saveS(){TPStore.write('deskS',JSON.stringify(S))}
function closePops(){document.querySelectorAll('.pop.open').forEach(p=>p.classList.remove('open'));closeUpop()}
function openPop(t){const el=$('#pop-'+t);refreshPop(t);el.style.setProperty('--sx','0px');
 const r=el.parentElement.getBoundingClientRect(),w=el.offsetWidth,l=r.left+r.width/2-w/2;
 el.style.setProperty('--sx',(l<8?8-l:l+w>innerWidth-8?innerWidth-8-l-w:0)+'px');el.classList.add('open')}
document.addEventListener('input',e=>{const r=e.target,p=r.closest&&r.closest('.pop');if(!p)return;const t=p.id.slice(4),s=S[t],k=r.dataset.k;
 if(r.type==='range'){const v=+r.value;if(k==='a')s.a=v/100;else if(k==='sens')s.sens=v;else s.w=v}else if(k==='c')s.c=r.value;
 refreshPop(t);saveS()});
/* dock */
function sync(){
 dock.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===tool));
 dock.querySelector('[data-act=calc]').setAttribute('aria-pressed',!$('#calc').hidden);
 const cb=dock.querySelector('[data-act=conv]');if(cb)cb.setAttribute('aria-pressed',!$('#calc').hidden&&!$('#convPane').hidden);
 $('[data-act=zlock]').setAttribute('aria-pressed',zoomLock);
 cv.style.cursor=tool==='sel'?'default':'crosshair'}
function setCalcTab(t){document.querySelectorAll('.caltab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ctab===t));$('#calcPane').hidden=t!=='calc';$('#convPane').hidden=t!=='conv';const h=$('#calc header span');if(h)h.textContent=t==='conv'?'Converter':'Calculator';sync()}
function toggle(id){const c=$('#'+id);c.hidden=!c.hidden;front(c);sync()}
function setTool(t){closePops();tool=t;if(sel.size)setSel(new Set());sync()}
function undo(){const n=TPStore.history.undo(hist,fut,items);if(n){items=n;setSel(new Set());save()}}
function redo(){const n=TPStore.history.redo(hist,fut,items);if(n){items=n;setSel(new Set());save()}}
function delSel(){if(!sel.size)return;commit(items.filter(it=>!sel.has(it)));setSel(new Set())}
function dupSel(){if(!sel.size)return;const ns=new Set(),add=[...sel].map(it=>{const m=mv(it,28,28);ns.add(m);return m});commit([...items,...add]);setSel(ns)}
/* draw only the selected strokes on a black canvas, at their original size, for Google Lens */
function selectionImage(){
 if(!sel.size)return '';
 const b=bounds([...sel]),pad=32,w=b.x1-b.x0+2*pad,h=b.y1-b.y0+2*pad;
 if(!(w>0)||!(h>0))return '';
 const long=Math.max(w,h),scale=Math.min(1024/long,Math.max(1,768/long));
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
}
let tt;function toast(m,al,fn){const t=$('#toast'),b=$('#tact');$('#tmsg').textContent=m;b.hidden=!al;b.textContent=al||'';b.onclick=()=>{fn&&fn();t.classList.remove('show')};t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),3500)}
function writeText(s){const[x,y]=toW(W*.18,H*.3+(textN++%6)*38);commit([...items,{t:'x',s,x,y,c:COLORS[0]}]);toast('Added to canvas','Undo',undo)}
const KEYMAP={p:'pen',h:'mark',e:'erase',v:'sel'};
addEventListener('keydown',e=>{
 if(e.target.matches&&e.target.matches('input:not([type=range]):not([type=color]),select,textarea'))return;
 const k=e.key.toLowerCase(),m=e.ctrlKey||e.metaKey;
 if(m&&k==='z'){e.preventDefault();e.shiftKey?redo():undo()}
 else if(m&&k==='y'){e.preventDefault();redo()}
 else if(m&&k==='a'){e.preventDefault();setTool('sel');setSel(new Set(items))}
 else if(m&&k==='d'){e.preventDefault();dupSel()}
 else if((k==='delete'||k==='backspace')&&sel.size){e.preventDefault();delSel()}
 else if(k==='escape'){closePops();if(sel.size)setSel(new Set())}
 else if(!m&&KEYMAP[k])setTool(KEYMAP[k])});
document.addEventListener('click',e=>{
 if(!e.target.closest('#dock'))closePops();
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.ctab){setCalcTab(d.ctab);return}
 if(b.closest('.pop')&&'scribble' in d){S.erase.scribble=!S.erase.scribble;hap();refreshPop('erase');saveS();toast(S.erase.scribble?'Scribble on - scrub to erase':'Scribble off');return}
 if(b.closest('.pop')&&(d.c||d.em)){const t=b.closest('.pop').id.slice(4),s=S[t];if(d.c)s.c=d.c;if(d.em)s.mode=d.em;hap();refreshPop(t);saveS();return}
 if(d.tool){const t=d.tool;hap();
  if(t===tool&&S[t]){const open=$('#pop-'+t).classList.contains('open');closePops();if(!open)openPop(t)}else setTool(t);
  sync();return}
 const a=d.act;
 if(a==='undo')undo();if(a==='redo')redo();
 if(a==='calc')toggle('calc');if(a==='conv'){if($('#calc').hidden)toggle('calc');setCalcTab('conv')}
 if(a==='zi')zoomAt(1.25);if(a==='zo')zoomAt(.8);if(a==='z1')resetZoom()
 if(a==='zlock'){zoomLock=!zoomLock;saveView();sync();toast(zoomLock?'Zoom locked':'Zoom unlocked')}
 if(a==='del')delSel();if(a==='dup')dupSel();if(a==='askai')askSelectionAI();
 if(a==='clear'){closePops();if(!items.length)toast('Canvas is already empty');else{commit([]);setSel(new Set());toast('Canvas cleared','Undo',undo)}}
 if(a==='sendcalc'&&lastRes)writeText(lastRes);
 if(a==='sendconv'&&lastConv)writeText(lastConv);
 if(a==='omr')openOmr();
 if(a==='export')exportPng();
 if(d.card){const c=b.closest('.card');if(d.card==='min')c.classList.toggle('min');else c.hidden=true}
 sync()});
/* cards */
let zTop=20;function front(c){c.style.zIndex=Math.min(++zTop,44)}
document.querySelectorAll('.card header').forEach(h=>{
 h.onpointerdown=e=>{if(e.target.closest('button'))return;const c=h.parentElement;front(c);h.setPointerCapture(e.pointerId);
  const sx=e.clientX-c.offsetLeft,sy=e.clientY-c.offsetTop;
  h.onpointermove=ev=>{c.style.left=clamp(ev.clientX-sx,0,W-80)+'px';c.style.top=clamp(ev.clientY-sy,0,H-48)+'px'};
  h.onpointerup=()=>{h.onpointermove=null}};
 h.parentElement.addEventListener('pointerdown',()=>front(h.parentElement))});
/* calculator */
let ex='',deg=true,lastRes='',hs=[];
const KEYS=[['sin','cos','tan','Deg','⌫'],['log','ln','√','^','÷'],['7','8','9','(','×'],['4','5','6',')','−'],['1','2','3','e','+'],['0','.','π','C','=']];
const FN=['sin','cos','tan','log','ln','√'],OP=['÷','×','−','+','^','⌫','C','Deg'];
$('#keys').innerHTML=KEYS.flat().map(k=>`<button data-k="${k}" class="${'÷×−+='.includes(k)?'op':FN.includes(k)||'()^eπ⌫CDeg'.includes(k)?'fn':''}">${k}</button>`).join('');
function evalEx(s){
 let t=s.replace(/π/g,'PI').replace(/√/g,'sqrt').replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/\^/g,'**').replace(/\be\b/g,'E');
 t=t.replace(/(\d|\)|PI|E)\s*(?=[a-zA-Z(])/g,'$1*');
 if(!/^[\d+\-*/().\s]*$/.test(t.replace(/\b(asin|acos|atan|sin|cos|tan|log|ln|sqrt|PI|E)\b/g,'')))throw 0;
 const r=x=>deg?x*Math.PI/180:x,d=x=>deg?x*180/Math.PI:x;
 let v=new Function('sin','cos','tan','asin','acos','atan','log','ln','sqrt','PI','E','return ('+t+')')(
  x=>Math.sin(r(x)),x=>Math.cos(r(x)),x=>Math.tan(r(x)),x=>d(Math.asin(x)),x=>d(Math.acos(x)),x=>d(Math.atan(x)),Math.log10,Math.log,Math.sqrt,Math.PI,Math.E);
 if(typeof v!=='number'||!isFinite(v))throw 0;if(Math.abs(v)<1e-12)v=0;return +v.toPrecision(12)}
function showCalc(){$('#ex').textContent=ex;let o='';try{if(ex)o=String(evalEx(ex))}catch(e){o=''}$('#out').textContent=o||(ex?'…':'0');
 $('#tape').innerHTML=hs.slice(-6).map((h,i)=>`<button data-h="${hs.length>6?hs.length-6+i:i}">${h[1]}</button>`).join('')}
$('#keys').onclick=e=>{const k=e.target.dataset.k;if(!k)return;hap();
 if(k==='C')ex='';else if(k==='⌫')ex=ex.replace(/(sin|cos|tan|log|ln|sqrt)\($|.$/,'');
 else if(k==='Deg'){deg=!deg;e.target.textContent=deg?'Deg':'Rad'}
 else if(k==='='){try{const v=evalEx(ex);hs.push([ex,String(v)]);lastRes=ex+' = '+v;ex=String(v)}catch(err){$('#out').textContent='Check input';return}}
 else ex+=FN.includes(k)?(k==='√'?'√(':k+'('):k;
 showCalc()};
$('#tape').onclick=e=>{const i=e.target.dataset.h;if(i!=null){ex+=hs[i][1];showCalc()}};
/* converter */
const U={Length:{m:1,km:1e3,cm:.01,mm:.001,in:.0254,ft:.3048,yd:.9144,mi:1609.344},
Mass:{kg:1,g:.001,mg:1e-6,lb:.45359237,oz:.028349523},
Area:{'m²':1,'cm²':1e-4,'km²':1e6,ha:1e4,'ft²':.09290304,acre:4046.8564},
Volume:{L:1,mL:.001,'m³':1e3,gal:3.785411784,'fl oz':.0295735296,cup:.2365882365},
Time:{s:1,min:60,h:3600,day:86400,week:604800},
Speed:{'m/s':1,'km/h':1/3.6,mph:.44704,kn:.514444},
Pressure:{Pa:1,kPa:1e3,bar:1e5,atm:101325,mmHg:133.322,psi:6894.757},
Energy:{J:1,kJ:1e3,cal:4.184,kcal:4184,Wh:3600,eV:1.602176634e-19},
Force:{N:1,kN:1e3,kgf:9.80665,lbf:4.448222},
Temp:{'°C':0,'°F':0,K:0}};
let cat='Length',lastConv='',uFrom='m',uTo='km';
function fillUnits(){const ks=Object.keys(U[cat]);if(!ks.includes(uFrom))uFrom=ks[0];if(!ks.includes(uTo)||ks.length<2)uTo=ks[1]||ks[0];
 $('#from').textContent=uFrom;$('#to').textContent=uTo;
 $('#cats').innerHTML=Object.keys(U).map(c=>`<button data-cat="${c}" aria-pressed="${c===cat}">${c}</button>`).join('');convert()}
function convert(){const v=parseFloat($('#cval').value),f=uFrom,t=uTo;
 if(isNaN(v)){$('#cres').textContent='—';lastConv='';return}
 let r;if(cat==='Temp'){const c=f==='°C'?v:f==='°F'?(v-32)*5/9:v-273.15;r=t==='°C'?c:t==='°F'?c*9/5+32:c+273.15}
 else r=v*U[cat][f]/U[cat][t];
 r=+r.toPrecision(8);const s=r.toString().includes('e')?r.toExponential(4):r.toLocaleString('en',{maximumFractionDigits:8});
 $('#cres').textContent=s;lastConv=v+' '+f+' = '+s+' '+t}
$('#cats').onclick=e=>{if(e.target.dataset.cat){cat=e.target.dataset.cat;fillUnits()}};
$('#cval').oninput=convert;
$('#swap').onclick=()=>{const a=uFrom;uFrom=uTo;uTo=a;fillUnits()};
/* unit picker popover */
let uWhich='from';
function unitList(){const cur=uWhich==='from'?uFrom:uTo;let h='';
 for(const c in U){h+=`<div class="ugroup">${c}</div>`;
  for(const u in U[c]){const on=c===cat&&u===cur;h+=`<button class="uopt" data-uu="${u}" data-uc="${c}" aria-pressed="${on}"><span>${u}</span>${on?svg('check'):''}</button>`}}
 return h}
function closeUpop(){const p=$('#upop');p.classList.remove('open');clearTimeout(p._t);p._t=setTimeout(()=>{if(!p.classList.contains('open'))p.hidden=true},220)}
function openUpop(which){const p=$('#upop'),btn=$('#'+which);uWhich=which;p.innerHTML=unitList();p.hidden=false;
 p.style.visibility='hidden';p.classList.add('open');
 const w=p.offsetWidth,h=p.offsetHeight,r=btn.getBoundingClientRect();
 p.style.left=clamp(r.right-w,8,innerWidth-w-8)+'px';
 p.style.top=clamp(r.top-h-10,10,innerHeight-h-10)+'px';
 const s=p.querySelector('.uopt[aria-pressed="true"]');
 if(s)p.scrollTop=Math.max(0,s.offsetTop-p.clientHeight/2+s.offsetHeight/2);
 p.style.setProperty('--ox','85%');p.style.visibility='';}
document.addEventListener('click',e=>{
 const ub=e.target.closest('.ubtn');if(ub){e.stopPropagation();const open=$('#upop').classList.contains('open')&&uWhich===ub.id;closeUpop();if(!open)openUpop(ub.id);return}
 const o=e.target.closest('#upop .uopt');if(o){const u=o.dataset.uu,c=o.dataset.uc;if(c!==cat){cat=c}if(uWhich==='from')uFrom=u;else uTo=u;
  if(uFrom===uTo&&Object.keys(U[cat]).length>1){if(uWhich==='from')uTo=Object.keys(U[cat]).find(x=>x!==uFrom);else uFrom=Object.keys(U[cat]).find(x=>x!==uTo)}
  hap();closeUpop();fillUnits();sync();return}});
/* export */
const HIDE_FROM_EXPORT=['cv','selbar','upop','zoom','dock','toast','topbar','omrside','savewarn'];
function itemTo(g,it){
 if(it.t==='x'){g.globalAlpha=1;g.fillStyle=col(it.c);g.font=FONT;g.fillText(it.s,it.x,it.y);return}
 const p=it.p;g.globalAlpha=it.a;g.lineWidth=it.w;g.lineCap=g.lineJoin='round';g.strokeStyle=col(it.c);
 if(p.length<4){g.beginPath();g.arc(p[0],p[1],Math.max(it.w/2,.6),0,6.2832);g.fillStyle=col(it.c);g.fill();return}
 g.beginPath();g.moveTo(p[0],p[1]);
 for(let i=2;i<p.length-2;i+=2)g.quadraticCurveTo(p[i],p[i+1],(p[i]+p[i+2])/2,(p[i+1]+p[i+3])/2);
 g.lineTo(p[p.length-2],p[p.length-1]);g.stroke()}
function paintDom(g,root){
 const walk=el=>{
  const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||HIDE_FROM_EXPORT.includes(el.id)||el.tagName==='CANVAS'||el.tagName==='svg'||el.tagName==='SVG')return;
  const r=el.getBoundingClientRect();
  if(r.width>1&&r.height>1){const bg=cs.backgroundColor;
   if(bg&&bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent'){const m=bg.match(/[\d.]+/g);const a=m&&m.length>3?+m[3]:1;
    if(a>0){g.save();g.globalAlpha=a;g.fillStyle='rgb('+m.slice(0,3).join(',')+')';
     const rad=Math.min(parseFloat(cs.borderTopLeftRadius)||0,r.width/2,r.height/2);
     g.beginPath();g.roundRect?g.roundRect(r.left,r.top,r.width,r.height,rad):g.rect(r.left,r.top,r.width,r.height);g.fill();g.restore()}}
   if(cs.borderTopWidth&&parseFloat(cs.borderTopWidth)>0&&cs.borderTopStyle!=='none'){g.save();g.globalAlpha=1;g.strokeStyle='rgba(255,255,255,.14)';g.lineWidth=parseFloat(cs.borderTopWidth)||1;g.strokeRect(r.left,r.top,r.width,r.height);g.restore()}}
  for(const n of el.childNodes){
   if(n.nodeType===3){const t=n.textContent.replace(/\s+/g,' ').trim();if(!t)continue;
    const rg=document.createRange();rg.selectNodeContents(n);const b=rg.getBoundingClientRect();if(b.width<1)continue;
    g.save();g.globalAlpha=1;g.fillStyle=cs.color;g.font=cs.fontStyle+' '+(cs.fontWeight==='normal'?'400':cs.fontWeight)+' '+parseFloat(cs.fontSize)+'px '+(cs.fontFamily||'system-ui');
    g.textAlign='left';g.textBaseline='alphabetic';g.fillText(t,b.left,b.top+parseFloat(cs.fontSize)*.92,b.width+2);g.restore()}
   else if(n.nodeType===1)walk(n)}};
 walk(root)}
function exportPng(){
 const s=2,c2=document.createElement('canvas');c2.width=Math.max(1,Math.round(W*s));c2.height=Math.max(1,Math.round(H*s));
 const g=c2.getContext('2d');g.setTransform(s,0,0,s,0,0);g.fillStyle='#000';g.fillRect(0,0,W,H);
 g.setTransform(s*view.z,0,0,s*view.z,view.x*s,view.y*s);items.forEach(it=>itemTo(g,it));
 g.setTransform(s,0,0,s,0,0);paintDom(g,document.getElementById('stage'));
 let url='';try{url=c2.toDataURL('image/png')}catch(e){toast('Could not export');return}
 const name='TerraPage-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.png';
 if(window.CanvasDesk&&CanvasDesk.savePng){try{CanvasDesk.savePng(url,name)}catch(e){toast('Could not save')}}
 else{const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();toast('PNG saved')}
 window.__lastPng=url}
function exportDone(msg){toast(msg||'Saved to Pictures')}
/* scribble to erase: counts how often the stroke comes back over the same spot */
function isScribble(p){
 const n=p.length/2;if(n<12)return false;
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,L=0;
 for(let i=0;i<n;i++){const x=p[2*i],y=p[2*i+1];x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  if(i)L+=Math.hypot(x-p[2*i-2],y-p[2*i-1])}
 const d=Math.hypot(x1-x0,y1-y0)||1;
 if(L/d<1.5)return false;
 const cs=20/view.z,step=6/view.z,gap=3;
 const xs=[p[0]],ys=[p[1]];let carry=0;
 for(let i=1;i<n;i++){
  const ax=p[2*i-2],ay=p[2*i-1],bx=p[2*i],by=p[2*i+1],seg=Math.hypot(bx-ax,by-ay);
  if(seg<1e-9)continue;
  let dd=step-carry;
  while(dd<=seg){const t=dd/seg;xs.push(ax+(bx-ax)*t);ys.push(ay+(by-ay)*t);dd+=step}
  carry=seg-(dd-step)}
 let maxp=0;const seen=new Map(),cnt=new Map();
 for(let i=0;i<xs.length;i++){
  const k=Math.floor(xs[i]/cs)+','+Math.floor(ys[i]/cs),prev=seen.get(k);
  if(prev!=null&&i>prev+gap){const v=(cnt.get(k)||0)+1;cnt.set(k,v);if(v>maxp)maxp=v}
  seen.set(k,i)}
 const need=Math.min(4,Math.max(1,5-Math.round(sens())));
 return maxp>=need}
function scribbleHits(p){
 const R=(sens()*22)/view.z,out=new Set(),xs=[],ys=[];
 for(let i=0;i<p.length;i+=2){xs.push(p[i]);ys.push(p[i+1])}
 const step=Math.max(1,Math.floor(xs.length/140));
 for(const it of items){
  if(it.t==='x'){const b=bounds([it]);
   for(let k=0;k<xs.length;k+=step){if(xs[k]>b.x0-R&&xs[k]<b.x1+R&&ys[k]>b.y0-R&&ys[k]<b.y1+R){out.add(it);break}}
   continue}
  const rr=R+it.w/2;let got=false;
  for(let i=0;i<it.p.length&&!got;i+=2)for(let k=0;k<xs.length;k+=step){if(Math.hypot(it.p[i]-xs[k],it.p[i+1]-ys[k])<rr){out.add(it);got=true;break}}}
 return out}
/* toolbar: it folds away while you draw and only comes back when you tap the handle */
const dockCss=document.createElement('style');
dockCss.textContent=`#dock{touch-action:none;user-select:none;-webkit-user-select:none}
.pop .srow{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px 2px 2px;font-size:13.5px;white-space:normal;line-height:1.25}
.pop .srow small{color:var(--mute);font-size:11.5px}
.pop .tgl{width:50px;height:30px;border-radius:999px;background:rgba(255,255,255,.18);position:relative;flex:none;transition:background .2s}
.pop .tgl i{position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .2s}
.pop .tgl[aria-pressed=true]{background:var(--accent)}
.pop .tgl[aria-pressed=true] i{transform:translateX(20px)}
.pop .sensrow .desc{margin-top:6px}
#topbar{position:absolute;top:10px;right:12px;display:flex;gap:8px;z-index:46}
#topbar .tbtn{width:46px;height:46px;border-radius:23px;display:grid;place-items:center;color:var(--ink);background:var(--panel);border:.5px solid var(--line);box-shadow:0 6px 20px rgba(0,0,0,.45);-webkit-backdrop-filter:blur(24px) saturate(1.6);backdrop-filter:blur(24px) saturate(1.6);transition:transform .18s var(--spring),filter .15s}
#topbar .tbtn:active{transform:scale(.92);filter:brightness(1.5)}
#dock.away{visibility:hidden;pointer-events:none}
#dock.moved{transform:none!important}
#dock.lift{filter:brightness(1.22)}
#zoom button[aria-pressed=true]{background:rgba(255,255,255,.16);color:#fff}
`;
document.head.appendChild(dockCss);
/* answer sheet and export live at the top right now, round and out of the toolbar */
dock.querySelectorAll('[data-act=omr],[data-act=export],[data-act=conv]').forEach(n=>n.remove());
const seps=[...dock.querySelectorAll('.sep')];if(seps.length){const last=seps[seps.length-1];if(!last.nextElementSibling)last.remove();else{seps[seps.length-1].remove()}}
const topbar=document.createElement('div');
topbar.id='topbar';
topbar.innerHTML='<button class="tbtn" data-act="omr" aria-label="Answer sheet" title="Answer sheet"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="2.8" width="15" height="18.4" rx="3.6"/><path d="M8.2 9.4h7.6"/><path d="M8.2 13h7.6"/><path d="M8.2 17h4.4"/></svg></button><button class="tbtn" data-act="export" aria-label="Export as PNG" title="Export as PNG"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.2 3.8h6v6"/><path d="M20.2 3.8l-8.6 8.6"/><path d="M18 14.2v4.6a2.2 2.2 0 01-2.2 2.2H5.8a2.2 2.2 0 01-2.2-2.2V7.8A2.2 2.2 0 015.8 5.6h4.6"/></svg></button><button class="tbtn" data-act="clear" aria-label="Clear canvas" title="Clear canvas"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h15"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l1 12.2h9l1-12.2"/><path d="M10 11v5"/><path d="M14 11v5"/></svg></button>';
$('#stage').appendChild(topbar);
/* the answer sheet takes the right side, the canvas stays visible and dimmed on the left */
const omrSideCss=document.createElement('style');
omrSideCss.textContent=`#omr{left:auto!important;right:0!important;top:0!important;bottom:0!important;width:58%!important;background:rgba(16,16,18,.94)!important;border-left:.5px solid var(--line);box-shadow:-20px 0 60px rgba(0,0,0,.7)}
#omrside{position:fixed;left:0;top:0;right:42%;bottom:0;z-index:69;display:none;background:rgba(0,0,0,.42);-webkit-backdrop-filter:blur(9px) saturate(.75);backdrop-filter:blur(9px) saturate(.75);opacity:0;transition:opacity .22s}
#omrside.on{display:block;opacity:1}
@media (max-width:560px){#omr{width:60%!important}#omrside{right:40%}}
`;
document.head.appendChild(omrSideCss);
const omrSide=document.createElement('div');
omrSide.id='omrside';
$('#stage').appendChild(omrSide);
const omrEl=$('#omr');
const omrWatch=new MutationObserver(()=>omrSide.classList.toggle('on',!omrEl.hidden));
omrWatch.observe(omrEl,{attributes:true,attributeFilter:['hidden']});
omrSide.classList.toggle('on',!omrEl.hidden);
/* Floating toolbar drag fix */
let dockSt=null,noClick=0;
const stage=$('#stage');
function placeDock(x,y,store=true){
 const w=dock.offsetWidth;
 const h=dock.offsetHeight;
 x=clamp(x,6,stage.clientWidth-w-6);
 y=clamp(y,6,stage.clientHeight-h-6);
 dock.classList.add('moved');
 dock.style.left=x+'px';
 dock.style.top=y+'px';
 dock.style.right='auto';
 dock.style.bottom='auto';
 dock.style.transform='none';
 if(store){
  TPStore.write('deskDock',JSON.stringify({x,y}));
 }
}
try{
 const p=TPStore.sanitizeDock(JSON.parse(TPStore.read('deskDock','null')));
 if(p){
  requestAnimationFrame(()=>placeDock(p.x,p.y,false));
 }
}catch(e){}
dock.style.touchAction='none';
dock.addEventListener('pointerdown',e=>{
 if(e.target.closest('.pop'))return;
 const r=dock.getBoundingClientRect();
 const sr=stage.getBoundingClientRect();
 dockSt={
  id:e.pointerId,
  x:e.clientX,
  y:e.clientY,
  l:r.left-sr.left,
  t:r.top-sr.top,
  on:false,
  armed:false,
  moved:false,
  timer:0
 };
 dock.setPointerCapture(e.pointerId);
 const st=dockSt;
 st.timer=setTimeout(()=>{
  if(dockSt!==st||st.moved)return;
  st.armed=true;
  hap();
  dock.classList.add('lift');
 },380);
});
dock.addEventListener('contextmenu',e=>{if(e.target.closest('#dock'))e.preventDefault()});
dock.addEventListener('pointermove',e=>{
 if(!dockSt||e.pointerId!==dockSt.id)return;
 const dx=e.clientX-dockSt.x;
 const dy=e.clientY-dockSt.y;
 if(!dockSt.armed){
  if(Math.hypot(dx,dy)>10){dockSt.moved=true;clearTimeout(dockSt.timer)}
  return;
 }
 e.preventDefault();
 dockSt.on=true;
 placeDock(dockSt.l+dx,dockSt.t+dy,false);
},{passive:false});
function finishDock(e){
 if(!dockSt||e.pointerId!==dockSt.id)return;
 clearTimeout(dockSt.timer);
 dock.classList.remove('lift');
 if(dockSt.on){
  const r=dock.getBoundingClientRect();
  const sr=stage.getBoundingClientRect();
  placeDock(r.left-sr.left,r.top-sr.top,true);
  noClick=Date.now()+400;
  hap();
 }
 dockSt=null;
}
dock.addEventListener('pointerup',finishDock);
dock.addEventListener('pointercancel',finishDock);
document.addEventListener('click',e=>{
 if(noClick&&Date.now()<noClick){
  e.preventDefault();
  e.stopPropagation();
  noClick=0;
 }
},true);
let dockIdle=0;
function dockIdleCancel(){if(dockIdle){clearTimeout(dockIdle);dockIdle=0}}
cv.addEventListener('pointerdown',dockIdleCancel);
const upPlain=up;
up=function(e){
 if(S.erase.scribble&&tool==='pen'&&cur&&isScribble(cur.p)){
  const gone=scribbleHits(cur.p);
  cur=null;pts.delete(e.pointerId);if(pts.size<2)pinch=null;pan=null;drag=null;lassoPts=null;erasing=null;
  if(!pts.size){dockIdleCancel();dock.classList.add('away')}
  if(gone.size){commit(items.filter(it=>!gone.has(it)));hap();toast(gone.size===1?'Stroke scribbled away':gone.size+' strokes scribbled away','Undo',undo)}
  draw();return}
 upPlain(e);
 dockIdleCancel();
 if(!pts.size&&!pinch){
  dock.classList.add('away');
  dockIdle=setTimeout(()=>{dockIdle=0;if(pts.size)return;dock.classList.remove('away')},500);
 }
};
cv.onpointerup=up;
cv.onpointercancel=e=>{if(cur)cur=null;if(lassoPts)lassoPts=null;if(erasing)erasing=null;draw();up(e)};
/* ignore touches that start in the phone's bottom gesture area (home, back), so the swipe does not draw */
const downPlain=cv.onpointerdown,GESTURE_BAND=48;
cv.onpointerdown=e=>{
 if(e.pointerType!=='mouse'&&e.clientY>R.top+H-GESTURE_BAND)return;
 downPlain(e)};
/* lasso tests: check the whole stroke line, not just its stored points, so sparse fast strokes still get caught */
inside=function(it,p){
 if(it.t==='x'){const b=itemBounds(it);return pip((b.x0+b.x1)/2,(b.y0+b.y1)/2,p)}
 const q=densify(it.p,Math.max(3/view.z,1));let n=0,t=0;
 for(let i=0;i<q.length;i+=2){t++;if(pip(q[i],q[i+1],p))n++}
 return t>0&&n/t>=.5};
/* init */
document.querySelectorAll('[data-ic]').forEach(b=>b.innerHTML=svg(b.dataset.ic));
const KT={pen:'Pen (P)',mark:'Highlighter (H)',erase:'Eraser (E)',sel:'Select (V)'};
document.querySelectorAll('[aria-label]').forEach(b=>{b.title=KT[b.dataset.tool]||b.getAttribute('aria-label')});
try{items=TPStore.loadItems()}catch(e){items=[]}
buildPops();addEventListener('resize',fit);fit();if(items.length&&!contentVisible())revealContent();showCalc();fillUnits();sync();
$('#calc').style.cssText+=`left:${Math.max(12,W-340)}px;top:64px`;
/* a quick tap makes a stroke with one point, and canvas does not stroke a zero-length path, so draw it as a dot */
const drawStroke=drawItem;
drawItem=function(it){
 if(it.t==='s'&&it.p.length<4){cx.globalAlpha=it.a;cx.beginPath();cx.arc(it.p[0],it.p[1],Math.max(it.w/2,.6),0,6.2832);cx.fillStyle=col(it.c);cx.fill();return}
 drawStroke(it)};

/* === TerraPage v0.3 drawing engine fix: fast strokes, palm rejection, fast eraser, stable toolbar === */
{
let owner=null,ownerPen=false,raf=0,snap=null,sg=null,eraseQ=[],lastErase=null,eraseRaf=0;
const origDown=cv.onpointerdown,origMove=cv.onpointermove,origUp=cv.onpointerup,origCancel=cv.onpointercancel;
const showDock=()=>{dockIdleCancel();dock.classList.remove('away')};
const hideDock=()=>{dockIdleCancel();dock.classList.add('away')};
const drawTool=()=>tool==='pen'||tool==='mark';
const inBand=e=>e.pointerType!=='mouse'&&e.clientY>R.top+H-GESTURE_BAND;
function takeSnap(){
 if(!snap){snap=document.createElement('canvas');sg=snap.getContext('2d')}
 snap.width=cv.width;snap.height=cv.height;
 const keep=cur;cur=null;draw();cur=keep;
 sg.setTransform(1,0,0,1,0,0);sg.globalAlpha=1;sg.drawImage(cv,0,0)}
function paintLive(){raf=0;if(!cur||!snap)return;
 cx.setTransform(1,0,0,1,0,0);cx.globalAlpha=1;cx.clearRect(0,0,cv.width,cv.height);cx.drawImage(snap,0,0);
 cx.setTransform(dpr*view.z,0,0,dpr*view.z,view.x*dpr,view.y*dpr);drawItem(cur);cx.globalAlpha=1}
function queueLive(){if(!raf)raf=requestAnimationFrame(paintLive)}
function queueErase(x,y){eraseQ.push(x,y);if(!eraseRaf)eraseRaf=requestAnimationFrame(flushErase)}
function eraseDot(x,y){
 const r=S.erase.w/2/view.z,pix=S.erase.mode==='pixel',out=[];let ch=false;
 for(const it of items){
  const b=itemBounds(it);
  if(x<b.x0-r||x>b.x1+r||y<b.y0-r||y>b.y1+r){out.push(it);continue}
  if(!touches(it,x,y,r)){out.push(it);continue}
  ch=true;if(!pix||it.t==='x')continue;
  const p=densify(it.p,Math.max(r/2,1)),rr=r+it.w/2;let run=[];
  for(let i=0;i<p.length;i+=2){if(Math.hypot(p[i]-x,p[i+1]-y)<rr){if(run.length)out.push({...it,p:run});run=[]}else run.push(p[i],p[i+1])}
  if(run.length)out.push({...it,p:run})}
 if(ch)items=out;return ch}
function flushErase(){eraseRaf=0;if(!eraseQ.length)return;
 let ch=false;const step=Math.max(1,S.erase.w/2/view.z*.6);
 for(let i=0;i<eraseQ.length;i+=2){const x=eraseQ[i],y=eraseQ[i+1];
  if(lastErase){const dx=x-lastErase[0],dy=y-lastErase[1],d=Math.hypot(dx,dy),n=Math.max(1,Math.ceil(d/step));
   for(let k=1;k<=n;k++){if(eraseDot(lastErase[0]+dx*k/n,lastErase[1]+dy*k/n))ch=true}}
  else if(eraseDot(x,y))ch=true;
  lastErase=[x,y]}
 eraseQ.length=0;
 if(ch)draw()}
eraseAt=function(x,y){queueErase(x,y)};
cv.onpointerdown=e=>{
 if(owner!==null||erasing)return;
 if(drawTool()&&!pinch&&!(e.pointerType==='touch'&&penSeen)){
  if(inBand(e))return;
  R=cv.getBoundingClientRect();
  if(e.pointerType==='pen')penSeen=true;
  closePops();hideDock();cv.setPointerCapture(e.pointerId);
  owner=e.pointerId;ownerPen=e.pointerType==='pen';
  const[x,y]=toW(...P(e)),s=S[tool];
  cur={t:'s',p:[+x.toFixed(2),+y.toFixed(2)],c:s.c,w:s.w,a:s.a};
  takeSnap();queueLive();return}
 origDown(e);
 if(tool==='erase'){lastErase=null;eraseQ.length=0;showDock()}};
cv.onpointermove=e=>{
 if(owner!==null){
  if(e.pointerId!==owner)return;
  const l=e.getCoalescedEvents?e.getCoalescedEvents():[];(l.length?l:[e]).forEach(ev=>{const[x,y]=toW(...P(ev));cur.p.push(+x.toFixed(2),+y.toFixed(2))});
  queueLive();return}
 if(erasing){
  const l=e.getCoalescedEvents?e.getCoalescedEvents():[];(l.length?l:[e]).forEach(ev=>{const[x,y]=toW(...P(ev));queueErase(x,y)});
  return}
 origMove(e)};
function finish(e,cancelled){
 if(owner===e.pointerId){
  owner=null;
  if(raf){cancelAnimationFrame(raf);raf=0}
  if(S.erase.scribble&&tool==='pen'&&cur&&!cancelled&&isScribble(cur.p)){
   const gone=scribbleHits(cur.p);cur=null;snap=null;
   if(gone.size){commit(items.filter(it=>!gone.has(it)));hap();toast(gone.size===1?'Stroke scribbled away':gone.size+' strokes scribbled away','Undo',undo)}
   else draw();
   showDock();return}
  if(cur&&!cancelled){const[x,y]=toW(...P(e));cur.p.push(+x.toFixed(2),+y.toFixed(2))}
  const s=cur;cur=null;snap=null;
  if(s&&!cancelled)commit([...items,s]);else draw();
  showDock();return}
 if(owner!==null)return;
 if(erasing){if(eraseRaf){cancelAnimationFrame(eraseRaf);eraseRaf=0}flushErase();eraseQ.length=0;lastErase=null}
 origUp(e);
 if(tool==='erase')showDock()}
cv.onpointerup=e=>finish(e,false);
cv.onpointercancel=e=>finish(e,true);
const allLifted=e=>{if(e.touches&&e.touches.length)return;if(owner!==null)return;if(tool!=='erase'&&erasing)return;if(tool==='erase'||(!cur&&!erasing))showDock()};
addEventListener('touchend',allLifted,true);
addEventListener('touchcancel',allLifted,true);
const resetEngine=()=>{owner=null;ownerPen=false;if(raf){cancelAnimationFrame(raf);raf=0}if(eraseRaf){cancelAnimationFrame(eraseRaf);eraseRaf=0}snap=null;eraseQ.length=0;lastErase=null};
addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')resetEngine()});
addEventListener('pagehide',resetEngine);
}
