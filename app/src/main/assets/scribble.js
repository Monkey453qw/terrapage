/* scribble to erase: pen draws as usual; a back and forth scrub over strokes wipes them on lift */
(function(){
 const MIN_TURNS=3, RATIO=3.2, MIN_PTS=10;
 function isScribble(p){
  if(p.length<MIN_PTS)return false;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,L=0;
  for(let i=0;i<p.length;i+=2){
   x0=Math.min(x0,p[i]);x1=Math.max(x1,p[i]);y0=Math.min(y0,p[i+1]);y1=Math.max(y1,p[i+1]);
   if(i>=2)L+=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1])}
  const d=Math.hypot(x1-x0,y1-y0)||1;
  if(L/d<RATIO)return false;
  let turns=0,prev=0,scratch=3/view.z;
  for(let i=2;i<p.length;i+=2){const dx=p[i]-p[i-2];if(Math.abs(dx)>scratch){const s=dx>0?1:-1;if(prev&&s!==prev)turns++;prev=s}}
  return turns>=MIN_TURNS}
 function hits(p){
  const R=((S.erase.sens||2)*22)/view.z,out=new Set(),xs=[],ys=[];
  for(let i=0;i<p.length;i+=2){xs.push(p[i]);ys.push(p[i+1])}
  const step=Math.max(1,Math.floor(xs.length/140));
  for(const it of items){
   if(it.t==='x'){const b=bounds([it]);
    for(let k=0;k<xs.length;k+=step){if(xs[k]>b.x0-R&&xs[k]<b.x1+R&&ys[k]>b.y0-R&&ys[k]<b.y1+R){out.add(it);break}}
    continue}
   const rr=R+it.w/2;let got=false;
   for(let i=0;i<it.p.length&&!got;i+=2)for(let k=0;k<xs.length;k+=step){if(Math.hypot(it.p[i]-xs[k],it.p[i+1]-ys[k])<rr){out.add(it);got=true;break}}}
  return out}
 const upBase=up;
 up=function(e){
  if(S.erase.scribble&&tool==='pen'&&cur&&isScribble(cur.p)){
   const p=cur.p.slice(),gone=hits(p);
   cur=null;pts.delete(e.pointerId);if(pts.size<2)pinch=null;pan=null;erasing=null;drag=null;lassoPts=null;
   if(!pts.size)dockShow(false);
   if(gone.size){commit(items.filter(it=>!gone.has(it)));hap();toast(gone.size===1?'Stroke scribbled away':gone.size+' strokes scribbled away','Undo',undo)}
   draw();return}
  upBase(e)};
cv.onpointerup=cv.onpointercancel=up})();
