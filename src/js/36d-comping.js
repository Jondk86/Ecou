/* Comping (board/spec-comping.md, basic part): the passes of a loop recording are takes; you choose the best part of each.
   c.comp = [{a,k}, ...] sorted by a: a = seconds in take time (comp[0].a = 0), k = index into c.takes. Part i runs from comp[i].a to comp[i+1].a.
   While a comp is active c.buf is a rendered buffer that is NOT in c.takes; the takes themselves are never changed.
   Each switch point gets a 10 ms equal-power crossfade centred on it; every other sample is copied bit-exact from its take.
   Saved projects store the takes + c.comp only; the comp buffer is rebuilt on load (dawSerialize/dawLoad). */
var COMP={xf:0.010,minPart:0.02,au:null,busy:null,why:{},pk:{},drag:null};
function compOn(c){return !!(c&&c.type==='aud'&&c.comp&&c.comp.length&&c.takes&&c.takes.length>1);}
function compTakeLen(c){var n=Infinity;c.takes.forEach(function(id){var b=abuf[id];if(b)n=Math.min(n,b.duration);});return n===Infinity?0:n;}
function compKAt(P,t){var k=P[0].k;for(var i=0;i<P.length;i++)if(P[i].a<=t+1e-9)k=P[i].k;return k;}
function compUsed(id,skip){return daw.clips.some(function(x){return x!==skip&&x.type==='aud'&&(x.buf===id||(x.takes&&x.takes.indexOf(id)>=0)||(x.vt&&(x.vt.src===id||x.vt.out===id)));});}
/* sorted, inside the take, no part shorter than 20 ms (a later point wins), neighbours with the same take merged */
function compNorm(c,len){var s=c.comp.filter(function(p){return p&&p.k>=0&&p.k<c.takes.length;}).map(function(p){return {a:Math.max(0,Math.min(len,+p.a||0)),k:p.k};});
  s.sort(function(x,y){return x.a-y.a;});var out=[];
  s.forEach(function(p){if(p.a>=len-COMP.minPart)return;if(out.length&&p.a-out[out.length-1].a<COMP.minPart){if(out.length===1)out[0].k=p.k;else out[out.length-1]={a:out[out.length-1].a,k:p.k};}else out.push(p);});
  if(!out.length)out=[{a:0,k:0}];out[0].a=0;var m=[out[0]];for(var i=1;i<out.length;i++)if(out[i].k!==m[m.length-1].k)m.push(out[i]);
  c.comp=m;}
function compRender(c){var T=c.takes.map(function(id){return abuf[id];});if(!T.length||T.some(function(b){return !b;}))return null;
  var sr=T[0].sampleRate,n=Infinity,nch=1;T.forEach(function(b){n=Math.min(n,b.length);nch=Math.max(nch,b.numberOfChannels);});
  var out=ctx.createBuffer(nch,n,sr),P=c.comp,X=Math.max(2,Math.round(COMP.xf*sr)),h=X>>1;
  function chOf(b,ch){return b.getChannelData(Math.min(ch,b.numberOfChannels-1));}
  for(var ch=0;ch<nch;ch++){var d=out.getChannelData(ch),i;
    for(i=0;i<P.length;i++){var i0=Math.round(P[i].a*sr),i1=i+1<P.length?Math.round(P[i+1].a*sr):n;if(i1>i0)d.set(chOf(T[P[i].k],ch).subarray(i0,i1),i0);}
    for(i=1;i<P.length;i++){var p=Math.round(P[i].a*sr),sa=chOf(T[P[i-1].k],ch),sb=chOf(T[P[i].k],ch),j0=Math.max(0,p-h),j1=Math.min(n,p-h+X);
      for(var j=j0;j<j1;j++){var th=(j-(p-h)+0.5)/X*Math.PI/2;d[j]=sa[j]*Math.cos(th)+sb[j]*Math.sin(th);}}}
  return out;}
