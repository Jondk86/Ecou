/* Comping (board/spec-comping.md): the passes of a loop recording are takes; you choose the best part of each.
   c.comp = [{a,k[,g,sl,xf,sh,st]}, ...] sorted by a: a = seconds in take time (comp[0].a = 0), k = index into c.takes. Part i runs from comp[i].a to comp[i+1].a.
     Pro fields per part: g = gain dB (±12), sl = slip s (±0.05; the part plays take time t-sl, so +sl = later), st = stars 1–3 for the part,
     xf = crossfade ms at the part's start (0–200, default 10), sh = 'lin' | equal power (default).
   c.tst = stars per take (c.st is the clip's stretch settings) (1–3, default 2), c.hide1 = hide 1★ takes, c.cvs = {A,B} saved comps + c.cv = the active one, c.lk = id of a linked clip (same cuts).
   While a comp is active c.buf is a rendered buffer that is NOT in c.takes; the takes themselves are never changed.
   Each switch point gets a crossfade centred on it; every other sample of a part with no gain and no slip is copied bit-exact from its take.
   Saved projects store the takes + c.comp only; the comp buffer is rebuilt on load (dawSerialize/dawLoad). */
var COMP={xf:0.010,minPart:0.02,au:null,busy:null,why:{},pk:{},on:{},drag:null,sel:null,cands:null};
function compOn(c){return !!(c&&c.type==='aud'&&c.comp&&c.comp.length&&c.takes&&c.takes.length>1);}
function compPro(){return document.body.classList.contains('is-pro');}
function compTakeLen(c){var n=Infinity;c.takes.forEach(function(id){var b=abuf[id];if(b)n=Math.min(n,b.duration);});return n===Infinity?0:n;}
function compPartIdx(P,t){var k=0;for(var i=0;i<P.length;i++)if(P[i].a<=t+1e-9)k=i;return k;}
function compKAt(P,t){return P[compPartIdx(P,t)].k;}
function compClone(p){var o={};for(var k in p)if(Object.prototype.hasOwnProperty.call(p,k))o[k]=p[k];return o;}
function compSame(x,y){return x.k===y.k&&(x.g||0)===(y.g||0)&&(x.sl||0)===(y.sl||0);}
function compUsed(id,skip){return daw.clips.some(function(x){return x!==skip&&x.type==='aud'&&(x.buf===id||(x.takes&&x.takes.indexOf(id)>=0)||(x.vt&&(x.vt.src===id||x.vt.out===id)));});}
/* sorted, inside the take, no part shorter than 20 ms (a later point wins), neighbours with the same take, gain and slip merged */
function compNorm(c,len){var s=c.comp.filter(function(p){return p&&p.k>=0&&p.k<c.takes.length;}).map(function(p){var o=compClone(p);o.a=Math.max(0,Math.min(len,+p.a||0));return o;});
  s.sort(function(x,y){return x.a-y.a;});var out=[];
  s.forEach(function(p){if(p.a>=len-COMP.minPart)return;if(out.length&&p.a-out[out.length-1].a<COMP.minPart){p.a=out[out.length-1].a;out[out.length-1]=p;}else out.push(p);});
  if(!out.length)out=[{a:0,k:0}];out[0].a=0;var m=[out[0]];for(var i=1;i<out.length;i++)if(!compSame(out[i],m[m.length-1]))m.push(out[i]);
  c.comp=m;}
function compRender(c){var T=c.takes.map(function(id){return abuf[id];});if(!T.length||T.some(function(b){return !b;}))return null;
  var sr=T[0].sampleRate,n=Infinity,nch=1;T.forEach(function(b){n=Math.min(n,b.length);nch=Math.max(nch,b.numberOfChannels);});
  var out=ctx.createBuffer(nch,n,sr),P=c.comp,st=P.map(function(p){return Math.round(p.a*sr);});st.push(n);
  function src(p,ch){var b=T[p.k];return {d:b.getChannelData(Math.min(ch,b.numberOfChannels-1)),o:Math.round((p.sl||0)*sr),g:p.g?Math.pow(10,p.g/20):1};}
  function at(S,j){var x=j-S.o;return x>=0&&x<S.d.length?S.d[x]*S.g:0;}
  for(var ch=0;ch<nch;ch++){var d=out.getChannelData(ch),i,j;
    for(i=0;i<P.length;i++){var S=src(P[i],ch),i0=st[i],i1=st[i+1];if(i1<=i0)continue;
      if(S.o===0&&S.g===1)d.set(S.d.subarray(i0,i1),i0);else for(j=i0;j<i1;j++)d[j]=at(S,j);}
    for(i=1;i<P.length;i++){var X=Math.round(Math.max(0,Math.min(200,P[i].xf==null?COMP.xf*1000:P[i].xf))/1000*sr);
      X=Math.min(X,st[i]-st[i-1],st[i+1]-st[i]);if(X<2)continue;var p=st[i],h=X>>1,A=src(P[i-1],ch),B=src(P[i],ch),lin=P[i].sh==='lin',j0=Math.max(0,p-h),j1=Math.min(n,p-h+X);
      for(j=j0;j<j1;j++){var u=(j-(p-h)+0.5)/X,wa=lin?1-u:Math.cos(u*Math.PI/2),wb=lin?u:Math.sin(u*Math.PI/2);d[j]=at(A,j)*wa+at(B,j)*wb;}}}
  return out;}
