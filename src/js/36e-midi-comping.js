/* MIDI comping (spec-comping.md 13 + owner OK 18 Dec): loop-recording notes on an instrument track makes one take per pass; you choose the best part of each.
   On a pattern clip: c.mt = takes (arrays of {s,l,m,v}, s in pattern steps), c.mlo/c.mhi = the loop's range in pattern steps,
   c.mk = the whole take in use when there is no comp, c.mc = comp parts [{a,k[,k2,sp]}] with a in steps from mlo (k2 = Pro merge: with sp = split note,
   notes below sp come from k and from sp up from k2; without sp both takes' notes are kept), c.mov = Pro note replacements [{rm:{s,m},add:{s,l,m,v}}],
   c.mcvs/c.mcv = Comp A/B. The result is written into the clip's own pattern (notes on this track between mlo and mhi), so playback, the piano roll and MIDI export are unchanged.
   While recording, each new pass starts empty in the pattern: you hear the take you are playing, not the earlier ones on top of it. */
var MC={rec:null,au:null,sel:null,cands:null,why:{},drag:null};
function mcPro(){return document.body.classList.contains('is-pro');}
/* ---------- capture ---------- */
function mcHeard(){return ctx.currentTime-(ctx.outputLatency||0)-(ctx.baseLatency||0);}
function mcPre(ti){if(!ctx||!seq.on||!seq.rec||seq.mode!=='arrange'||!daw.loop||!daw.loop.on||ti===0)return;var R=MC.rec;if(R&&R.js===jamSess)return;
  var L=daw.loop.b-daw.loop.a;if(L<4)return;var tg=jamTarget(ti,daw.loop.a);if(!tg)return;var c=tg.c,pt=patterns[c.p];
  if(daw.clips.some(function(x){return x!==c&&x.type==='pat'&&x.p===c.p;}))return;
  var need=Math.ceil((daw.loop.b-c.s)/16)*16;if(c.l<need)c.l=need;var lo=(((daw.loop.a-c.s+(c.o||0))%pt.len)+pt.len)%pt.len;if(lo+L>pt.len+1e-9)return;
  MC.rec={js:jamSess,ti:ti,cid:c.id,p:c.p,lo:lo,hi:lo+L,wr:[],takes:[[]],refs:[[]]};dawNeed=true;}
function mcPass(ti,p){var R=MC.rec;if(!R||R.js!==jamSess||R.ti!==ti||R.p!==p)return null;var h=mcHeard(),n=0;R.wr.forEach(function(t){if(t<=h)n++;});return n;}
function mcCur(){var R=MC.rec;if(!R)return 0;var h=mcHeard(),n=0;R.wr.forEach(function(t){if(t<=h)n++;});return n;}
function mcNote(r,ref){var R=MC.rec;if(!R||r.pass==null||r.ti!==R.ti||r.pat!==R.p)return;if(ref.s<R.lo-1e-6||ref.s>=R.hi-1e-6)return;
  while(R.takes.length<=r.pass){R.takes.push([]);R.refs.push([]);}R.takes[r.pass].push({s:ref.s,l:ref.l,m:ref.m,v:ref.v});R.refs[r.pass].push(ref);
  if(r.pass<R.wr.length){var na=noteArr(patterns[R.p],R.ti),i=na.indexOf(ref);if(i>=0)na.splice(i,1);}}
/* the loop wrapped (scheduled at audio time tj): the new pass starts empty */
function mcWrap(tj){var R=MC.rec;if(!R||!seq.rec)return;R.wr.push(tj);var na=noteArr(patterns[R.p],R.ti);
  R.refs.forEach(function(arr){arr.forEach(function(ref){var i=na.indexOf(ref);if(i>=0)na.splice(i,1);});});
  while(R.takes.length<=R.wr.length){R.takes.push([]);R.refs.push([]);}}