function compDrop(c){var old=c.buf;delete c.comp;if(old&&c.takes.indexOf(old)<0&&!compUsed(old,c))delete abuf[old];}
/* rebuild the comp buffer; one part only = that take as it is */
function compApply(c){if(!c.takes||c.takes.length<2||!c.comp)return;compNorm(c,compTakeLen(c));
  if(c.comp.length===1){var k=c.comp[0].k;compDrop(c);c.buf=c.takes[k];dawNeed=true;return;}
  var b=compRender(c);if(!b)return;var old=c.buf;c.buf=abufAdd(b);if(old&&old!==c.buf&&c.takes.indexOf(old)<0&&!compUsed(old,c))delete abuf[old];dawNeed=true;}
/* take k plays from a to b (seconds in take time) */
function compSet(c,k,a,b){var len=compTakeLen(c);a=Math.max(0,a);b=Math.min(len,b);if(b-a<COMP.minPart)return false;
  var P=c.comp?c.comp.slice():[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}],kb=compKAt(P,b);
  var np=P.filter(function(p){return p.a<a-1e-9||p.a>b+1e-9;});np.push({a:a,k:k});if(b<len-COMP.minPart)np.push({a:b,k:kb});
  c.comp=np;compApply(c);return true;}
function compWhole(c,k){if(c.comp)compDrop(c);c.buf=c.takes[k];dawNeed=true;}
function compActiveK(c){return c.comp?null:c.takes.indexOf(c.buf);}
/* ---------- Pick for me: per bar (per beat when the loop is shorter than 1.5 bars) the take that is most in time, cleanest in pitch, not clipped, not missing ---------- */
function compParts(c){var len=compTakeLen(c),bar=16*stepDur(),seg=len<bar*1.5?4*stepDur():bar,a=[];for(var t=0;t<len-1e-6;t+=seg)a.push(t);
  if(a.length>1&&len-a[a.length-1]<seg*0.4)a.pop();return a.map(function(x,i){return {a:x,b:i+1<a.length?a[i+1]:len};});}
function compFeat(b,a0,a1){var sr=b.sampleRate,d=b.getChannelData(0),i0=Math.max(0,Math.round(a0*sr)),i1=Math.min(d.length,Math.round(a1*sr)),hop=Math.round(sr*0.005),env=[],e2=0,clip=0,i,j;
  for(i=i0;i<i1;i++){var v=d[i];e2+=v*v;if(v>=0.999||v<=-0.999)clip++;}
  for(i=i0;i+hop<=i1;i+=hop){var s=0;for(j=i;j<i+hop;j++)s+=d[j]*d[j];env.push(Math.sqrt(s/hop));}
  var W=4096,step=Math.max(0.06,(a1-a0)/12),pc=[];
  for(var t=a0;t+W/sr<=a1+1e-9;t+=step){var k0=Math.round(t*sr);if(k0+W>d.length)break;var r=detectPitchEx(d.subarray(k0,k0+W),sr);pc.push(r&&r.hz>0&&r.conf>0.5?1200*Math.log(r.hz/440)/Math.LN2:null);}
  return {rms:Math.sqrt(e2/Math.max(1,i1-i0)),clip:clip,env:env,pc:pc};}
function compMed(a){var s=a.filter(function(x){return x!=null&&isFinite(x);}).sort(function(x,y){return x-y;});if(!s.length)return null;var m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;}
function compLag(env,ref){var n=Math.min(env.length,ref.length),L=12,best=0,bv=-Infinity,ma=0,mb=0,i;if(n<L*3)return 0;
  for(i=0;i<n;i++){ma+=env[i];mb+=ref[i];}ma/=n;mb/=n;
  for(var l=-L;l<=L;l++){var s=0;for(i=Math.max(0,-l);i<n&&i+l<n;i++)s+=(env[i+l]-ma)*(ref[i]-mb);if(s>bv){bv=s;best=l;}}return best*5;}