function compDrop(c){var old=c.buf;delete c.comp;if(old&&c.takes.indexOf(old)<0&&!compUsed(old,c))delete abuf[old];}
/* rebuild the comp buffer; one plain part = that take as it is. Linked clips get the same cuts; while the song plays the clip swaps in place */
function compApply(c,noSync){if(!c.takes||c.takes.length<2||!c.comp)return;compNorm(c,compTakeLen(c));
  var P=c.comp;if(P.length===1&&!P[0].g&&!P[0].sl){var k=P[0].k;compDrop(c);c.buf=c.takes[k];}
  else{var b=compRender(c);if(!b)return;var old=c.buf;c.buf=abufAdd(b);if(old&&old!==c.buf&&c.takes.indexOf(old)<0&&!compUsed(old,c))delete abuf[old];}
  dawNeed=true;if(!noSync)compSync(c);compHot(c);}
/* take k plays from a to b (seconds in take time); ex = Pro fields of the new part */
function compSet(c,k,a,b,ex){var len=compTakeLen(c);a=Math.max(0,a);b=Math.min(len,b);if(b-a<COMP.minPart)return false;
  var P=c.comp?c.comp.slice():[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}],tail=compClone(P[compPartIdx(P,b)]);tail.a=b;delete tail.xf;delete tail.sh;
  var np=P.filter(function(p){return p.a<a-1e-9||p.a>b+1e-9;}),nw={a:a,k:k};if(ex)for(var q in ex)nw[q]=ex[q];np.push(nw);if(b<len-COMP.minPart)np.push(tail);
  c.comp=np;compApply(c);return true;}
function compWhole(c,k){if(c.comp)compDrop(c);c.buf=c.takes[k];dawNeed=true;var o=compLinked(c);if(o&&o.takes[k]){if(o.comp)compDrop(o);o.buf=o.takes[k];}compHot(c);}
function compActiveK(c){return c.comp?null:c.takes.indexOf(c.buf);}
/* ---------- linked comping (Pro): two clips recorded together (same start, length and number of takes) share their cuts ---------- */
function compLinked(c){var o=c.lk!=null?clipById(c.lk):null;return o&&o.type==='aud'&&o.takes&&o.takes.length===c.takes.length?o:null;}
function compLinkable(c){return daw.clips.filter(function(o){return o!==c&&o.type==='aud'&&o.ti!==c.ti&&o.takes&&o.takes.length===c.takes.length&&Math.abs(o.s-c.s)<1e-6&&Math.abs(compTakeLen(o)-compTakeLen(c))<0.01;});}
function compSync(c){var o=compLinked(c);if(!o)return;
  if(!c.comp){if(o.comp)compDrop(o);var k=c.takes.indexOf(c.buf);if(k>=0)o.buf=o.takes[k];compHot(o);return;}
  var og=o.comp||[];o.comp=c.comp.map(function(p){var q={a:p.a,k:p.k};['sl','xf','sh'].forEach(function(f){if(p[f]!=null)q[f]=p[f];});var old=og.length?og[compPartIdx(og,p.a)]:null;if(old&&old.g&&old.k===p.k)q.g=old.g;return q;});
  compApply(o,true);}