function mcFinish(){var R=MC.rec;MC.rec=null;if(!R)return;var T=R.takes.filter(function(t){return t.length;}),c=clipById(R.cid);if(!c)return;
  if(T.length<2){if(T.length===1){c.mt=null;mcWrite(c,T[0]);}return;}
  if(c.mt&&c.mlo===R.lo&&c.mhi===R.hi)c.mt=c.mt.concat(T);else c.mt=T;c.mlo=R.lo;c.mhi=R.hi;c.mk=c.mt.length-1;delete c.mc;delete c.mov;delete c.mcvs;delete c.mcv;
  mcApply(c);daw.sel=c.id;markDirty();setTimeout(function(){toast(T.length+' takes recorded — tap the clip, then swipe over the best part of each take, or tap Pick for me.',3600);try{renderInsp();}catch(e){}},50);}
var _mcStop=transportStop;transportStop=function(){var r=_mcStop.apply(this,arguments);try{mcFinish();}catch(e){}return r;};
/* ---------- the comp ---------- */
function mcOn(c){return !!(c&&c.type==='pat'&&c.mt&&c.mt.length>1);}
function mcLen(c){return c.mhi-c.mlo;}
function mcParts(c){return c.mc&&c.mc.length?c.mc:[{a:0,k:Math.min(c.mk==null?c.mt.length-1:c.mk,c.mt.length-1)}];}
function mcPartIdx(P,t){var k=0;for(var i=0;i<P.length;i++)if(P[i].a<=t+1e-9)k=i;return k;}
function mcIn(n,c,a,b){var t=n.s-c.mlo;return t>=a-1e-9&&t<b-1e-9;}
function mcRender(c){var P=mcParts(c),L=mcLen(c),out=[];
  P.forEach(function(p,i){var a=p.a,b=i+1<P.length?P[i+1].a:L,A=(c.mt[p.k]||[]).filter(function(n){return mcIn(n,c,a,b);});
    if(p.k2!=null&&c.mt[p.k2]){var B=c.mt[p.k2].filter(function(n){return mcIn(n,c,a,b);});
      if(p.sp!=null){A=A.filter(function(n){return n.m<p.sp;}).concat(B.filter(function(n){return n.m>=p.sp;}));}
      else B.forEach(function(n){if(!A.some(function(x){return x.m===n.m&&Math.abs(x.s-n.s)<0.5;}))A.push(n);});}
    A.forEach(function(n){out.push({s:n.s,l:n.l,m:n.m,v:n.v});});});
  (c.mov||[]).forEach(function(o){var i=-1;out.forEach(function(n,j){if(i<0&&n.m===o.rm.m&&Math.abs(n.s-o.rm.s)<0.01)i=j;});if(i>=0){out.splice(i,1);out.push({s:o.add.s,l:o.add.l,m:o.add.m,v:o.add.v});}});
  out.sort(function(x,y){return x.s-y.s||x.m-y.m;});return out;}
function mcWrite(c,notes){var pt=patterns[c.p];if(!pt)return false;var na=noteArr(pt,c.ti),lo=c.mlo,hi=c.mhi;
  if(lo==null){return false;}for(var i=na.length-1;i>=0;i--)if(na[i].s>=lo-1e-9&&na[i].s<hi-1e-9)na.splice(i,1);
  notes.forEach(function(n){na.push({s:n.s,l:n.l,m:n.m,v:n.v});});na.sort(function(x,y){return x.s-y.s;});dawNeed=true;try{if(curPat===c.p)drawRoll();}catch(e){}return true;}
function mcShared(c){return daw.clips.some(function(x){return x!==c&&x.type==='pat'&&x.p===c.p;});}
function mcApply(c){if(!mcOn(c))return false;if(mcShared(c)){toast('Pattern '+PATN[c.p]+' is also used by another clip, so the comp would change it too. Duplicate the pattern first.',3600);return false;}
  if(c.mc){var L=mcLen(c),m=[];c.mc.slice().sort(function(x,y){return x.a-y.a;}).forEach(function(p){p.a=Math.max(0,Math.min(L,p.a));if(p.a>=L-0.05)return;if(m.length&&p.a-m[m.length-1].a<0.25){p.a=m[m.length-1].a;m[m.length-1]=p;}else m.push(p);});
    if(!m.length)m=[{a:0,k:0}];m[0].a=0;var n=[m[0]];for(var i=1;i<m.length;i++){var q=n[n.length-1];if(!(m[i].k===q.k&&m[i].k2===q.k2&&m[i].sp===q.sp))n.push(m[i]);}
    if(n.length===1&&n[0].k2==null){c.mk=n[0].k;delete c.mc;}else c.mc=n;}
  mcWrite(c,mcRender(c));return true;}