function compScore(F){var N=F.length,meds=[],rmsMed=compMed(F.map(function(f){return f.rms;}))||0,out=[];
  F.forEach(function(f,k){var others=F.filter(function(_,j){return j!==k;}),ref=[];
    for(var i=0;i<f.env.length;i++)ref.push(compMed(others.map(function(o){return o.env[i];}))||0);
    var lag=N>1?compLag(f.env,ref):0,dv=[];
    f.pc.forEach(function(cv,i){if(cv==null)return;var all=F.map(function(o){return o.pc[i];}).filter(function(x){return x!=null;}),d;
      if(all.length>=3){var m=compMed(all);d=Math.abs(cv-m);d=Math.min(d,Math.abs(d-1200));}else{var r=((cv%100)+100)%100;d=Math.min(r,100-r);}dv.push(d);});
    var pd=compMed(dv)||0,miss=rmsMed>1e-4&&f.rms<0.3*rmsMed,cl=f.clip>3;
    out.push({lag:lag,pd:pd,miss:miss,cl:cl,parts:{time:Math.abs(lag)/8,pitch:pd/10,clip:cl?5:0,miss:miss?10:0}});});
  out.forEach(function(o){o.s=o.parts.time+o.parts.pitch+o.parts.clip+o.parts.miss;});return out;}
function compWhy(S,w){var win=S[w],best=null,bv=0.5;['time','pitch','clip','miss'].forEach(function(key){var m=compMed(S.filter(function(_,j){return j!==w;}).map(function(o){return o.parts[key];}))||0,adv=m-win.parts[key];if(adv>bv){bv=adv;best=key;}});
  return best==='time'?'more in time':best==='pitch'?'cleanest pitch':best==='clip'?'not clipped':best==='miss'?'the others are too quiet here':'all takes close · newest kept';}
function compAuto(c,prog,fin){var T=c.takes.map(function(id){return abuf[id];});if(T.some(function(b){return !b;}))return fin(false);
  var parts=compParts(c),jobs=[],F=parts.map(function(){return [];}),tok={};COMP.busy=tok;
  parts.forEach(function(p,pi){T.forEach(function(b,k){jobs.push([pi,k]);});});
  var ji=0;(function next(){if(COMP.busy!==tok)return;var t0=performance.now();
    while(ji<jobs.length&&performance.now()-t0<30){var jb=jobs[ji++],p=parts[jb[0]];F[jb[0]][jb[1]]=compFeat(T[jb[1]],p.a,p.b);}
    if(prog)prog(ji/jobs.length);if(ji<jobs.length){setTimeout(next,0);return;}
    COMP.busy=null;var P=[],why=[];
    parts.forEach(function(p,pi){var S=compScore(F[pi]),w=T.length-1;for(var k=T.length-1;k>=0;k--)if(S[k].s<S[w].s-1e-9)w=k;P.push({a:p.a,k:w});why.push({a:p.a,b:p.b,k:w,r:compWhy(S,w)});});
    c.comp=P;compApply(c);COMP.why[c.id]=why;fin(true);})();}
/* ---------- listening ---------- */
function compListenStop(){var a=COMP.au;COMP.au=null;if(a){try{a.src.stop();}catch(e){}try{a.g.disconnect();}catch(e){}}var b=$('#cmpPlay');if(b)b.textContent='▶ Listen';}
function compListen(c,id){var was=COMP.au&&COMP.au.id===id;compListenStop();if(was)return;var b=abuf[id];if(!b||!ctx)return;
  var src=ctx.createBufferSource(),g=ctx.createGain(),tr=tracks[c.ti],off=Math.min(c.off||0,Math.max(0,b.duration-0.05)),dur=Math.min(c.dur||b.duration,b.duration-off);src.buffer=b;g.gain.value=dbg(c.gain||0);
  src.connect(g);g.connect(tr&&tr.n?tr.n.in:ctx.destination);src.start(ctx.currentTime+0.02,off,dur);COMP.au={src:src,g:g,id:id};
  src.onended=function(){if(COMP.au&&COMP.au.src===src)compListenStop();};var pb=$('#cmpPlay');if(pb&&id===c.buf)pb.textContent='■ Stop';}