/* ---------- hot swap: a comp edit while the song plays is heard at once (10 ms crossfade from the old buffer) ---------- */
function compHot(c){if(!ctx||offlineRender||!seq||!seq.on||seq.mode!=='arrange'||!arr.srcs)return;var T=ctx.currentTime+0.03,old=arr.srcs.filter(function(r){return r.cid===c.id&&r.end>T;});
  var a=arr.anchors,k=a.length-1;while(k>0&&a[k].t>T)k--;var g=a[k].g+(T-a[k].t)/tmSd(a[k].g);if(g<c.s||g>=clipEnd(c))return;
  old.forEach(function(r){try{r.g.gain.cancelScheduledValues(T);r.g.gain.setValueAtTime(r.g.gain.value,T);r.g.gain.linearRampToValueAtTime(0,T+0.01);r.src.stop(T+0.03);}catch(e){}r.end=T;});
  var n0=arr.srcs.length;startAudioClip(c,T,(g-c.s)*stepDur());var r=arr.srcs[arr.srcs.length-1];
  if(arr.srcs.length>n0&&r&&r.cid===c.id){var gv=dbg(c.gain||0);try{r.g.gain.cancelScheduledValues(T);r.g.gain.setValueAtTime(0,T);r.g.gain.linearRampToValueAtTime(gv,T+0.01);var fo=Math.max(0.003,c.fo||0);if(r.end-fo>T+0.01)r.g.gain.setValueAtTime(gv,r.end-fo);r.g.gain.linearRampToValueAtTime(0,r.end);}catch(e){}}}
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
function compScore(F){var N=F.length,rmsMed=compMed(F.map(function(f){return f.rms;}))||0,out=[];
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
function compStar(c,k){return c.tst&&c.tst[k]?c.tst[k]:2;}
function compAuto(c,prog,fin){var T=c.takes.map(function(id){return abuf[id];});if(T.some(function(b){return !b;}))return fin(false);
  var parts=compParts(c),jobs=[],F=parts.map(function(){return [];}),tok={};COMP.busy=tok;
  parts.forEach(function(p,pi){T.forEach(function(b,k){jobs.push([pi,k]);});});
  var ji=0;(function next(){if(COMP.busy!==tok)return;var t0=performance.now();
    while(ji<jobs.length&&performance.now()-t0<30){var jb=jobs[ji++],p=parts[jb[0]];F[jb[0]][jb[1]]=compFeat(T[jb[1]],p.a,p.b);}
    if(prog)prog(ji/jobs.length);if(ji<jobs.length){setTimeout(next,0);return;}
    COMP.busy=null;var P=[],why=[],ok=T.map(function(_,k){return !(c.hide1&&compStar(c,k)===1);});if(!ok.some(Boolean))ok=ok.map(function(){return true;});
    parts.forEach(function(p,pi){var S=compScore(F[pi]);S.forEach(function(o,k){o.s-=(compStar(c,k)-2)*0.6;});var w=-1;for(var k=T.length-1;k>=0;k--)if(ok[k]&&(w<0||S[k].s<S[w].s-1e-9))w=k;P.push({a:p.a,k:w});why.push({a:p.a,b:p.b,k:w,r:compWhy(S,w)});});
    c.comp=P;compApply(c);COMP.why[c.id]=why;fin(true);})();}
/* ---------- notes: onsets (attack = energy jumps ≥ 6 dB above the last 30 ms), cached per buffer ---------- */
function compOnsets(id){if(COMP.on[id])return COMP.on[id];var b=abuf[id];if(!b)return [];var sr=b.sampleRate,d=b.getChannelData(0),hop=Math.round(sr*0.005),E=[],mx=-200,i,j;
  for(i=0;i+hop<=d.length;i+=hop){var s=0;for(j=i;j<i+hop;j++)s+=d[j]*d[j];var db=10*Math.log10(s/hop+1e-12);E.push(db);if(db>mx)mx=db;}
  var out=[],last=-1e9;for(i=6;i<E.length;i++){var mn=Infinity;for(j=i-6;j<i;j++)mn=Math.min(mn,E[j]);
    if(E[i]-mn>=6&&E[i]>mx-40&&(i-last)*0.005>=0.08){var f=i;while(f>i-6&&E[f-1]>mn+3)f--;var t=f*hop;
      /* sample-accurate: first sample around the frame above 10 % of the next 20 ms peak and clearly above what rang before (the previous note's tail) */
      var pk=0,pre=0,q0=Math.max(0,t-hop);for(j=t;j<Math.min(d.length,t+Math.round(sr*0.02));j++)pk=Math.max(pk,Math.abs(d[j]));for(j=Math.max(0,q0-Math.round(sr*0.01));j<q0;j++)pre=Math.max(pre,Math.abs(d[j]));
      var th=Math.max(pk*0.1,Math.min(pk*0.6,pre*1.5));for(j=q0;j<Math.min(d.length,t+hop*2);j++)if(Math.abs(d[j])>th){t=j;break;}
      out.push(t/sr);last=i;}}
  COMP.on[id]=out;var ks=Object.keys(COMP.on);if(ks.length>48)delete COMP.on[ks[0]];return out;}
function compNoteCents(id,t0,t1){var b=abuf[id];if(!b)return null;var sr=b.sampleRate,d=b.getChannelData(0),W=4096,a=Math.round((t0+0.03)*sr);if(a+W>d.length||(t1-t0)<0.15)W=2048;if(a+W>d.length)return null;
  var r=detectPitchEx(d.subarray(a,a+W),sr);return r&&r.hz>0?1200*Math.log(r.hz/440)/Math.LN2:null;}
function compRms(id,t0,t1){var b=abuf[id];if(!b)return 0;var sr=b.sampleRate,d=b.getChannelData(0),i0=Math.max(0,Math.round(t0*sr)),i1=Math.min(d.length,Math.round(t1*sr)),s=0;for(var i=i0;i<i1;i++)s+=d[i]*d[i];return Math.sqrt(s/Math.max(1,i1-i0));}
/* the note under time t in the comp: [on, end) between two attacks */
function compNoteAt(c,t){var on=compOnsets(c.buf),len=compTakeLen(c),a=null,b=len;for(var i=0;i<on.length;i++){if(on[i]<=t+0.02)a=on[i];else{b=on[i];break;}}return a==null?null:{on:a,end:b};}
/* the same note in the takes: the attack nearest the comp note (±150 ms), with its pitch (cents off the nearest semitone) and level */
function compCands(c,nt){var len=compTakeLen(c),P=c.comp||[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}],cur=P[compPartIdx(P,nt.on)],out=[];
  c.takes.forEach(function(id,k){var on=compOnsets(id),best=null;on.forEach(function(x){if(Math.abs(x-nt.on)<=0.15&&(best==null||Math.abs(x-nt.on)<Math.abs(best-nt.on)))best=x;});if(best==null)return;
    var nx=len;for(var i=0;i<on.length;i++)if(on[i]>best+0.02){nx=on[i];break;}
    var cents=compNoteCents(id,best,nx),dev=null;if(cents!=null){var r=((cents%100)+100)%100;dev=r>50?r-100:r;}
    out.push({k:k,on:best,end:nx,dev:dev,cur:k===cur.k&&!cur.sl,rms:compRms(id,best,Math.min(nx,best+(nt.end-nt.on)))});});
  return {nt:nt,list:out};}
/* put take k's note where the comp note is: cut just before both attacks, slip the take so the attacks line up, match the level */
function compReplace(c,cd,nt){var sl=nt.on-cd.on,lvc=compRms(c.buf,nt.on,nt.end),lvk=cd.rms,g=lvk>1e-6&&lvc>1e-6?Math.max(-12,Math.min(12,20*Math.log10(lvc/lvk))):0;
  if(Math.abs(g)<0.1)g=0;var a=Math.max(0,nt.on-0.008),b=Math.max(a+COMP.minPart,nt.end-0.008),ex={xf:6};if(Math.abs(sl)>0.00002)ex.sl=Math.round(sl*sr0(c))/sr0(c);if(g)ex.g=Math.round(g*10)/10;
  var ok=compSet(c,cd.k,a,b,ex);if(ok&&c.comp){var i=compPartIdx(c.comp,b+1e-6);if(c.comp[i]&&Math.abs(c.comp[i].a-b)<1e-6){c.comp[i].xf=6;compApply(c);}}return ok;}