function mcSet(c,k,a,b){var L=mcLen(c);a=Math.max(0,a);b=Math.min(L,b);if(b-a<0.25)return false;var P=mcParts(c).map(function(p){var o={};for(var q in p)o[q]=p[q];return o;}),tail=P[mcPartIdx(P,b)],t2={a:b,k:tail.k};
  if(tail.k2!=null){t2.k2=tail.k2;if(tail.sp!=null)t2.sp=tail.sp;}var np=P.filter(function(p){return p.a<a-1e-9||p.a>b+1e-9;});np.push({a:a,k:k});if(b<L-0.05)np.push(t2);c.mc=np;return mcApply(c);}
function mcWhole(c,k){delete c.mc;c.mk=k;return mcApply(c);}
/* ---------- Pick for me: per bar (per beat in loops under 1.5 bars) the take most in time, with no missed and no wrong notes (by agreement between takes) ---------- */
function mcBars(c){var L=mcLen(c),seg=L<24?4:16,a=[];for(var t=0;t<L-1e-6;t+=seg)a.push(t);if(a.length>1&&L-a[a.length-1]<seg*0.4)a.pop();return a.map(function(x,i){return {a:x,b:i+1<a.length?a[i+1]:L};});}
function mcScore(c,a,b){var N=c.mt.length,sets=c.mt.map(function(t){return t.filter(function(n){return mcIn(n,c,a,b);});}),sd=stepDur()*1000;
  function match(n,set){var best=null;set.forEach(function(x){if(x.m===n.m&&Math.abs(x.s-n.s)<=1&&(!best||Math.abs(x.s-n.s)<Math.abs(best.s-n.s)))best=x;});return best;}
  return sets.map(function(S,k){var tim=[],extra=0,miss=0;
    S.forEach(function(n){var pos=[n.s],sup=0;sets.forEach(function(O,j){if(j===k)return;var x=match(n,O);if(x){pos.push(x.s);sup++;}});
      if(sup)tim.push(Math.abs(n.s-compMed(pos))*sd);else if(N>=3)extra++;else tim.push(Math.abs(n.s-Math.round(n.s))*sd);});
    sets.forEach(function(O,j){if(j===k)return;O.forEach(function(n){if(match(n,S))return;var sup=0;sets.forEach(function(Q,i){if(i!==k&&i!==j&&match(n,Q))sup++;});if(N<3||sup>=1)miss+=1/(N-1);});});
    var t=compMed(tim)||0;return {k:k,tim:t,extra:extra,miss:miss,parts:{time:t/8,miss:miss*2,extra:extra*2},s:t/8+miss*2+extra*2};});}
function mcWhy(S,w){var win=S[w],best=null,bv=0.5;['time','miss','extra'].forEach(function(key){var m=compMed(S.filter(function(_,j){return j!==w;}).map(function(o){return o.parts[key];}))||0,adv=m-win.parts[key];if(adv>bv){bv=adv;best=key;}});
  return best==='time'?'more in time':best==='miss'?'no missed notes':best==='extra'?'no wrong notes':'all takes close · newest kept';}
function mcAuto(c){if(!mcOn(c))return false;var P=[],why=[];mcBars(c).forEach(function(p){var S=mcScore(c,p.a,p.b),w=S.length-1;for(var k=S.length-1;k>=0;k--)if(S[k].s<S[w].s-1e-9)w=k;P.push({a:p.a,k:w});why.push({a:p.a,b:p.b,k:w,r:mcWhy(S,w)});});
  c.mc=P;delete c.mov;var ok=mcApply(c);MC.why[c.id]=why;return ok;}