/* ---------- the take stack (clip panel) ---------- */
var CMPROW=38,CMPL=78;
function compInspRow(c){if(!c.takes||c.takes.length<2)return '';var N=c.takes.length,k=compActiveK(c),lock=!!c.vt;
  return '<div class="cmp" id="cmpBox"><div class="row"><span class="kicker">Takes</span><span class="mu" id="cmpSt">'+(c.comp?'Comp of '+N+' takes':'Take '+(k+1)+' / '+N)+'</span></div>'+
    '<canvas id="cmpCv" style="display:block;width:100%;height:'+(N*CMPROW)+'px;touch-action:pan-y;border-radius:10px;background:rgba(255,255,255,.03)" aria-label="Takes, newest on top. Swipe over the best part of a take to use it; tap a take name to use all of it; tap ▶ to hear one take alone."></canvas>'+
    '<p class="note" id="cmpWhy" style="margin:6px 0 0">'+(lock?'Edit vocal tuning is on for this clip. Remove the tuning to change the comp.':compWhyText(c)||'Swipe over the best part of a take. Tap a take name to use all of it, ▶ to hear it alone.')+'</p>'+
    '<div class="btn3"><button class="btn" id="cmpAuto"'+(lock?' disabled':'')+'>Pick for me</button><button class="btn" id="cmpPlay">▶ Listen</button><button class="btn" id="cmpFlat"'+(c.comp&&!lock?'':' disabled')+'>Make one clip</button></div>'+
    '<button class="btn" id="cmpKeep"'+(lock?' disabled':'')+'>Delete unused takes</button></div>';}
function compWhyText(c){var w=COMP.why[c.id];if(!w||!c.comp)return '';var bar=16*stepDur();
  return 'Picked: '+w.map(function(x){var s=bar>0?Math.floor(x.a/bar+1e-6)+1:1;return (w.length>1&&x.b-x.a<bar*0.9?'beat '+(Math.floor(x.a/(4*stepDur())+1e-6)+1):'bar '+s)+' take '+(x.k+1)+' ('+x.r+')';}).join(' · ');}
function compPeaks(id,W){var key=id+'|'+W;if(COMP.pk[key])return COMP.pk[key];var b=abuf[id];if(!b)return null;var d=b.getChannelData(0),n=d.length,mn=new Float32Array(W),mx=new Float32Array(W);
  for(var x=0;x<W;x++){var i0=Math.floor(x*n/W),i1=Math.max(i0+1,Math.floor((x+1)*n/W)),lo=0,hi=0;for(var i=i0;i<i1;i+=4){var v=d[i];if(v<lo)lo=v;if(v>hi)hi=v;}mn[x]=lo;mx[x]=hi;}
  var r={mn:mn,mx:mx};COMP.pk[key]=r;var ks=Object.keys(COMP.pk);if(ks.length>64)delete COMP.pk[ks[0]];return r;}
function compDraw(c){var cv=$('#cmpCv');if(!cv)return;var dpr=window.devicePixelRatio||1,W=cv.clientWidth,H=cv.clientHeight;if(!W)return;
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  var N=c.takes.length,len=compTakeLen(c)||1,ww=W-CMPL-4,col=DAWCOL[c.ti%DAWCOL.length],P=c.comp,ak=compActiveK(c),bar=16*stepDur(),D=COMP.drag;
  for(var r=0;r<N;r++){var k=N-1-r,y=r*CMPROW,pk=compPeaks(c.takes[k],Math.max(1,Math.round(ww))),mid=y+CMPROW/2,amp=CMPROW/2-5;
    g.fillStyle=r%2?'rgba(255,255,255,.025)':'rgba(255,255,255,.05)';g.fillRect(0,y,W,CMPROW);
    g.fillStyle=(COMP.au&&COMP.au.id===c.takes[k])?col:'rgba(255,255,255,.75)';g.font='600 12px Inter, system-ui, sans-serif';g.textBaseline='middle';g.fillText((COMP.au&&COMP.au.id===c.takes[k]?'■':'▶'),8,mid);
    g.fillStyle=ak===k?col:'rgba(255,255,255,.85)';g.fillText('Take '+(k+1),28,mid);
    g.strokeStyle='rgba(255,255,255,.08)';g.lineWidth=1;if(bar>0)for(var t=bar;t<len;t+=bar){var bx=CMPL+Math.round(t/len*ww)+0.5;g.beginPath();g.moveTo(bx,y+3);g.lineTo(bx,y+CMPROW-3);g.stroke();}
    if(!pk)continue;
    for(var x=0;x<pk.mn.length;x++){var tt=x/pk.mn.length*len,on=P?compKAt(P,tt)===k:ak===k;
      if(D&&D.k===k){var a=Math.min(D.t0,D.t1),b=Math.max(D.t0,D.t1);if(tt>=a&&tt<=b)on=true;}
      g.fillStyle=on?col:'rgba(255,255,255,.22)';var y0=mid-pk.mx[x]*amp,y1=mid-pk.mn[x]*amp;g.fillRect(CMPL+x,y0,1,Math.max(1,y1-y0));}}
  if(P){g.strokeStyle='rgba(255,255,255,.55)';P.forEach(function(p,i){if(!i)return;var x=CMPL+Math.round(p.a/len*ww)+0.5;g.beginPath();g.moveTo(x,0);g.lineTo(x,H);g.stroke();});}}