function sr0(c){var b=abuf[c.takes[0]];return b?b.sampleRate:48000;}
/* ---------- listening ---------- */
function compListenStop(){var a=COMP.au;COMP.au=null;if(a){try{a.src.stop();}catch(e){}try{a.g.disconnect();}catch(e){}}var b=$('#cmpPlay');if(b)b.textContent='▶ Listen';}
function compListen(c,id,t0,t1){var was=COMP.au&&COMP.au.id===id&&t0==null;compListenStop();if(was)return;var b=abuf[id];if(!b||!ctx)return;
  var src=ctx.createBufferSource(),g=ctx.createGain(),tr=tracks[c.ti],off=t0!=null?Math.max(0,t0):Math.min(c.off||0,Math.max(0,b.duration-0.05)),dur=t0!=null?Math.max(0.05,t1-t0):Math.min(c.dur||b.duration,b.duration-off);src.buffer=b;g.gain.value=dbg(c.gain||0);
  src.connect(g);g.connect(tr&&tr.n?tr.n.in:ctx.destination);src.start(ctx.currentTime+0.02,off,dur);COMP.au={src:src,g:g,id:id};
  src.onended=function(){if(COMP.au&&COMP.au.src===src){compListenStop();compDraw(c);}};var pb=$('#cmpPlay');if(pb&&id===c.buf&&t0==null)pb.textContent='■ Stop';}
/* ---------- the take stack (clip panel). Pro adds a Comp row on top, movable cuts, part/cut settings, stars, Comp A/B, linked clips, export ---------- */
var CMPROW=38,CMPL=78;
function compRows(c){var r=[];if(compPro())r.push(-1);for(var k=c.takes.length-1;k>=0;k--){var used=compActiveK(c)===k||!!(c.comp&&c.comp.some(function(p){return p.k===k;}));if(!(compPro()&&c.hide1&&compStar(c,k)===1&&!used))r.push(k);}return r;}
function compInspRow(c){if(!c.takes||c.takes.length<2)return '';var N=c.takes.length,k=compActiveK(c),lock=!!c.vt,rows=compRows(c).length;if(COMP.sel&&COMP.sel.cid!==c.id)COMP.sel=null;
  return '<div class="cmp" id="cmpBox"><div class="row"><span class="kicker">Takes</span><span class="mu" id="cmpSt">'+(c.comp?'Comp of '+N+' takes':'Take '+(k+1)+' / '+N)+(c.cvs?' · Comp '+(c.cv||'A'):'')+'</span></div>'+
    '<canvas id="cmpCv" style="display:block;width:100%;height:'+(rows*CMPROW)+'px;touch-action:pan-y;border-radius:10px;background:rgba(255,255,255,.03)" aria-label="Takes, newest on top. Swipe over the best part of a take to use it; tap a take name to use all of it; tap ▶ to hear one take alone."></canvas>'+
    '<p class="note" id="cmpWhy" style="margin:6px 0 0">'+(lock?'Edit vocal tuning is on for this clip. Remove the tuning to change the comp.':compWhyText(c)||'Swipe over the best part of a take. Tap a take name to use all of it, ▶ to hear it alone.')+'</p>'+
    '<div class="btn3"><button class="btn" id="cmpAuto"'+(lock?' disabled':'')+'>Pick for me</button><button class="btn" id="cmpPlay">▶ Listen</button><button class="btn" id="cmpFlat"'+(c.comp&&!lock?'':' disabled')+'>Make one clip</button></div>'+
    '<button class="btn" id="cmpKeep"'+(lock?' disabled':'')+'>Delete unused takes</button>'+(lock?'':compProHtml(c))+'</div>';}
function compProHtml(c){var h='<div class="pro" id="cmpPro" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">';
  h+='<p class="note" style="margin:0">Pro: tap the Comp row to select a part or a note, drag a cut line to move it. Keys 1–9 pick the take at the playhead.</p>';
  h+=compSelHtml(c);
  h+='<div class="row"><span class="mu">Comp version</span><div class="seg" id="cmpAB" role="group" aria-label="Comp version"><button data-cv="A" aria-pressed="'+((c.cv||'A')==='A')+'" aria-label="Comp A">A</button><button data-cv="B" aria-pressed="'+(c.cv==='B')+'" aria-label="Comp B">B</button></div><button class="btn" id="cmpCopy" style="min-height:36px;font-size:13px">Copy to '+((c.cv||'A')==='A'?'B':'A')+'</button></div>';
  h+='<div class="row" style="flex-wrap:wrap;gap:6px;justify-content:flex-start"><span class="mu">Take stars</span>'+c.takes.map(function(_,k){var n=compStar(c,k);return '<button class="mv" data-cst="'+k+'" aria-label="Take '+(k+1)+', '+n+' of 3 stars. Tap to change." style="min-width:64px;width:auto;padding:0 8px">T'+(k+1)+' '+'★★★'.slice(0,n)+'<span style="opacity:.3">'+'★★★'.slice(n)+'</span></button>';}).join('')+'</div>';
  h+='<label class="chk" style="justify-content:space-between"><span>Hide 1★ takes</span><input type="checkbox" id="cmpHide"'+(c.hide1?' checked':'')+'></label>';
  var L=compLinkable(c),lk=compLinked(c);if(L.length||lk){h+='<label class="ctl"><span class="row"><span>Same cuts on</span></span><select id="cmpLk"><option value="">No other track</option>'+(lk&&L.indexOf(lk)<0?[lk]:[]).concat(L).map(function(o){return '<option value="'+o.id+'"'+(lk===o?' selected':'')+'>'+String(tracks[o.ti].name).replace(/</g,'&lt;')+'</option>';}).join('')+'</select></label>';}
  h+='<button class="btn" id="cmpExp">Export takes + comp (.zip)</button>';
  return h+'</div>';}