/* ---------- listening: a small look-ahead player so ■ Stop works ---------- */
function mcListenStop(){var a=MC.au;MC.au=null;if(a)clearInterval(a.tm);var b=$('#mcPlay');if(b)b.textContent='▶ Listen';}
function mcListen(c,notes,tag){var was=MC.au&&MC.au.tag===tag;mcListenStop();if(was||!ctx)return;var sd=stepDur(),t0=ctx.currentTime+0.08,i=0,end=t0+mcLen(c)*sd;
  notes=notes.slice().sort(function(x,y){return x.s-y.s;});
  var au={tag:tag,tm:setInterval(function(){if(MC.au!==au)return;var hz=ctx.currentTime+0.25;while(i<notes.length&&t0+(notes[i].s-c.mlo)*sd<hz){var n=notes[i++];playNote(c.ti,n.m,n.v==null?0.8:n.v,t0+(n.s-c.mlo)*sd,Math.max(0.05,n.l*sd));}
    if(ctx.currentTime>end){mcListenStop();mcDraw(c);}},60)};MC.au=au;var pb=$('#mcPlay');if(pb&&tag==='comp')pb.textContent='■ Stop';}
/* ---------- the take stack ---------- */
function mcRows(c){var r=[];if(mcPro())r.push(-1);for(var k=c.mt.length-1;k>=0;k--)r.push(k);return r;}
function mcActiveK(c){return c.mc?null:(c.mk==null?c.mt.length-1:c.mk);}
function mcWhyText(c){var w=MC.why[c.id];if(!w||!c.mc)return '';return 'Picked: '+w.map(function(x){return (w.length>1&&x.b-x.a<12?'beat '+(Math.floor(x.a/4)+1):'bar '+(Math.floor(x.a/16)+1))+' take '+(x.k+1)+' ('+x.r+')';}).join(' · ');}
function mcInspRow(c){if(!mcOn(c))return '';var N=c.mt.length,k=mcActiveK(c),rows=mcRows(c).length;if(MC.sel&&MC.sel.cid!==c.id)MC.sel=null;
  return '<div class="cmp" id="mcBox"><div class="row"><span class="kicker">Takes</span><span class="mu">'+(c.mc?'Comp of '+N+' takes':'Take '+(k+1)+' / '+N)+(c.mcvs?' · Comp '+(c.mcv||'A'):'')+'</span></div>'+
    '<canvas id="mcCv" style="display:block;width:100%;height:'+(rows*CMPROW)+'px;touch-action:pan-y;border-radius:10px;background:rgba(255,255,255,.03)" aria-label="Note takes, newest on top. Swipe over the best part of a take to use it; tap a take name to use all of it; tap ▶ to hear one take alone."></canvas>'+
    '<p class="note" id="mcWhy" style="margin:6px 0 0">'+(mcWhyText(c)||'Swipe over the best part of a take. Tap a take name to use all of it, ▶ to hear it alone.')+'</p>'+
    '<div class="btn3"><button class="btn" id="mcAuto">Pick for me</button><button class="btn" id="mcPlay">▶ Listen</button><button class="btn" id="mcDone">Keep, clear takes</button></div>'+
    '<button class="btn" id="mcKeep">Delete unused takes</button>'+mcProHtml(c)+'</div>';}
function mcNoteName(m){return NN[m%12]+(Math.floor(m/12)-1);}
function mcProHtml(c){var h='<div class="pro" id="mcPro" style="display:flex;flex-direction:column;gap:8px;margin-top:8px"><p class="note" style="margin:0">Pro: tap the Comp row to select a part or a note; drag a cut line to move it.</p>'+mcSelHtml(c);
  h+='<div class="row"><span class="mu">Comp version</span><div class="seg" role="group" aria-label="Comp version"><button data-mcv="A" aria-pressed="'+((c.mcv||'A')==='A')+'" aria-label="Comp A">A</button><button data-mcv="B" aria-pressed="'+(c.mcv==='B')+'" aria-label="Comp B">B</button></div><button class="btn" id="mcCopy" style="min-height:36px;font-size:13px">Copy to '+((c.mcv||'A')==='A'?'B':'A')+'</button></div>';
  return h+'</div>';}