function compBind(c,done){var cv=$('#cmpCv');if(!cv)return;compDraw(c);var lock=!!c.vt;
  function hit(e){var r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,N=c.takes.length,row=Math.max(0,Math.min(N-1,Math.floor(y/CMPROW)));return {x:x,k:N-1-row,t:Math.max(0,Math.min(1,(x-CMPL)/(r.width-CMPL-4)))*compTakeLen(c)};}
  cv.addEventListener('pointerdown',function(e){var h=hit(e);
    if(h.x<CMPL){if(h.x<24){compListen(c,c.takes[h.k]);compDraw(c);return;}if(lock)return;compListenStop();compWhole(c,h.k);delete COMP.why[c.id];done();return;}
    if(lock){toast('Remove the Edit vocal tuning first, then change the comp.',2200);return;}
    COMP.drag={k:h.k,t0:h.t,t1:h.t,x0:h.x,x1:h.x,id:e.pointerId};try{cv.setPointerCapture(e.pointerId);}catch(_){}compDraw(c);});
  cv.addEventListener('pointermove',function(e){var D=COMP.drag;if(!D||D.id!==e.pointerId)return;var h=hit(e);D.t1=h.t;D.x1=h.x;compDraw(c);});
  function up(e){var D=COMP.drag;if(!D||D.id!==e.pointerId)return;COMP.drag=null;if(e.type==='pointercancel'){compDraw(c);return;}
    var sd=stepDur(),a,b;if(Math.abs(D.x1-D.x0)<8){var part=compParts(c).filter(function(p){return D.t0>=p.a&&D.t0<p.b;})[0];if(!part){compDraw(c);return;}a=part.a;b=part.b;}
    else{a=Math.round(Math.min(D.t0,D.t1)/sd)*sd;b=Math.round(Math.max(D.t0,D.t1)/sd)*sd;if(b-a<sd)b=a+sd;}
    compListenStop();if(compSet(c,D.k,a,b)){delete COMP.why[c.id];done();}else compDraw(c);}
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  $('#cmpPlay').addEventListener('click',function(){compListen(c,c.buf);compDraw(c);});
  $('#cmpAuto').addEventListener('click',function(){var bt=$('#cmpAuto');if(COMP.busy)return;compListenStop();bt.disabled=true;
    compAuto(c,function(f){if(bt)bt.textContent='Listening… '+Math.round(f*100)+' %';},function(ok){if(!ok){toast('A take is missing, so Ecou cannot compare them.',2000);}done();if(ok)toast('Comp ready — listen, then swipe to change any part.',2200);});});
  $('#cmpFlat').addEventListener('click',function(){if(!c.comp)return;compListenStop();delete c.comp;c.takes.push(c.buf);delete COMP.why[c.id];done();toast('The comp is now Take '+c.takes.length+'. The other takes stay until you delete them.',2600);});
  $('#cmpKeep').addEventListener('click',function(){compListenStop();var keep;
    if(c.comp){var used=[];c.comp.forEach(function(p){if(used.indexOf(p.k)<0)used.push(p.k);});used.sort(function(x,y){return x-y;});keep=used.map(function(k){return c.takes[k];});c.comp.forEach(function(p){p.k=used.indexOf(p.k);});c.takes=keep;if(keep.length===1){compDrop(c);c.buf=keep[0];}else compApply(c);}
    else{if(c.takes.indexOf(c.buf)<0)return;c.takes=[c.buf];}
    done();toast('Unused takes deleted (Undo brings them back).',1800);});}