function compSelHtml(c){var S=COMP.sel,P=c.comp;if(!S||S.cid!==c.id)return '<div id="cmpSel"></div>';
  if(S.type==='bnd'&&P&&P[S.i]){var p=P[S.i],xf=p.xf==null?10:p.xf;
    return '<div id="cmpSel" class="card" style="padding:10px;display:flex;flex-direction:column;gap:6px"><div class="row"><strong>Cut at '+dec(p.a,3)+' s</strong><span class="mu">Take '+(P[S.i-1].k+1)+' → '+(p.k+1)+'</span></div>'+
      '<div class="row" style="gap:6px"><button class="mv" data-cn="-0.01" style="width:auto;padding:0 8px">−10 ms</button><button class="mv" data-cn="-0.001" style="width:auto;padding:0 8px">−1 ms</button><button class="mv" data-cn="0.001" style="width:auto;padding:0 8px">+1 ms</button><button class="mv" data-cn="0.01" style="width:auto;padding:0 8px">+10 ms</button></div>'+
      '<label class="ctl"><span class="row"><span>Crossfade</span><output id="cmpXfo">'+Math.round(xf)+' ms</output></span><input type="range" id="cmpXf" min="0" max="200" step="1" value="'+xf+'"></label>'+
      '<div class="row"><span class="mu">Shape</span><div class="seg" id="cmpSh"><button data-sh="eq" aria-pressed="'+(p.sh!=='lin')+'">Equal power</button><button data-sh="lin" aria-pressed="'+(p.sh==='lin')+'">Linear</button></div></div></div>';}
  if(S.type==='part'){var P2=P||[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}],i=Math.min(S.i,P2.length-1),q=P2[i],len=compTakeLen(c),e=i+1<P2.length?P2[i+1].a:len,nt=S.nt;
    var h='<div id="cmpSel" class="card" style="padding:10px;display:flex;flex-direction:column;gap:6px"><div class="row"><strong>Part '+(i+1)+' · Take '+(q.k+1)+'</strong><span class="mu">'+dec(q.a,2)+'–'+dec(e,2)+' s</span></div>'+
      '<label class="ctl"><span class="row"><span>Part gain</span><output id="cmpGo">'+dec(q.g||0,1)+' dB</output></span><input type="range" id="cmpG" min="-12" max="12" step="0.1" value="'+(q.g||0)+'"></label>'+
      '<label class="ctl"><span class="row"><span>Slip (move in time)</span><output id="cmpSlo">'+Math.round((q.sl||0)*1000)+' ms</output></span><input type="range" id="cmpSl" min="-50" max="50" step="1" value="'+Math.round((q.sl||0)*1000)+'"></label>'+
      '<div class="row"><span class="mu">Part stars</span><div class="seg" id="cmpPst">'+[1,2,3].map(function(n){return '<button data-pst="'+n+'" aria-pressed="'+((q.st||0)===n)+'">'+'★★★'.slice(0,n)+'</button>';}).join('')+'</div></div>';
    if(nt){h+='<div class="row"><strong>Note at '+dec(nt.on,2)+' s</strong><button class="btn" id="cmpRep" style="min-height:36px;font-size:13px">Replace this note…</button></div>';
      var C=COMP.cands;if(C&&C.cid===c.id&&Math.abs(C.nt.on-nt.on)<1e-6){h+=C.list.length?C.list.map(function(x){return '<div class="row" style="gap:6px"><span>Take '+(x.k+1)+(x.cur?' (now)':'')+'</span><span class="mu">'+(x.dev==null?'no pitch':Math.abs(x.dev)<15?'in tune':(x.dev>0?'+':'')+Math.round(x.dev)+' ct')+' · '+(x.on>=nt.on?'+':'')+Math.round((x.on-nt.on)*1000)+' ms</span><span class="row" style="gap:6px"><button class="mv" data-rpl="'+x.k+'" aria-label="Hear take '+(x.k+1)+'">▶</button><button class="btn" data-rpu="'+x.k+'" style="min-height:34px;font-size:13px"'+(x.cur?' disabled':'')+'>Use</button></span></div>';}).join(''):'<p class="note" style="margin:0">No other take has this note within 150 ms.</p>';}}
    return h+'</div>';}
  return '<div id="cmpSel"></div>';}
function compWhyText(c){var w=COMP.why[c.id];if(!w||!c.comp)return '';var bar=16*stepDur();
  return 'Picked: '+w.map(function(x){var s=bar>0?Math.floor(x.a/bar+1e-6)+1:1;return (w.length>1&&x.b-x.a<bar*0.9?'beat '+(Math.floor(x.a/(4*stepDur())+1e-6)+1):'bar '+s)+' take '+(x.k+1)+' ('+x.r+')';}).join(' · ');}
function compPeaks(id,W){var key=id+'|'+W;if(COMP.pk[key])return COMP.pk[key];var b=abuf[id];if(!b)return null;var d=b.getChannelData(0),n=d.length,mn=new Float32Array(W),mx=new Float32Array(W);
  for(var x=0;x<W;x++){var i0=Math.floor(x*n/W),i1=Math.max(i0+1,Math.floor((x+1)*n/W)),lo=0,hi=0;for(var i=i0;i<i1;i+=4){var v=d[i];if(v<lo)lo=v;if(v>hi)hi=v;}mn[x]=lo;mx[x]=hi;}
  var r={mn:mn,mx:mx};COMP.pk[key]=r;var ks=Object.keys(COMP.pk);if(ks.length>64)delete COMP.pk[ks[0]];return r;}