function mcSelHtml(c){var S=MC.sel;if(!S||S.cid!==c.id)return '<div id="mcSel"></div>';var P=mcParts(c),i=Math.min(S.i,P.length-1),q=P[i],L=mcLen(c),e=i+1<P.length?P[i+1].a:L;
  var opts='<option value="">No (take '+(q.k+1)+' only)</option>'+c.mt.map(function(_,k){return k===q.k?'':'<option value="'+k+'"'+(q.k2===k?' selected':'')+'>Take '+(k+1)+'</option>';}).join('');
  var sp='<option value="">All notes from both</option>';for(var m=36;m<=84;m++)sp+='<option value="'+m+'"'+(q.sp===m?' selected':'')+'>Below '+mcNoteName(m)+' from take '+(q.k+1)+', from '+mcNoteName(m)+' up the other</option>';
  var h='<div id="mcSel" class="card" style="padding:10px;display:flex;flex-direction:column;gap:6px"><div class="row"><strong>Part '+(i+1)+' · Take '+(q.k+1)+(q.k2!=null?' + '+(q.k2+1):'')+'</strong><span class="mu">bar '+(Math.floor(q.a/16)+1)+'–'+(Math.ceil(e/16)||1)+'</span></div>'+
    '<label class="ctl"><span class="row"><span>Merge with</span></span><select id="mcK2">'+opts+'</select></label>'+
    (q.k2!=null?'<label class="ctl"><span class="row"><span>Hands</span></span><select id="mcSp">'+sp+'</select></label>':'');
  if(S.nt){h+='<div class="row"><strong>Note '+mcNoteName(S.nt.m)+' at beat '+dec((S.nt.s-c.mlo)/4+1,2)+'</strong><button class="btn" id="mcRep" style="min-height:36px;font-size:13px">Replace this note…</button></div>';
    var C=MC.cands;if(C&&C.cid===c.id&&C.nt===S.nt)h+=C.list.length?C.list.map(function(x,j){return '<div class="row" style="gap:6px"><span>Take '+(x.k+1)+'</span><span class="mu">'+mcNoteName(x.n.m)+' · '+(x.d>=0?'+':'')+Math.round(x.d*stepDur()*1000)+' ms</span><span class="row" style="gap:6px"><button class="mv" data-mrl="'+j+'" aria-label="Hear it">▶</button><button class="btn" data-mru="'+j+'" style="min-height:34px;font-size:13px">Use</button></span></div>';}).join(''):'<p class="note" style="margin:0">No other take has a note here (within 2 steps).</p>';}
  return h+'</div>';}
/* the same note in the other takes (takes that already play this exact note are skipped): same pitch within 2 steps first,
   otherwise the note nearest in time and pitch (a wrong note is replaced by the right one) */
function mcCands(c,nt){var out=[];c.mt.forEach(function(T,k){if(T.some(function(n){return n.m===nt.m&&Math.abs(n.s-nt.s)<0.01;}))return;var same=null,near=null,ns=1e9;
    T.forEach(function(n){var d=n.s-nt.s;if(Math.abs(d)>2)return;if(n.m===nt.m&&(!same||Math.abs(d)<Math.abs(same.s-nt.s)))same=n;var sc=Math.abs(d)*100+Math.abs(n.m-nt.m);if(sc<ns){ns=sc;near=n;}});
    var x=same||near;if(x)out.push({k:k,n:x,d:x.s-nt.s});});
  out.sort(function(x,y){return Math.abs(x.d)-Math.abs(y.d);});return {cid:c.id,nt:nt,list:out};}