function compDraw(c){var cv=$('#cmpCv');if(!cv)return;var dpr=window.devicePixelRatio||1,W=cv.clientWidth,H=cv.clientHeight;if(!W)return;
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  var R=compRows(c),len=compTakeLen(c)||1,ww=W-CMPL-4,col=DAWCOL[c.ti%DAWCOL.length],P=c.comp,ak=compActiveK(c),bar=16*stepDur(),D=COMP.drag,S=COMP.sel&&COMP.sel.cid===c.id?COMP.sel:null;
  function X(t){return CMPL+t/len*ww;}
  for(var r=0;r<R.length;r++){var k=R[r],id=k<0?c.buf:c.takes[k],y=r*CMPROW,pk=compPeaks(id,Math.max(1,Math.round(ww))),mid=y+CMPROW/2,amp=CMPROW/2-5,play=COMP.au&&COMP.au.id===id;
    g.fillStyle=k<0?'rgba(255,255,255,.08)':r%2?'rgba(255,255,255,.025)':'rgba(255,255,255,.05)';g.fillRect(0,y,W,CMPROW);
    g.font='600 12px Inter, system-ui, sans-serif';g.textBaseline='middle';g.fillStyle=play?col:'rgba(255,255,255,.75)';g.fillText(play?'■':'▶',8,mid);
    g.fillStyle=k<0||ak===k?col:'rgba(255,255,255,.85)';g.fillText(k<0?'Comp':'Take '+(k+1)+(compPro()&&compStar(c,k)===3?' ★':''),28,mid);
    g.strokeStyle='rgba(255,255,255,.08)';g.lineWidth=1;if(bar>0)for(var t=bar;t<len;t+=bar){var bx=Math.round(X(t))+0.5;g.beginPath();g.moveTo(bx,y+3);g.lineTo(bx,y+CMPROW-3);g.stroke();}
    if(S&&S.type==='part'&&k<0){var Pp=P||[{a:0}],i0=Math.min(S.i,Pp.length-1),pa=Pp[i0].a,pb=i0+1<Pp.length?Pp[i0+1].a:len;g.fillStyle=hexA(col,0.16);g.fillRect(X(pa),y,X(pb)-X(pa),CMPROW);if(S.nt){g.fillStyle=hexA(col,0.35);g.fillRect(X(S.nt.on),y,Math.max(2,X(S.nt.end)-X(S.nt.on)),CMPROW);}}
    if(!pk)continue;
    for(var x=0;x<pk.mn.length;x++){var tt=x/pk.mn.length*len,on=k<0?true:P?P[compPartIdx(P,tt)].k===k:ak===k;
      if(D&&D.type==='swipe'&&D.k===k){var a=Math.min(D.t0,D.t1),b=Math.max(D.t0,D.t1);if(tt>=a&&tt<=b)on=true;}
      g.fillStyle=on?(k<0?'rgba(255,255,255,.8)':col):'rgba(255,255,255,.22)';var y0=mid-pk.mx[x]*amp,y1=mid-pk.mn[x]*amp;g.fillRect(CMPL+x,y0,1,Math.max(1,y1-y0));}
    if(k<0){g.fillStyle=hexA(col,0.9);compOnsets(c.buf).forEach(function(t){g.fillRect(Math.round(X(t)),y+CMPROW-5,2,4);});}}
  if(P){P.forEach(function(p,i){if(!i)return;var x=Math.round(X(p.a))+0.5,sel=S&&S.type==='bnd'&&S.i===i,xf=p.xf==null?10:p.xf;g.strokeStyle=sel?col:'rgba(255,255,255,.55)';g.lineWidth=sel?2:1;g.beginPath();g.moveTo(x,0);g.lineTo(x,H);g.stroke();
    if(compPro()&&xf>=15){var hw=(xf/1000)/len*ww/2;g.fillStyle=hexA(col,0.18);g.fillRect(x-hw,0,hw*2,H);}});g.lineWidth=1;}}