function mcReplace(c,nt,x){c.mov=(c.mov||[]).filter(function(o){return !(o.rm.m===nt.m&&Math.abs(o.rm.s-nt.s)<0.01);});c.mov.push({rm:{s:nt.s,m:nt.m},add:{s:x.n.s,l:x.n.l,m:x.n.m,v:x.n.v}});return mcApply(c);}
function mcDraw(c){var cv=$('#mcCv');if(!cv)return;var dpr=window.devicePixelRatio||1,W=cv.clientWidth,H=cv.clientHeight;if(!W)return;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
  var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);var R=mcRows(c),L=mcLen(c),ww=W-CMPL-4,col=DAWCOL[c.ti%DAWCOL.length],P=mcParts(c),ak=mcActiveK(c),D=MC.drag,S=MC.sel&&MC.sel.cid===c.id?MC.sel:null,lo=127,hi=0,comp=mcRender(c);
  c.mt.forEach(function(T){T.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);});});if(hi<lo){lo=60;hi=72;}hi=Math.max(hi,lo+6);
  function X(t){return CMPL+t/L*ww;}
  for(var r=0;r<R.length;r++){var k=R[r],y=r*CMPROW,mid=y+CMPROW/2,play=MC.au&&MC.au.tag===(k<0?'comp':'t'+k),notes=k<0?comp:c.mt[k];
    g.fillStyle=k<0?'rgba(255,255,255,.08)':r%2?'rgba(255,255,255,.025)':'rgba(255,255,255,.05)';g.fillRect(0,y,W,CMPROW);
    g.font='600 12px Inter, system-ui, sans-serif';g.textBaseline='middle';g.fillStyle=play?col:'rgba(255,255,255,.75)';g.fillText(play?'■':'▶',8,mid);
    g.fillStyle=k<0||ak===k?col:'rgba(255,255,255,.85)';g.fillText(k<0?'Comp':'Take '+(k+1),28,mid);
    g.strokeStyle='rgba(255,255,255,.08)';g.lineWidth=1;for(var t=16;t<L;t+=16){var bx=Math.round(X(t))+0.5;g.beginPath();g.moveTo(bx,y+3);g.lineTo(bx,y+CMPROW-3);g.stroke();}
    if(S&&k<0){var i0=Math.min(S.i,P.length-1),pa=P[i0].a,pb=i0+1<P.length?P[i0+1].a:L;g.fillStyle=hexA(col,0.16);g.fillRect(X(pa),y,X(pb)-X(pa),CMPROW);}
    notes.forEach(function(n){var t=n.s-c.mlo,p=k<0?null:P[mcPartIdx(P,t)],on=k<0?true:c.mc?(p.k===k||(p.k2===k&&(p.sp==null||n.m>=p.sp))&&!(p.k===k&&p.k2!=null&&p.sp!=null&&n.m>=p.sp)):ak===k;
      if(D&&D.type==='swipe'&&D.k===k){var a=Math.min(D.t0,D.t1),b=Math.max(D.t0,D.t1);if(t>=a&&t<=b)on=true;}
      var yy=y+CMPROW-5-(n.m-lo)/(hi-lo)*(CMPROW-10);g.fillStyle=on?(k<0?'rgba(255,255,255,.85)':col):'rgba(255,255,255,.22)';
      if(S&&S.nt&&k<0&&n.m===S.nt.m&&Math.abs(n.s-S.nt.s)<1e-6)g.fillStyle=col;g.fillRect(X(t),yy-1.5,Math.max(2,n.l/L*ww-1),3);});}
  if(c.mc)c.mc.forEach(function(p,i){if(!i)return;var x=Math.round(X(p.a))+0.5;g.strokeStyle='rgba(255,255,255,.55)';g.beginPath();g.moveTo(x,0);g.lineTo(x,H);g.stroke();});}
function mcBind(c,done){var cv=$('#mcCv');if(!cv)return;mcDraw(c);
  function hit(e){var r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,R=mcRows(c),row=Math.max(0,Math.min(R.length-1,Math.floor(y/CMPROW))),L=mcLen(c);return {x:x,k:R[row],t:Math.max(0,Math.min(1,(x-CMPL)/(r.width-CMPL-4)))*L,pxs:(r.width-CMPL-4)/L};}
  function fin(){delete MC.why[c.id];markDirty();done();}
  cv.addEventListener('pointerdown',function(e){var h=hit(e);
    if(h.x<CMPL){if(h.x<24){mcListen(c,h.k<0?mcRender(c):c.mt[h.k],h.k<0?'comp':'t'+h.k);mcDraw(c);return;}if(h.k<0)return;mcListenStop();MC.sel=null;if(mcWhole(c,h.k))fin();return;}
    if(mcPro()&&c.mc){for(var i=1;i<c.mc.length;i++)if(Math.abs((c.mc[i].a-h.t)*h.pxs)<=9){MC.drag={type:'bnd',i:i,id:e.pointerId,a0:c.mc[i].a,moved:false,x0:h.x};try{cv.setPointerCapture(e.pointerId);}catch(_){}return;}}
    if(h.k<0){MC.drag={type:'comp',t0:h.t,id:e.pointerId};return;}
    MC.drag={type:'swipe',k:h.k,t0:h.t,t1:h.t,x0:h.x,x1:h.x,id:e.pointerId};try{cv.setPointerCapture(e.pointerId);}catch(_){}mcDraw(c);});
  cv.addEventListener('pointermove',function(e){var D=MC.drag;if(!D||D.id!==e.pointerId)return;var h=hit(e);
    if(D.type==='bnd'){if(Math.abs(h.x-D.x0)<3&&!D.moved)return;D.moved=true;var P=c.mc,lo=P[D.i-1].a+0.25,hi=(D.i+1<P.length?P[D.i+1].a:mcLen(c))-0.25;P[D.i].a=Math.max(lo,Math.min(hi,Math.round(h.t*4)/4));mcDraw(c);return;}
    if(D.type==='swipe'){D.t1=h.t;D.x1=h.x;mcDraw(c);}});
  function up(e){var D=MC.drag;if(!D||D.id!==e.pointerId)return;MC.drag=null;if(e.type==='pointercancel'){if(D.type==='bnd')c.mc[D.i].a=D.a0;mcDraw(c);return;}
    if(D.type==='bnd'){if(D.moved){mcApply(c);fin();}return;}
    if(D.type==='comp'){var P=mcParts(c),i=mcPartIdx(P,D.t0),best=null;mcRender(c).forEach(function(n){var t=n.s-c.mlo;if(D.t0>=t-0.5&&D.t0<=t+Math.max(n.l,1)+0.25&&(!best||Math.abs(t-D.t0)<Math.abs(best.s-c.mlo-D.t0)))best=n;});
      MC.sel={cid:c.id,i:i,nt:best};MC.cands=null;renderInsp();return;}
    var a,b;if(Math.abs(D.x1-D.x0)<8){var p=mcBars(c).filter(function(x){return D.t0>=x.a&&D.t0<x.b;})[0];if(!p){mcDraw(c);return;}a=p.a;b=p.b;}
    else{a=Math.round(Math.min(D.t0,D.t1));b=Math.round(Math.max(D.t0,D.t1));if(b-a<1)b=a+1;}
    mcListenStop();MC.sel=null;if(mcSet(c,D.k,a,b))fin();else mcDraw(c);}
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  $('#mcPlay').addEventListener('click',function(){mcListen(c,mcRender(c),'comp');mcDraw(c);});
  $('#mcAuto').addEventListener('click',function(){mcListenStop();MC.sel=null;if(mcAuto(c)){markDirty();done();toast('Comp ready — listen, then swipe to change any part.',2200);}});
  $('#mcDone').addEventListener('click',function(){mcListenStop();if(!mcApply(c))return;delete c.mt;delete c.mc;delete c.mk;delete c.mov;delete c.mcvs;delete c.mcv;MC.sel=null;markDirty();done();toast('Kept the notes you hear. The takes are cleared (Undo brings them back).',2400);});
  $('#mcKeep').addEventListener('click',function(){mcListenStop();var P=mcParts(c),used=[];P.forEach(function(p){[p.k,p.k2].forEach(function(k){if(k!=null&&used.indexOf(k)<0)used.push(k);});});used.sort(function(x,y){return x-y;});
    c.mt=used.map(function(k){return c.mt[k];});if(c.mc)c.mc.forEach(function(p){p.k=used.indexOf(p.k);if(p.k2!=null)p.k2=used.indexOf(p.k2);});else c.mk=used.indexOf(mcActiveK(c));delete c.mcvs;delete c.mcv;MC.sel=null;
    if(c.mt.length<2){mcApply2(c);}else mcApply(c);markDirty();done();toast('Unused takes deleted (Undo brings them back).',1800);});
  if($('#mcPro'))mcBindPro(c,fin);}