function compDone(c,done){delete COMP.why[c.id];done();}
function compBind(c,done){var cv=$('#cmpCv');if(!cv)return;compDraw(c);var lock=!!c.vt;
  function hit(e){var r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,R=compRows(c),row=Math.max(0,Math.min(R.length-1,Math.floor(y/CMPROW))),len=compTakeLen(c);return {x:x,k:R[row],t:Math.max(0,Math.min(1,(x-CMPL)/(r.width-CMPL-4)))*len,pxs:(r.width-CMPL-4)/len};}
  cv.addEventListener('pointerdown',function(e){var h=hit(e);
    if(h.x<CMPL){if(h.x<24){compListen(c,h.k<0?c.buf:c.takes[h.k]);compDraw(c);return;}if(lock||h.k<0)return;compListenStop();compWhole(c,h.k);COMP.sel=null;compDone(c,done);return;}
    if(lock){toast('Remove the Edit vocal tuning first, then change the comp.',2200);return;}
    if(compPro()&&c.comp){for(var i=1;i<c.comp.length;i++)if(Math.abs((c.comp[i].a-h.t)*h.pxs)<=9){COMP.drag={type:'bnd',i:i,id:e.pointerId,a0:c.comp[i].a,x0:h.x,moved:false};try{cv.setPointerCapture(e.pointerId);}catch(_){}return;}}
    if(h.k<0){COMP.drag={type:'comp',t0:h.t,x0:h.x,id:e.pointerId};return;}
    COMP.drag={type:'swipe',k:h.k,t0:h.t,t1:h.t,x0:h.x,x1:h.x,id:e.pointerId};try{cv.setPointerCapture(e.pointerId);}catch(_){}compDraw(c);});
  cv.addEventListener('pointermove',function(e){var D=COMP.drag;if(!D||D.id!==e.pointerId)return;var h=hit(e);
    if(D.type==='bnd'){if(Math.abs(h.x-D.x0)<3&&!D.moved)return;D.moved=true;var P=c.comp,lo=P[D.i-1].a+COMP.minPart,hi=(D.i+1<P.length?P[D.i+1].a:compTakeLen(c))-COMP.minPart;P[D.i].a=Math.max(lo,Math.min(hi,h.t));compDraw(c);return;}
    if(D.type==='swipe'){D.t1=h.t;D.x1=h.x;compDraw(c);}});
  function up(e){var D=COMP.drag;if(!D||D.id!==e.pointerId)return;COMP.drag=null;if(e.type==='pointercancel'){if(D.type==='bnd'&&c.comp)c.comp[D.i].a=D.a0;compDraw(c);return;}
    if(D.type==='bnd'){COMP.sel={cid:c.id,type:'bnd',i:D.i};if(D.moved){compListenStop();compApply(c);}compDone(c,done);return;}
    if(D.type==='comp'){var P=c.comp||[{a:0,k:0}],i=compPartIdx(P,D.t0),nt=compNoteAt(c,D.t0);COMP.sel={cid:c.id,type:'part',i:i,nt:nt&&nt.on>=P[i].a-0.01?nt:null};COMP.cands=null;renderInsp();return;}
    var sd=stepDur(),a,b;if(Math.abs(D.x1-D.x0)<8){var part=compParts(c).filter(function(p){return D.t0>=p.a&&D.t0<p.b;})[0];if(!part){compDraw(c);return;}a=part.a;b=part.b;}
    else{a=Math.round(Math.min(D.t0,D.t1)/sd)*sd;b=Math.round(Math.max(D.t0,D.t1)/sd)*sd;if(b-a<sd)b=a+sd;}
    compListenStop();COMP.sel=null;if(compSet(c,D.k,a,b))compDone(c,done);else compDraw(c);}
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  $('#cmpPlay').addEventListener('click',function(){compListen(c,c.buf);compDraw(c);});
  $('#cmpAuto').addEventListener('click',function(){var bt=$('#cmpAuto');if(COMP.busy)return;compListenStop();bt.disabled=true;COMP.sel=null;
    compAuto(c,function(f){if(bt)bt.textContent='Listening… '+Math.round(f*100)+' %';},function(ok){if(!ok){toast('A take is missing, so Ecou cannot compare them.',2000);}done();if(ok)toast('Comp ready — listen, then swipe to change any part.',2200);});});
  $('#cmpFlat').addEventListener('click',function(){if(!c.comp)return;compListenStop();delete c.comp;c.takes.push(c.buf);delete c.cvs;delete c.cv;COMP.sel=null;compDone(c,done);toast('The comp is now Take '+c.takes.length+'. The other takes stay until you delete them.',2600);});
  $('#cmpKeep').addEventListener('click',function(){compListenStop();var map;COMP.sel=null;
    if(c.comp){var used=[];c.comp.forEach(function(p){if(used.indexOf(p.k)<0)used.push(p.k);});used.sort(function(x,y){return x-y;});map=used;var keep=used.map(function(k){return c.takes[k];});c.comp.forEach(function(p){p.k=used.indexOf(p.k);});
      if(keep.length===1){var plain=c.comp.length===1&&!c.comp[0].g&&!c.comp[0].sl;delete c.comp;c.takes=plain?keep:[c.buf];c.buf=c.takes[0];}else{c.takes=keep;compApply(c,true);}}
    else{if(c.takes.indexOf(c.buf)<0)return;map=[c.takes.indexOf(c.buf)];c.takes=[c.buf];}
    if(c.tst)c.tst=map.map(function(k){return c.tst[k]||2;});delete c.cvs;delete c.cv;var o=compLinked(c);if(o&&o.lk===c.id)delete o.lk;delete c.lk;
    done();toast('Unused takes deleted (Undo brings them back).',1800);});
  if(!lock&&$('#cmpPro'))compBindPro(c,done);}
function compBindPro(c,done){var S=COMP.sel;
  $$('[data-cv]').forEach(function(b){b.addEventListener('click',function(){var to=b.getAttribute('data-cv'),cur=c.cv||'A';if(to===cur)return;compListenStop();c.cvs=c.cvs||{};
    c.cvs[cur]=c.comp?JSON.parse(JSON.stringify(c.comp)):[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}];c.cv=to;var nx=c.cvs[to]||c.cvs[cur];c.comp=JSON.parse(JSON.stringify(nx));COMP.sel=null;compApply(c);compDone(c,done);});});
  $('#cmpCopy').addEventListener('click',function(){var cur=c.cv||'A',ot=cur==='A'?'B':'A';c.cvs=c.cvs||{};c.cvs[ot]=c.comp?JSON.parse(JSON.stringify(c.comp)):[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}];if(!c.cv)c.cv='A';done();toast('Comp '+cur+' copied to Comp '+ot+'. Switch to '+ot+' and change it.',2200);});
  $$('[data-cst]').forEach(function(b){b.addEventListener('click',function(){var k=+b.getAttribute('data-cst');c.tst=c.tst||c.takes.map(function(){return 2;});while(c.tst.length<c.takes.length)c.tst.push(2);c.tst[k]=c.tst[k]%3+1;done();});});
  $('#cmpHide').addEventListener('change',function(e){c.hide1=e.target.checked;done();});
  if($('#cmpLk'))$('#cmpLk').addEventListener('change',function(e){var old=compLinked(c);if(old&&old.lk===c.id)delete old.lk;var v=e.target.value;if(!v){delete c.lk;done();return;}
    var o=clipById(+v);if(!o)return;if(o.lk!=null){var o2=clipById(o.lk);if(o2&&o2.lk===o.id)delete o2.lk;}c.lk=o.id;o.lk=c.id;compSync(c);done();toast('Same cuts on '+tracks[o.ti].name+': every change here is made there too.',2400);});
  $('#cmpExp').addEventListener('click',function(){compExport(c);});
  if(!S||S.cid!==c.id)return;var P=c.comp;
  if(S.type==='bnd'&&P&&P[S.i]){var p=P[S.i];
    $$('[data-cn]').forEach(function(b){b.addEventListener('click',function(){var lo=P[S.i-1].a+COMP.minPart,hi=(S.i+1<P.length?P[S.i+1].a:compTakeLen(c))-COMP.minPart;p.a=Math.max(lo,Math.min(hi,Math.round((p.a+ +b.getAttribute('data-cn'))*100000)/100000));compApply(c);compDone(c,done);});});
    $('#cmpXf').addEventListener('input',function(e){$('#cmpXfo').textContent=e.target.value+' ms';});
    $('#cmpXf').addEventListener('change',function(e){p.xf=+e.target.value;compApply(c);compDone(c,done);});
    $$('[data-sh]').forEach(function(b){b.addEventListener('click',function(){if(b.getAttribute('data-sh')==='lin')p.sh='lin';else delete p.sh;compApply(c);compDone(c,done);});});}
  if(S.type==='part'){
    var part=function(){if(!c.comp)c.comp=[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}];return c.comp[Math.min(S.i,c.comp.length-1)];};
    $('#cmpG').addEventListener('input',function(e){$('#cmpGo').textContent=dec(+e.target.value,1)+' dB';});
    $('#cmpG').addEventListener('change',function(e){var q=part(),v=+e.target.value;if(v)q.g=v;else delete q.g;compApply(c);compDone(c,done);});
    $('#cmpSl').addEventListener('input',function(e){$('#cmpSlo').textContent=e.target.value+' ms';});
    $('#cmpSl').addEventListener('change',function(e){var q=part(),v=+e.target.value/1000;if(v)q.sl=v;else delete q.sl;compApply(c);compDone(c,done);});
    $$('[data-pst]').forEach(function(b){b.addEventListener('click',function(){var q=part(),n=+b.getAttribute('data-pst');if(q.st===n)delete q.st;else q.st=n;done();});});
    if($('#cmpRep'))$('#cmpRep').addEventListener('click',function(){var C=compCands(c,S.nt);C.cid=c.id;COMP.cands=C;renderInsp();});
    $$('[data-rpl]').forEach(function(b){b.addEventListener('click',function(){var k=+b.getAttribute('data-rpl'),x=COMP.cands.list.filter(function(y){return y.k===k;})[0];if(x)compListen(c,c.takes[k],Math.max(0,x.on-0.25),x.end+0.15);});});
    $$('[data-rpu]').forEach(function(b){b.addEventListener('click',function(){var k=+b.getAttribute('data-rpu'),x=COMP.cands.list.filter(function(y){return y.k===k;})[0];if(!x)return;compListenStop();
      if(compReplace(c,x,S.nt)){COMP.cands=null;var i=compPartIdx(c.comp||[{a:0}],S.nt.on);COMP.sel={cid:c.id,type:'part',i:i,nt:null};compDone(c,done);toast('Note replaced with Take '+(k+1)+' — lined up and level-matched.',2200);}});});}}
/* ---------- export: the comp, every take, and the cut list (for Ableton or any DAW: same start, drop them on tracks) ---------- */
function compExport(c){var files=[],base=String((typeof dawFold==='function'?dawFold((project&&project.name)||'Ecou'):'Ecou')).replace(/[^\w\- ]+/g,'').trim()||'Ecou';
  function wav(id){var b=abuf[id];if(!b)return null;var chs=[];for(var i=0;i<b.numberOfChannels;i++)chs.push(b.getChannelData(i));return encodeWav(chs,b.sampleRate);}
  var cw=wav(c.buf);if(cw)files.push({name:base+' - comp.wav',data:cw});c.takes.forEach(function(id,k){var w=wav(id);if(w)files.push({name:base+' - take '+(k+1)+'.wav',data:w});});
  var P=c.comp||[{a:0,k:Math.max(0,c.takes.indexOf(c.buf))}],len=compTakeLen(c),rows=['part,start_s,end_s,take,gain_db,slip_ms,crossfade_ms,shape'];
  P.forEach(function(p,i){rows.push([i+1,p.a.toFixed(5),(i+1<P.length?P[i+1].a:len).toFixed(5),p.k+1,(p.g||0).toFixed(1),Math.round((p.sl||0)*1000),i?(p.xf==null?10:p.xf):0,i?(p.sh==='lin'?'linear':'equal-power'):''].join(','));});
  files.push({name:base+' - cuts.csv',data:u8(rows.join('\n')+'\n')});COMP.lastExport=files.map(function(f){return f.name;});
  saveBlob(zipFiles(files),base+' - takes.zip','Takes, comp and cut list exported.');}
/* ---------- keys 1–9 (Pro): the take for the part under the playhead (or the bar under it when there is no comp yet) ---------- */
document.addEventListener('keydown',function(e){if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||!/^[1-9]$/.test(e.key))return;if(!compPro()||!$('#t-daw')||!$('#t-daw').classList.contains('active'))return;
  var ae=document.activeElement;if(ae&&(ae.tagName==='INPUT'&&ae.type!=='range'&&ae.type!=='checkbox'||ae.tagName==='SELECT'||ae.tagName==='TEXTAREA'))return;
  var c=selClip(),k=+e.key-1;if(!c||c.type!=='aud'||!c.takes||c.takes.length<2||k>=c.takes.length||c.vt)return;e.preventDefault();e.stopImmediatePropagation();
  var g=seq.on&&seq.mode==='arrange'?arrPosNow():daw.play,t=(g-c.s)*stepDur()+(c.off||0),len=compTakeLen(c);if(t<0||t>=len){toast('Move the playhead into the clip first.',1600);return;}
  if(c.comp){var i=compPartIdx(c.comp,t);c.comp[i].k=k;compApply(c);}else{var p=compParts(c).filter(function(x){return t>=x.a&&t<x.b;})[0];if(p)compSet(c,k,p.a,p.b);}
  delete COMP.why[c.id];markDirty();renderInsp();dawNeed=true;toast('Take '+(k+1)+' here.',900);},true);