function mcApply2(c){var notes=mcRender(c);delete c.mt;delete c.mc;delete c.mk;delete c.mov;mcWrite(c,notes);}
function mcBindPro(c,fin){
  $$('[data-mcv]').forEach(function(b){b.addEventListener('click',function(){var to=b.getAttribute('data-mcv'),cur=c.mcv||'A';if(to===cur)return;mcListenStop();c.mcvs=c.mcvs||{};
    c.mcvs[cur]={mc:c.mc?JSON.parse(JSON.stringify(c.mc)):null,mk:c.mk,mov:c.mov?JSON.parse(JSON.stringify(c.mov)):null};c.mcv=to;var nx=c.mcvs[to]||c.mcvs[cur];
    if(nx.mc)c.mc=JSON.parse(JSON.stringify(nx.mc));else delete c.mc;c.mk=nx.mk;if(nx.mov)c.mov=JSON.parse(JSON.stringify(nx.mov));else delete c.mov;MC.sel=null;mcApply(c);fin();});});
  $('#mcCopy').addEventListener('click',function(){var cur=c.mcv||'A',ot=cur==='A'?'B':'A';c.mcvs=c.mcvs||{};c.mcvs[ot]={mc:c.mc?JSON.parse(JSON.stringify(c.mc)):null,mk:c.mk,mov:c.mov?JSON.parse(JSON.stringify(c.mov)):null};if(!c.mcv)c.mcv='A';fin();toast('Comp '+cur+' copied to Comp '+ot+'.',1800);});
  var S=MC.sel;if(!S||S.cid!==c.id)return;
  function part(){if(!c.mc)c.mc=[{a:0,k:mcActiveK(c)}];return c.mc[Math.min(S.i,c.mc.length-1)];}
  $('#mcK2').addEventListener('change',function(e){var q=part(),v=e.target.value;if(v==='')delete q.k2,delete q.sp;else q.k2=+v;mcApply(c);fin();});
  if($('#mcSp'))$('#mcSp').addEventListener('change',function(e){var q=part(),v=e.target.value;if(v==='')delete q.sp;else q.sp=+v;mcApply(c);fin();});
  if($('#mcRep'))$('#mcRep').addEventListener('click',function(){MC.cands=mcCands(c,S.nt);renderInsp();});
  $$('[data-mrl]').forEach(function(b){b.addEventListener('click',function(){var x=MC.cands.list[+b.getAttribute('data-mrl')];if(!x)return;var w0=Math.max(c.mlo,x.n.s-4),ns=c.mt[x.k].filter(function(n){return n.s>=w0&&n.s<x.n.s+x.n.l+2;}).map(function(n){return {s:n.s-w0+c.mlo,l:n.l,m:n.m,v:n.v};});mcListen(c,ns,'cand');});});
  $$('[data-mru]').forEach(function(b){b.addEventListener('click',function(){var x=MC.cands.list[+b.getAttribute('data-mru')];if(!x)return;mcListenStop();if(mcReplace(c,S.nt,x)){var nt=x.n;MC.cands=null;MC.sel={cid:c.id,i:S.i,nt:{s:nt.s,l:nt.l,m:nt.m,v:nt.v}};fin();toast('Note replaced with Take '+(x.k+1)+'.',1800);}});});}
