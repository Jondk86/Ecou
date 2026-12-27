/* ---------- 36c Launch: hybrid clip launcher (Song › Launch) + Retro-Capture ----------
   Runs on the Studio transport (arrTick look-ahead): every launch is resolved inside arrStep at an exact step time, so live
   playback, the offline render (scheduleArrange) and "Record to Studio" share one clock. Scenes are seeded from Song › Sections.
   Slot clip shapes: {type:'pat',ti,seg:[{p,l,o}],l} (chained patterns, ≤64 steps each) or a copy of a Studio audio clip
   {type:'aud',ti,buf,dur,off,gain,fi,fo,st} (time-stretch via 36a: tsWanted() includes slot clips). */
var LC={mLat:0.009,sc:[],q:16,live:null,offE:null,on:false,rec:false,midi:{},learn:null,learnArm:false,rb:60,sel:null,scSel:null,saveLoop:null,R:null,nr:[],ui:0};
PATN='ABCDEFGHIJKLMNOP';
var LCQ=[[0,'None'],[4,'1/4'],[16,'1 bar'],[32,'2 bars'],[64,'4 bars']],LCM=[['trigger','Trigger'],['gate','Gate'],['toggle','Toggle']];
var LCFA=[['next','Next scene'],['prev','Previous'],['random','Random'],['again','Again'],['stop','Stop']];
var LCCOL=['#8FB8FF','#FFB15C','#5CE1C6','#FF8FB5','#B69CFF','#A3A3FF','#F5D06B','#7BD88F'];
try{var _lcs=JSON.parse(localStorage.getItem('ecou.lc')||'null');if(_lcs){LC.midi=_lcs.midi||{};LC.rb=_lcs.rb||60;}}catch(e){}
function lcPrefSave(){try{localStorage.setItem('ecou.lc',JSON.stringify({midi:LC.midi,rb:LC.rb}));}catch(e){}}
function lcSlot(sc,ti){var S=LC.sc[sc];return S&&S.slots[ti]||null;}
function lcLen(c){if(!c)return 16;if(c.type==='pat')return Math.max(1,c.l|0);return Math.max(1,Math.round(clipLen(c)));}
function lcName(sl){if(!sl||!sl.c)return '';if(sl.name)return sl.name;var c=sl.c;return c.type==='pat'?c.seg.map(function(s){return PATN[s.p]||'?';}).join('+'):(c.name||'Audio');}
function lcAudClips(){var o=[];LC.sc.forEach(function(S){Object.keys(S.slots).forEach(function(k){var sl=S.slots[k];if(sl&&sl.c&&sl.c.type==='aud')o.push(sl.c);});});return o;}
function lcOwn(){return offlineRender?!!LC.offE:!!(LC.on&&seq.on);}
function lcScene(name,col){return {id:'s'+Math.random().toString(36).slice(2,8),name:name,col:col,sec:null,fa:null,slots:{}};}
/* scenes = Sections (same song, two views); slots = the Studio clips that start inside each section */
function lcFromSections(){var out=[],L=secLayout();
  if(L.length){L.forEach(function(r,i){var S=lcScene(r.sec.name,SECCOL[secBase(r.sec.name)]||LCCOL[i%8]);S.sec=r.sec.id;
      tracks.forEach(function(t,ti){var cs=daw.clips.filter(function(c){return c.ti===ti&&!c.mute&&c.s>=r.s&&c.s<r.s+r.l;}).sort(function(a,b){return a.s-b.s;});if(!cs.length)return;
        if(cs[0].type==='aud'){var a=JSON.parse(JSON.stringify(cs[0]));delete a.id;a.s=0;S.slots[ti]={c:a,mode:'trigger',q:null,loop:true};return;}
        var seg=[],tot=0;cs.forEach(function(c){if(c.type==='pat'&&tot+c.l<=r.l){seg.push({p:c.p,l:c.l,o:c.o||0});tot+=c.l;}});
        if(seg.length)S.slots[ti]={c:{type:'pat',ti:ti,seg:seg,l:tot},mode:'trigger',q:null,loop:true};});
      out.push(S);});}
  else{patterns.forEach(function(pt,pi){if(!patHas(pt))return;var S=lcScene('Scene '+PATN[pi],LCCOL[pi%8]);
      tracks.forEach(function(t,ti){if(t.kind==='audio')return;var has=ti===0?pt.drums.some(function(a){return a.slice(0,pt.len).some(Boolean);}):(pt.notes[ti]||[]).length>0;
        if(has)S.slots[ti]={c:{type:'pat',ti:ti,seg:[{p:pi,l:pt.len,o:0}],l:pt.len},mode:'trigger',q:null,loop:true};});out.push(S);});}
  while(out.length<4)out.push(lcScene('Scene '+(out.length+1),LCCOL[out.length%8]));
  return out;}
/* project storage + undo: serialize() writes data.launch, loadProjectData() calls lcLoadData(); old projects derive from Sections */
function lcSave(bid){return {v:1,q:LC.q,sc:LC.sc.map(function(S){var o={id:S.id,name:S.name,col:S.col,sec:S.sec,fa:S.fa,slots:{}};
  Object.keys(S.slots).forEach(function(k){var sl=S.slots[k];if(!sl||!sl.c)return;var c=JSON.parse(JSON.stringify(sl.c));if(c.type==='aud')c.buf=bid(abuf[sl.c.buf]);o.slots[k]={c:c,mode:sl.mode,q:sl.q,loop:sl.loop,name:sl.name||''};});return o;})};}
function lcLoadData(d,gb){if(LC.on)lcHalt();LC.sel=null;LC.scSel=null;
  if(!d||!Array.isArray(d.sc)){LC.sc=lcFromSections();LC.q=16;lcDirtyUI();return;}
  LC.q=d.q==null?16:d.q;LC.sc=d.sc.map(function(s){var S={id:s.id,name:s.name,col:s.col,sec:s.sec||null,fa:s.fa||null,slots:{}};
    Object.keys(s.slots||{}).forEach(function(k){var sl=s.slots[k],c=sl.c;if(!c||!tracks[+k])return;c=JSON.parse(JSON.stringify(c));
      if(c.type==='aud'){var b=gb?gb(c.buf):null;if(!b)return;c.buf=abufAdd(b);}S.slots[k]={c:c,mode:sl.mode||'trigger',q:sl.q==null?null:sl.q,loop:sl.loop!==false,name:sl.name||''};});return S;});lcDirtyUI();}
/* removeTrack(i): slots of the removed lane go, later lanes shift down (undo restores via the project snapshot) */
function lcTrackRemoved(i){if(LC.on)lcHalt();function m(ti){ti=+ti;return ti===i?-1:ti>i?ti-1:ti;}
  LC.sc.forEach(function(S){var o={};Object.keys(S.slots).forEach(function(k){var n=m(k);if(n<0)return;var sl=S.slots[k];if(sl.c)sl.c.ti=n;o[n]=sl;});S.slots=o;});
  Object.keys(LC.midi).forEach(function(k){var a=LC.midi[k];if(a.t==='slot'){var n=m(a.ti);if(n<0)delete LC.midi[k];else a.ti=n;}});lcPrefSave();
  if(LC.sel){var n=m(LC.sel.ti);LC.sel=n<0?null:{sc:LC.sel.sc,ti:n};}lcDirtyUI();}
/* ---------- engine ---------- */
function lcNewE(g0){return {g0:g0,k:-1,pl:{},q:[],cur:null,scK0:0,log:[],seg:[],late:0,script:null};}
function lcQ(sl){return sl&&sl.q!=null?sl.q:LC.q;}
function lcAt(E,kReq,q){var nx=E.k+1,at;if(!q)return Math.max(nx,Math.ceil(kReq-1e-6));at=Math.ceil(kReq/q-1e-6)*q;if(at<nx)at=Math.ceil(nx/q-1e-6)*q;return at;}
function lcPush(E,a,kReq){var q=a.t==='scene'||a.t==='stopall'?LC.q:a.t==='slot'?lcQ(lcSlot(a.sc,a.ti)):a.q!=null?a.q:LC.q;a.at=lcAt(E,kReq,q);
  E.q=E.q.filter(function(x){return a.t==='scene'||a.t==='stopall'?false:!(x.ti===a.ti&&(x.t==='slot'||x.t==='stop'));});E.q.push(a);lcDirtyUI();}
function lcAnch(){var E=LC.on&&LC.live;return E&&E.an&&E.an.length?E.an:null;}
function lcPosAt(t){var A=lcAnch();if(!A)return arrPosNowAt(t);var k=A.length-1;while(k>0&&A[k].t>t)k--;return A[k].g+(t-A[k].t)/(k<A.length-1?A[k].sd:stepDur());}
function arrPosNowAt(t){var a=arr.anchors,k=a.length-1;while(k>0&&a[k].t>t)k--;return a[k].g+(t-a[k].t)/tmSd(a[k].g);}
function lcPosNow(){return lcPosAt(ctx.currentTime-(ctx.outputLatency||0));}
function lcKNow(E){return Math.max(0,lcPosNow()-E.g0);}
function lcCut(p,t){p.recs.forEach(function(r){try{r.g.gain.cancelScheduledValues(t);r.g.gain.setValueAtTime(r.g.gain.value,t);r.g.gain.setTargetAtTime(0,t,0.003);r.src.stop(t+0.03);}catch(e){}});p.recs=[];}
function lcStopT(E,ti,k,t){var p=E.pl[ti];if(!p)return;lcCut(p,t);E.seg.push({ti:+ti,c:p.c,k0:p.k0,k1:k});E.log.push({ti:+ti,k:k,t:t,stop:1});delete E.pl[ti];}
function lcFire(E,ti,sc,k,t){var sl=lcSlot(sc,ti);if(!sl||!sl.c||!tracks[ti])return lcStopT(E,ti,k,t);lcStopT(E,ti,k,t);
  E.pl[ti]={sl:sl,c:sl.c,sc:sc,k0:k,recs:[]};E.log.push({ti:+ti,k:k,t:t,sc:sc});}
function lcSceneNow(E,sc,k,t){if(!LC.sc[sc])return;tracks.forEach(function(tr,ti){lcFire(E,ti,sc,k,t);});E.cur=sc;E.scK0=k;E.log.push({scene:sc,k:k,t:t});}
function lcDo(E,a,k,t){if(a.t==='scene')lcSceneNow(E,a.sc,k,t);else if(a.t==='slot')lcFire(E,a.ti,a.sc,k,t);else if(a.t==='stop')lcStopT(E,a.ti,k,t);
  else if(a.t==='stopall'){Object.keys(E.pl).forEach(function(ti){lcStopT(E,ti,k,t);});E.cur=null;}}
function lcFollow(E,k,t){var S=E.cur!=null&&LC.sc[E.cur],fa=S&&S.fa;if(!fa||!fa.n)return;var rel=k-E.scK0;if(rel<=0||rel%(fa.n*16))return;
  if(Math.random()*100>=(fa.p==null?100:fa.p))return;var n=LC.sc.length,i=E.cur;
  if(fa.a==='stop'){lcDo(E,{t:'stopall'},k,t);return;}
  i=fa.a==='next'?(i+1)%n:fa.a==='prev'?(i-1+n)%n:fa.a==='random'?(n>1?(i+1+Math.floor(Math.random()*(n-1)))%n:i):i;lcSceneNow(E,i,k,t);}
/* called from arrStep(g,t) (live and offline); returns true when the launcher owns the transport */
function lcStep(g,t){var E=offlineRender?LC.offE:(LC.on&&seq.on?LC.live:null);if(!E)return false;
  var k=g-E.g0,sd=tmSd(g);if(!offlineRender){if(ctx&&t<ctx.currentTime)E.late++;var A=E.an||(E.an=[]);A.push({g:g,t:t,sd:sd});if(A.length>96)A.shift();}
  if(E.script)while(E.script.length&&E.script[0].k<=k){var a=E.script.shift();lcPush(E,a.a,a.k);}
  E.k=k;var due=E.q.filter(function(x){return x.at<=k;});if(due.length){E.q=E.q.filter(function(x){return x.at>k;});due.forEach(function(x){lcDo(E,x,k,t);});}
  lcFollow(E,k,t);
  Object.keys(E.pl).forEach(function(ti){var p=E.pl[ti],c=p.c,L=lcLen(c),rel=k-p.k0;ti=+ti;
    if(rel>=L&&!p.sl.loop){lcStopT(E,ti,k,t);return;}var r=rel%L;
    if(c.type==='pat'){var acc=0;for(var i=0;i<c.seg.length;i++){var sg=c.seg[i];if(r<acc+sg.l){var pt=patterns[sg.p];if(!pt)break;var s=((r-acc+(sg.o||0))%pt.len+pt.len)%pt.len,left=acc+sg.l-r;
          if(ti===0)drumStep(pt,s,t,sd);else{var ns=pt.notes[ti]||[];for(var j=0;j<ns.length;j++){var n=ns[j];if(n.s>=s&&n.s<s+1){var l=Math.min(n.l,left-(n.s-s));if(l>0)playNote(ti,n.m,n.v,t+(n.s-s)*sd,Math.max(0.05,l*sd));}}}break;}acc+=sg.l;}}
    else if(r===0){var S=arrCtx.srcs||(arrCtx.srcs=[]),n0=S.length;startAudioClip(c,t,0);if(S.length>n0)p.recs.push(S[S.length-1]);if(p.recs.length>3)p.recs.shift();}});
  return true;}
/* ---------- live control ---------- */
function lcReq(a){if(!ensureAudio())return;if(LC.on&&seq.on&&LC.live){lcPush(LC.live,a,lcKNow(LC.live));return;}if(a.t==='stop'||a.t==='stopall')return;lcStart(a);}
function lcStart(first){var go=function(){if(LC.on&&seq.on)return;var g0=LC.rec?Math.ceil(arrEnd()/16-1e-6)*16:0;
    LC.saveLoop=daw.loop.on;daw.loop.on=false;daw.play=g0;LC.live=lcNewE(g0);LC.live.recOn=LC.rec;if(first){first.at=0;LC.live.q.push(first);}LC.on=true;transportStart('arrange');
    if(!seq.on){LC.on=false;daw.loop.on=LC.saveLoop;return;}arr.end=1e9;lcDirtyUI();};
  /* recorded instruments (sndWait) and stretched slots (tsWait) must be ready before the first bar */
  var p=sndWait();p.then(function(){return tsPending()?Promise.race([tsWait(),new Promise(function(r){setTimeout(r,4000);})]):0;}).then(go,go);}
function lcHalt(){var E=LC.live;if(seq.on&&LC.on)transportStop();lcEnded(E);}
function lcEnded(E){E=E||LC.live;if(!LC.on)return;LC.on=false;if(LC.saveLoop!=null)daw.loop.on=LC.saveLoop;LC.saveLoop=null;
  if(E){var k=Math.max(E.k+1,0);Object.keys(E.pl).forEach(function(ti){var p=E.pl[ti];E.seg.push({ti:+ti,c:p.c,k0:p.k0,k1:k});});E.pl={};E.q=[];if(E.recOn)lcCommit(E);}lcDirtyUI();}
/* Session → Arrangement: write what was launched as normal Studio clips (one undo step) */
function lcCommit(E){var segs=E.seg.filter(function(s){return s.k1>s.k0;});if(!segs.length)return 0;histCommit();var n=0;
  segs.forEach(function(sg){var c=sg.c,L=lcLen(c);for(var ps=sg.k0;ps<sg.k1;ps+=L){var len=Math.min(L,sg.k1-ps);
      if(c.type==='pat'){var acc=0;c.seg.forEach(function(x){var a=Math.max(acc,0),b=Math.min(acc+x.l,len);if(b>a){newClip({type:'pat',ti:sg.ti,s:E.g0+ps+a,l:b-a,p:x.p,o:(x.o||0)+(a-acc)});n++;}acc+=x.l;});}
      else{var o=JSON.parse(JSON.stringify(c));delete o.id;o.ti=sg.ti;o.s=E.g0+ps;o.dur=Math.min(c.dur,len*(tsActive(c)?tsSrcSd(c):stepDur()));o.takes=[c.buf];newClip(o);n++;}}});
  dawNeed=true;markDirty();histCommit();toast(n+' clips recorded to Studio from bar '+(E.g0/16+1)+'.',2200);E.committed=n;return n;}
function lcLaunchScene(i){if(LC.learnArm){lcLearnSet({t:'scene',sc:i});return;}lcReq({t:'scene',sc:i});}
function lcSceneStep(d){var E=LC.live,c=LC.on&&E&&E.cur!=null?E.cur:-1,n=LC.sc.length;if(!n)return;var i=c<0?(d>0?0:n-1):Math.max(0,Math.min(n-1,c+d));lcLaunchScene(i);}
function lcSlotDown(sc,ti){var sl=lcSlot(sc,ti);LC.sel={sc:sc,ti:ti};if(LC.learnArm&&sl){lcLearnSet({t:'slot',sc:sc,ti:ti});return;}
  if(!sl||!sl.c){lcDirtyUI();return;}var E=LC.on&&LC.live,p=E&&E.pl[ti],pend=E&&E.q.some(function(x){return x.t==='slot'&&x.ti===ti&&x.sc===sc;});
  if(sl.mode==='toggle'&&(pend||(p&&p.sc===sc))){lcReq({t:'stop',ti:ti,q:lcQ(sl)});return;}lcReq({t:'slot',sc:sc,ti:ti});}
function lcSlotUp(sc,ti){var sl=lcSlot(sc,ti);if(sl&&sl.mode==='gate')lcReq({t:'stop',ti:ti,q:lcQ(sl)});}
/* ---------- MIDI / pedal launch (MIDI ids and pedal keys from Stage, 38) ---------- */
function lcMidiId(d){var st=d[0]&0xf0,ch=d[0]&15;if(st===0x90||st===0x80)return 'n'+ch+':'+d[1];if(st===0xB0)return 'c'+ch+':'+d[1];if(st===0xC0)return 'p'+ch+':'+d[1];return null;}
function lcMidiTxt(id){var t=id.charAt(0),p=id.slice(1).split(':');return (t==='n'?'Note '+p[1]:t==='c'?'CC '+p[1]:'Program '+p[1])+' (ch '+(+p[0]+1)+')';}
function lcMidiAccess(){if(LC.midiOk||!navigator.requestMIDIAccess)return;LC.midiOk=true;navigator.requestMIDIAccess().then(function(acc){var hook=function(){acc.inputs.forEach(function(inp){if(!inp.onmidimessage)inp.onmidimessage=onMidi;});};hook();acc.addEventListener('statechange',hook);},function(){LC.midiOk=false;});}
function lcLearnSet(a){LC.learnArm=false;LC.learn=a;lcMidiAccess();toast('Now press a key or pad on your MIDI device…',2400);lcDirtyUI();}
MIDI_TAPS.push(function(d){return lcMidi(d);});
function lcMidi(d){if(!d||d.length<2)return false;var st=d[0]&0xf0,id=lcMidiId(d);if(!id)return false;var on=(st===0x90&&d[2]>0)||st===0xC0||(st===0xB0&&d[2]>=64);
  if(LC.learn){if(!on)return true;Object.keys(LC.midi).forEach(function(k){if(JSON.stringify(LC.midi[k])===JSON.stringify(LC.learn))delete LC.midi[k];});LC.midi[id]=LC.learn;LC.learn=null;lcPrefSave();toast('Learned '+lcMidiTxt(id)+'.',1800);lcDirtyUI();return true;}
  var a=LC.midi[id];if(!a)return false;if(!on)return true;
  if(a.t==='scene')lcReq({t:'scene',sc:a.sc});else if(a.t==='slot')lcSlotDown(a.sc,a.ti);else if(a.t==='next')lcSceneStep(1);else if(a.t==='prev')lcSceneStep(-1);else if(a.t==='stopall')lcReq({t:'stopall'});return true;}
window.addEventListener('keydown',function(e){if(showTab.cur!=='t-ln'||(typeof ST!=='undefined'&&ST.open)||e.metaKey||e.ctrlKey||e.altKey)return;var tg=e.target&&e.target.tagName;if(tg==='INPUT'||tg==='SELECT'||tg==='TEXTAREA')return;
  var a=(typeof STP!=='undefined'?STP.keys:{ArrowRight:'next',PageDown:'next',ArrowLeft:'prev',PageUp:'prev',' ':'play'})[e.key];if(a==='next'){lcSceneStep(1);e.preventDefault();}else if(a==='prev'){lcSceneStep(-1);e.preventDefault();}else if(a==='play'){if(LC.on)lcHalt();else lcSceneStep(1);e.preventDefault();}});
/* ---------- Retro-Capture: rolling note + output-audio buffers (never the microphone) ---------- */
function lcNote(on,m,v){if(offlineRender||!ctx)return;lcRing({t:ctx.currentTime,on:on,m:m,v:v,ti:selTrack});}
function lcPad(i,v){if(offlineRender||!ctx)return;var t=ctx.currentTime,L=LC.nr[LC.nr.length-1];if(L&&L.pad===i&&t-L.t<0.015)return;lcRing({t:ctx.currentTime,on:1,pad:i,v:v==null?0.8:v,ti:0});}
function lcRing(ev){var a=LC.nr;a.push(ev);var lim=ev.t-LC.rb;while(a.length&&(a[0].t<lim||a.length>20000))a.shift();}
/* tap at the master analyser: an AudioWorklet posts 4096-frame blocks stamped with currentFrame, so ring index = absolute context frame
   (exact timing); ScriptProcessor fallback where worklets are missing. While a mic stream is open the ring is zero-filled. */
var LCTAPW="registerProcessor('lc-tap',class extends AudioWorkletProcessor{constructor(){super();this.n=0;this.f0=0;this.a=new Float32Array(4096);this.b=new Float32Array(4096);}"+
  "process(I){var i=I[0];if(!i||!i[0])return true;var x=i[0],y=i[1]||x;if(!this.n)this.f0=currentFrame;this.a.set(x,this.n);this.b.set(y,this.n);this.n+=x.length;"+
  "if(this.n>=4096){this.port.postMessage({f0:this.f0,a:this.a,b:this.b},[this.a.buffer,this.b.buffer]);this.a=new Float32Array(4096);this.b=new Float32Array(4096);this.n=0;}return true;}});";
function lcWrite(R,f0,a,b){var n=a.length,mic=typeof window.__micOpen==='function'&&window.__micOpen()>0;if(f0+n<=R.W)return;if(mic)R.mic++;
  if(f0>R.W){var gap=Math.min(f0-R.W,R.len);for(var g=0;g<gap;g++){var q=(R.W+g)%R.len;R.L[q]=0;R.Rr[q]=0;}}
  for(var i=0;i<n;i++){var w=(f0+i)%R.len;R.L[w]=mic?0:a[i];R.Rr[w]=mic?0:b[i];}R.W=f0+n;R.tEnd=R.W/R.sr;}
function lcTap(){if(!ctx||offlineRender||!N||!N.an)return;var R=LC.R;if(R&&R.an===N.an&&R.ctx===ctx&&R.len===Math.round(LC.rb*ctx.sampleRate))return;if(R&&R.pend)return;
  if(R&&R.node){try{N.an.disconnect(R.node);}catch(e){}try{R.node.disconnect();}catch(e){}}
  var sr=ctx.sampleRate,len=Math.round(LC.rb*sr),c=ctx,an=N.an;R=LC.R={an:an,ctx:c,len:len,sr:sr,L:new Float32Array(len),Rr:new Float32Array(len),W:0,tEnd:0,mic:0,pend:true};
  var sp=function(){var bs=4096,n=c.createScriptProcessor(bs,2,2);n.onaudioprocess=function(e){var ib=e.inputBuffer,a=ib.getChannelData(0);lcWrite(R,Math.round((e.playbackTime-2*bs/sr)*sr),a,ib.numberOfChannels>1?ib.getChannelData(1):a);};
    an.connect(n);n.connect(c.destination);R.node=n;R.pend=false;R.kind='sp';};
  if(!c.audioWorklet||typeof AudioWorkletNode==='undefined'){sp();return;}
  var url=URL.createObjectURL(new Blob([LCTAPW],{type:'application/javascript'}));
  c.audioWorklet.addModule(url).then(function(){var n=new AudioWorkletNode(c,'lc-tap',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:'explicit'});
    n.port.onmessage=function(e){var m=e.data;lcWrite(R,m.f0,m.a,m.b);};an.connect(n);var z=c.createGain();z.gain.value=0;n.connect(z);z.connect(c.destination);R.node=n;R.pend=false;R.kind='worklet';},sp);}
/* output-audio frames [t0,t1) (context time, as heard at the master) → stereo AudioBuffer; pre-roll crossfaded into the end so the loop seam is continuous */
function lcGrab(t0,t1){var R=LC.R;if(!R||!R.W)return null;var sr=R.sr,f1=Math.round(R.W-(R.tEnd-t1)*sr),f0=f1-Math.round((t1-t0)*sr),X=Math.round(0.008*sr);
  if(f1>R.W)f1=R.W;if(f0<Math.max(0,R.W-R.len)+X||f1<=f0)return null;var n=f1-f0,b=ctx.createBuffer(2,n,sr);
  [R.L,R.Rr].forEach(function(src,ch){var d=b.getChannelData(ch);for(var i=0;i<n;i++)d[i]=src[(f0+i)%R.len];for(var x=1;x<=X&&x<n;x++){var w=x/X,pre=src[(f0-x+R.len)%R.len];d[n-x]=d[n-x]*w+pre*(1-w);}});return b;}
function lcTimeOfStep(g){var a=lcAnch()||arr.anchors,k=a.length-1;while(k>0&&a[k].g>g)k--;return a[k].t+(g-a[k].g)*(a[k].sd&&g<a[a.length-1].g?a[k].sd:tmSd(g));}
function lcBarDur(){return 16*stepDur();}
function lcRms(t0,t1){var R=LC.R,sr=R.sr,f1=Math.round(R.W-(R.tEnd-t1)*sr),f0=f1-Math.round((t1-t0)*sr),s=0,n=0;if(f0<Math.max(0,R.W-R.len))return -1;for(var f=f0;f<f1;f+=4){var v=R.L[f%R.len];s+=v*v;n++;}return n?Math.sqrt(s/n):0;}
/* scheduled time → heard at the tap: channel compressor look-ahead + master comp/limiter look-ahead (measured 8.9 ms live in Chromium; the offline render does not add it) */
function lcCapLat(){return TRACKLAT+LC.mLat;}
function lcCapAudio(target){var R=LC.R;if(!R||!R.W){toast('Nothing played yet.');return null;}var bar=lcBarDur(),t0,t1,lat=lcCapLat();
  if(seq.on&&seq.mode==='arrange'){var gb=Math.floor(Math.max(0,lcPosNow())/16)*16;t1=lcTimeOfStep(gb)+lat;while(t1>R.tEnd-0.002)t1-=bar;
    var nb=0;while(nb<16&&lcRms(t1-(nb+1)*bar,t1-nb*bar)>1e-3)nb++;if(!nb){toast('No sound in the last bar.');return null;}t0=t1-nb*bar;}
  else{var sr=R.sr,end=-1,f,thr=1e-3,lo=Math.max(0,R.W-R.len)+Math.round(0.02*sr);for(f=R.W-1;f>=lo;f--){if(Math.abs(R.L[f%R.len])>thr){end=f;break;}}if(end<0){toast('Nothing played in the last '+LC.rb+' s.');return null;}
    var gap=Math.round(bar*sr),st=end,quiet=0;for(f=end;f>=lo;f--){if(Math.abs(R.L[f%R.len])>thr){st=f;quiet=0;}else if(++quiet>gap)break;}
    var tS=R.tEnd-(R.W-st)/sr,tE=R.tEnd-(R.W-end)/sr,nb2=Math.max(1,Math.min(16,Math.round((tE-tS)/bar)));t0=tS;t1=tS+nb2*bar;if(t1>R.tEnd-0.002){t1=R.tEnd-0.002;t0=t1-nb2*bar;}}
  var b=lcGrab(t0,t1);if(!b){toast('Not enough audio in the buffer.');return null;}return lcPlaceAudio(b,Math.round((t1-t0)/bar),target);}
function lcPlaceAudio(b,bars,target){var id=abufAdd(b),c={type:'aud',buf:id,dur:b.duration,off:0,gain:0,fi:0.003,fo:0.003,loop:false,name:'Capture '+bars+' bar'+(bars>1?'s':'')};histCommit();
  var sel=target!=='studio'&&LC.sel&&LC.sc[LC.sel.sc]&&showTab.cur==='t-ln'?LC.sel:null,ti=sel&&tracks[sel.ti]&&tracks[sel.ti].kind==='audio'?sel.ti:firstAudioLane();if(ti<0)return null;
  c.ti=ti;c.st={f:'tempo',b0:P.bpm.v,k0:tsKeyAt(0)};
  if(sel){c.s=0;LC.sc[sel.sc].slots[ti]={c:c,mode:'trigger',q:null,loop:true,name:''};LC.sel={sc:sel.sc,ti:ti};toast('Captured '+bars+' bar'+(bars>1?'s':'')+' of audio into '+LC.sc[sel.sc].name+'.',2000);}
  else{c.s=Math.ceil(arrEnd()/16-1e-6)*16;newClip(c);dawNeed=true;toast('Captured '+bars+' bar'+(bars>1?'s':'')+' of audio to Studio, bar '+(c.s/16+1)+'.',2000);}
  markDirty();histCommit();lcDirtyUI();return {bars:bars,buf:id,ti:ti,len:b.length,slot:!!sel};}
/* notes: last phrase (gap > 2 bars ends a phrase), bar grid from the transport if it ran, else tempo estimated from what was played */
function lcCapNotes(target){var ev=LC.nr,on=ev.filter(function(e){return e.on;});if(!on.length)return null;var bar=lcBarDur(),i=on.length-1;
  while(i>0&&on[i].t-on[i-1].t<2*bar)i--;var ph=on.slice(i),tA=ph[0].t,tZ=ph[ph.length-1].t,bpm=P.bpm.v,grid=null;
  if(seq.on&&seq.mode==='arrange'&&arr.anchors.length){var a0=lcAnch(),a=a0?a0[0]:arr.anchors[arr.anchors.length-1];if(a.t<=tA+0.01)grid=function(t){return lcPosAt(t);};}
  if(!grid){/* onset clusters (chords) → median inter-onset interval → beats of 1/2/4 → bpm in 70..170, snapped to the project tempo when within 4% */
    var cl=[];ph.forEach(function(e){if(!cl.length||e.t-cl[cl.length-1]>0.06)cl.push(e.t);});var d=[];for(var j=1;j<cl.length;j++)d.push(cl[j]-cl[j-1]);d.sort(function(x,y){return x-y;});
    if(d.length>=2){var med=d[d.length>>1],best=bpm,bd=1e9;[1,2,4,0.5].forEach(function(bt){var b=60*bt/med;if(b<70||b>170)return;var dd=Math.abs(Math.log(b/bpm));if(dd<bd){bd=dd;best=b;}});if(Math.abs(best/bpm-1)>0.04)bpm=best;}
    var sd0=60/bpm/4;grid=function(t){return (t-tA)/sd0;};}
  var s0=Math.floor(grid(tA)+0.5),b0=Math.floor(s0/16)*16,last=Math.round(grid(tZ))-b0,bars=Math.min(16,Math.floor(last/16)+1),L=bars*16,notes=[],drums=[],open={};
  ev.forEach(function(e){if(e.t<tA-0.01)return;var s=Math.round(grid(e.t))-b0;if(e.pad!=null){if(s>=0&&s<L)drums.push({p:e.pad,s:s,v:e.v});return;}
    if(e.on){if(s>=0&&s<L)open[e.m]={s:s,v:e.v,ti:e.ti};}else{var o=open[e.m];if(o){notes.push({s:o.s,m:e.m,v:o.v,l:Math.max(1,Math.min(L-o.s,s-o.s)),ti:o.ti});delete open[e.m];}}});
  Object.keys(open).forEach(function(m){var o=open[m];notes.push({s:o.s,m:+m,v:o.v,l:Math.max(1,L-o.s),ti:o.ti});});
  var ti=notes.length?notes[0].ti:1;if(ti==null||ti<1||!tracks[ti]||tracks[ti].kind==='audio')ti=1;
  var sel=target!=='studio'&&LC.sel&&LC.sc[LC.sel.sc]&&showTab.cur==='t-ln'?LC.sel:null;
  if(sel&&notes.length&&tracks[sel.ti]&&sel.ti>0&&tracks[sel.ti].kind!=='audio')ti=sel.ti;
  var parts=[];if(notes.length)parts.push({ti:ti,notes:notes,drums:[]});if(drums.length)parts.push({ti:0,notes:[],drums:drums});
  var nch=Math.ceil(L/64),need=nch*parts.length,free=[];for(var p=0;p<patterns.length&&free.length<need;p++)if(!patHas(patterns[p]))free.push(p);
  /* captures may add patterns I–P when A–H are taken */
  while(free.length<need&&patterns.length<PATN.length){var np=newPattern(patterns.length,16);np.notes=tracks.map(function(){return [];});np.locks={};patterns.push(np);free.push(patterns.length-1);}
  if(free.length<need){toast('Not enough empty patterns ('+need+' needed). Clear a pattern first.',2400);return null;}
  histCommit();var g=Math.ceil(arrEnd()/16-1e-6)*16,segs=[];
  parts.forEach(function(P_,pi_){var seg=[];for(var ci=0;ci<nch;ci++){var pi=free[pi_*nch+ci],pt=patterns[pi],a=ci*64,ln=Math.min(64,L-a);pt.len=ln;while(pt.notes.length<tracks.length)pt.notes.push([]);
      P_.notes.forEach(function(n){if(n.s>=a&&n.s<a+ln)pt.notes[P_.ti].push({s:n.s-a,m:n.m,v:n.v,l:Math.min(n.l,a+ln-n.s)});});
      P_.drums.forEach(function(h){if(h.s>=a&&h.s<a+ln&&pt.drums[h.p])pt.drums[h.p][h.s-a]=Math.max(0.05,Math.min(1,h.v));});seg.push({p:pi,l:ln,o:0});}
    var c={type:'pat',ti:P_.ti,seg:seg,l:L};segs.push(seg);
    if(sel)LC.sc[sel.sc].slots[P_.ti]={c:c,mode:'trigger',q:null,loop:true,name:''};
    else seg.forEach(function(x,ci){newClip({type:'pat',ti:P_.ti,s:g+ci*64,l:x.l,p:x.p,o:0});});});
  if(sel)LC.sel={sc:sel.sc,ti:parts[0].ti};else dawNeed=true;var seg=segs[0];
  try{renderPatSegs();}catch(e){}markDirty();histCommit();lcDirtyUI();
  toast('Captured '+bars+' bar'+(bars>1?'s':'')+' ('+notes.length+' notes'+(drums.length?', '+drums.length+' hits':'')+')'+(sel?' into '+LC.sc[sel.sc].name:' to Studio')+'.',2200);
  return {bars:bars,notes:notes.length,hits:drums.length,ti:ti,tracks:parts.map(function(x){return x.ti;}),seg:seg,bpm:Math.round(bpm*10)/10,slot:!!sel};}
/* "Capture what I just played": notes if any in the last 4 bars, otherwise the app's output audio */
function lcCapture(target){if(!ensureAudio())return null;var t=ctx.currentTime,rec=LC.nr.filter(function(e){return e.on&&e.t>t-4*lcBarDur()-2;}).length;
  var r=rec?lcCapNotes(target):null;return r||lcCapAudio(target);}
/* ---------- UI ---------- */
function lcDirtyUI(){LC.ui|=1;}
function lcSel(opts,v){return opts.map(function(o){return '<option value="'+o[0]+'"'+(String(o[0])===String(v)?' selected':'')+'>'+o[1]+'</option>';}).join('');}
function lcEsc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function lcRender(){var w=$('#t-ln');if(!w||!w.classList.contains('active'))return;LC.ui=0;var nT=tracks.length,E=LC.on&&LC.live;
  var h='<div class="lc-head"><h2>Launch</h2><span class="mu lc-bpm">'+Math.round(P.bpm.v)+' BPM</span>'+
    '<button class="lc-btn" id="lcStopAll" aria-label="Stop all clips at the next bar">■ Stop clips</button><button class="lc-btn" id="lcHalt" aria-label="Stop the transport now">Stop</button>'+
    '<label class="pro lc-lab">Launch<select id="lcQ" class="dsel">'+lcSel(LCQ,LC.q)+'</select></label>'+
    '<button class="lc-btn pro'+(LC.rec?' on':'')+'" id="lcRec" aria-pressed="'+LC.rec+'">● Record to Studio</button>'+
    '<button class="lc-btn lc-cap" id="lcCap" aria-label="Capture what I just played">⟲ Capture what I just played</button></div>'+
    '<div class="lc-tools pro"><button class="lc-btn" id="lcSeed">Scenes from Sections</button><button class="lc-btn" id="lcAddSc">+ Scene</button>'+
    '<button class="lc-btn'+(LC.learnArm||LC.learn?' on':'')+'" id="lcLearn">Learn MIDI</button><button class="lc-btn" id="lcCapA">Capture audio</button>'+
    '<label class="lc-lab">Buffer<select id="lcRb" class="dsel">'+lcSel([[30,'30 s'],[60,'60 s'],[90,'90 s'],[120,'120 s']],LC.rb)+'</select></label></div>'+
    '<div class="lc-scenes" role="group" aria-label="Play scene">'+LC.sc.map(function(S,i){return '<button class="lc-scb" data-lcsc="'+i+'" style="--c:'+(S.col||'#8FB8FF')+'"><b>▶</b> '+lcEsc(S.name)+'</button>';}).join('')+'</div>'+
    '<div class="lc-gw pro"><div class="lc-grid" style="grid-template-columns:var(--lcw0) repeat('+nT+',var(--lccol))"><div class="lc-cor">Scenes</div>'+
    tracks.map(function(t,ti){return '<div class="lc-th"><span>'+lcEsc(t.name)+'</span><button class="lc-stop" data-lcstop="'+ti+'" aria-label="Stop '+lcEsc(t.name)+'">■</button></div>';}).join('');
  LC.sc.forEach(function(S,i){h+='<div class="lc-rh"><button class="lc-scl" data-lcsc="'+i+'" style="--c:'+(S.col||'#8FB8FF')+'" aria-label="Launch scene '+lcEsc(S.name)+'">▶ '+lcEsc(S.name)+'</button><button class="lc-sce" data-lcse="'+i+'" aria-label="Edit scene">⋯</button></div>';
    for(var ti=0;ti<nT;ti++){var sl=S.slots[ti];h+='<button class="lc-sl'+(sl&&sl.c?' has':'')+'" data-lcs="'+i+':'+ti+'"'+(sl&&sl.c?' style="--c:'+(S.col||'#8FB8FF')+'"':'')+'>'+(sl&&sl.c?lcEsc(lcName(sl))+'<small>'+(sl.mode!=='trigger'?sl.mode+' · ':'')+(lcLen(sl.c)/16)+' bar</small>':'')+'</button>';}});
  h+='</div></div><div id="lcInsp" class="pro lc-insp">'+lcInspH()+'</div><p class="mu lc-hint">'+(document.body.classList.contains('is-pro')?'Tap a slot to launch it; tap an empty slot to choose where Capture lands.':'Tap a scene to play it on the next bar. Turn on Advanced for the full grid.')+'</p>';
  w.innerHTML=h;lcState();}
function lcInspH(){var s=LC.sel,sl=s&&lcSlot(s.sc,s.ti);if(LC.scSel!=null&&LC.sc[LC.scSel]){var S=LC.sc[LC.scSel],fa=S.fa||{};
    return '<div class="row"><b>Scene</b><input id="lcScN" value="'+lcEsc(S.name)+'" aria-label="Scene name"><button class="lc-btn" id="lcScDel">Delete scene</button></div>'+
    '<div class="row"><label class="lc-lab">Follow after<select id="lcFaN" class="dsel">'+lcSel([[0,'Off'],[1,'1 bar'],[2,'2 bars'],[4,'4 bars'],[8,'8 bars'],[16,'16 bars']],fa.n||0)+'</select></label>'+
    '<label class="lc-lab">Then<select id="lcFaA" class="dsel">'+lcSel(LCFA,fa.a||'next')+'</select></label><label class="lc-lab">Chance<input id="lcFaP" type="number" min="0" max="100" value="'+(fa.p==null?100:fa.p)+'">%</label></div>';}
  if(!s||!LC.sc[s.sc]||!tracks[s.ti])return '';var srcs=[['','— empty —']];patterns.forEach(function(pt,pi){if(patHas(pt))srcs.push(['p'+pi,'Pattern '+PATN[pi]]);});
  daw.clips.forEach(function(c){if(c.type==='aud'&&c.ti===s.ti)srcs.push(['a'+c.id,'Studio: '+(c.name||'Audio')+' (bar '+(Math.floor(c.s/16)+1)+')']);});var cur=sl&&sl.c?'cur':'';if(cur)srcs.splice(1,0,['cur','Current: '+lcName(sl)]);
  var h='<div class="row"><b>'+lcEsc(LC.sc[s.sc].name)+' · '+lcEsc(tracks[s.ti].name)+'</b><select id="lcSrc" class="dsel">'+lcSel(srcs,cur)+'</select></div>';
  if(sl&&sl.c)h+='<div class="row"><label class="lc-lab">Mode<select id="lcMode" class="dsel">'+lcSel(LCM,sl.mode)+'</select></label><label class="lc-lab">Quantise<select id="lcSq" class="dsel">'+lcSel([['','Global']].concat(LCQ),sl.q==null?'':sl.q)+'</select></label>'+
    '<label class="lc-lab"><input type="checkbox" id="lcLoop"'+(sl.loop?' checked':'')+'> Loop</label>'+(sl.c.type==='pat'?'<label class="lc-lab">Bars<input id="lcBars" type="number" min="1" max="16" value="'+(sl.c.l/16)+'"></label>':'')+
    '<button class="lc-btn" id="lcToStudio">Send to Studio</button></div>';return h;}
function lcState(){var E=LC.on&&LC.live;$$('#t-ln [data-lcs]').forEach(function(b){var p=b.getAttribute('data-lcs').split(':'),sc=+p[0],ti=+p[1],st='';
    if(E){if(E.pl[ti]&&E.pl[ti].sc===sc)st='play';if(E.q.some(function(x){return (x.t==='slot'&&x.ti===ti&&x.sc===sc)||(x.t==='scene'&&x.sc===sc&&lcSlot(sc,ti));}))st='queued';}
    if(LC.sel&&LC.sel.sc===sc&&LC.sel.ti===ti)st+=' sel';b.setAttribute('data-st',st);});
  $$('#t-ln [data-lcsc]').forEach(function(b){var i=+b.getAttribute('data-lcsc');b.setAttribute('data-st',E?(E.q.some(function(x){return x.t==='scene'&&x.sc===i;})?'queued':E.cur===i?'play':''):'');});}
function lcShown(){if(!LC.sc.length)LC.sc=lcFromSections();lcRender();}
function lcSetSrc(v){var s=LC.sel;if(!s)return;var S=LC.sc[s.sc],ti=s.ti;if(v==='cur')return;histCommit();
  if(!v)delete S.slots[ti];else if(v.charAt(0)==='p'){var pi=+v.slice(1),pt=patterns[pi];S.slots[ti]={c:{type:'pat',ti:ti,seg:[{p:pi,l:pt.len,o:0}],l:pt.len},mode:'trigger',q:null,loop:true};}
  else{var c=clipById(+v.slice(1));if(c){var a=JSON.parse(JSON.stringify(c));delete a.id;a.s=0;S.slots[ti]={c:a,mode:'trigger',q:null,loop:true};}}markDirty();lcRender();}
function lcToStudio(){var s=LC.sel,sl=s&&lcSlot(s.sc,s.ti);if(!sl)return;var E=lcNewE(Math.ceil(arrEnd()/16-1e-6)*16);E.seg=[{ti:s.ti,c:sl.c,k0:0,k1:lcLen(sl.c)}];lcCommit(E);}
(function(){var sec=document.createElement('section'),dw=$('#t-daw');sec.className='tab';sec.id='t-ln';sec.setAttribute('aria-label','Launch');dw.parentNode.insertBefore(sec,dw.nextSibling);
  sec.addEventListener('pointerdown',function(e){var b=e.target.closest('[data-lcs]');if(!b)return;var p=b.getAttribute('data-lcs').split(':');
    if(LC.down&&LC.down.id!==e.pointerId&&LC.down.k===p.join(':'))return; /* a stray second touch never re-launches or releases a held gate */
    LC.scSel=null;lcSlotDown(+p[0],+p[1]);LC.down={id:e.pointerId,k:p.join(':'),p:p};
    var ins=$('#lcInsp');if(ins)ins.innerHTML=lcInspH();lcState();});
  var up=function(e){if(LC.down&&LC.down.id===e.pointerId){var p=LC.down.p;LC.down=null;lcSlotUp(+p[0],+p[1]);}};sec.addEventListener('pointerup',up);sec.addEventListener('pointercancel',up);
  sec.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var id=b.id;
    if(b.hasAttribute('data-lcsc'))lcLaunchScene(+b.getAttribute('data-lcsc'));
    else if(b.hasAttribute('data-lcstop')){var ti=+b.getAttribute('data-lcstop');if(LC.learnArm)lcLearnSet({t:'stopall'});else lcReq({t:'stop',ti:ti});}
    else if(b.hasAttribute('data-lcse')){LC.scSel=+b.getAttribute('data-lcse');LC.sel=null;$('#lcInsp').innerHTML=lcInspH();}
    else if(id==='lcStopAll')lcReq({t:'stopall'});else if(id==='lcHalt')lcHalt();
    else if(id==='lcRec'){LC.rec=!LC.rec;if(LC.on&&LC.live&&LC.rec&&!LC.live.recOn)toast('Recording starts with the next launch from a stopped transport.',2200);lcRender();}
    else if(id==='lcCap')lcCapture();else if(id==='lcCapA')lcCapAudio();
    else if(id==='lcSeed'){histCommit();LC.sc=lcFromSections();markDirty();lcRender();}
    else if(id==='lcAddSc'){histCommit();LC.sc.push(lcScene('Scene '+(LC.sc.length+1),LCCOL[LC.sc.length%8]));markDirty();lcRender();}
    else if(id==='lcLearn'){LC.learnArm=!LC.learnArm;LC.learn=null;if(LC.learnArm)toast('Tap the scene, slot or ■ you want to control.',2200);lcRender();}
    else if(id==='lcScDel'&&LC.scSel!=null){histCommit();LC.sc.splice(LC.scSel,1);LC.scSel=null;markDirty();lcRender();}
    else if(id==='lcToStudio')lcToStudio();});
  sec.addEventListener('change',function(e){var t=e.target,id=t.id,s=LC.sel,sl=s&&lcSlot(s.sc,s.ti),S=LC.scSel!=null&&LC.sc[LC.scSel];
    if(id==='lcQ')LC.q=+t.value;else if(id==='lcRb'){LC.rb=+t.value;lcPrefSave();lcTap();}else if(id==='lcSrc')return lcSetSrc(t.value);
    else if(sl&&id==='lcMode')sl.mode=t.value;else if(sl&&id==='lcSq')sl.q=t.value===''?null:+t.value;else if(sl&&id==='lcLoop')sl.loop=t.checked;
    else if(sl&&id==='lcBars'){var n=Math.max(1,Math.min(16,Math.round(+t.value||1))),seg=sl.c.seg,L=n*16,base=seg[0],tot=seg.reduce(function(a,x){return a+x.l;},0);if(L!==tot){if(seg.length===1)base.l=L;sl.c.l=L;}}
    else if(S&&id==='lcScN')S.name=t.value||S.name;else if(S&&(id==='lcFaN'||id==='lcFaA'||id==='lcFaP')){S.fa={n:+$('#lcFaN').value,a:$('#lcFaA').value,p:Math.max(0,Math.min(100,+$('#lcFaP').value))};if(!S.fa.n)S.fa=null;}
    else return;markDirty();lcRender();});
  /* Capture button in Stage and Band room (same action) */
  function inject(){var st=$('#stage .st-top');if(st&&!$('#lcCapSt')){var b=document.createElement('button');b.id='lcCapSt';b.className='st-set lc-capst';b.setAttribute('aria-label','Capture what I just played');b.textContent='⟲';b.addEventListener('click',function(){lcCapture('studio');});st.insertBefore(b,$('#stSetB'));}
    var bc=$('#brCard');if(bc){var bb=$('#lcCapBr');if(!bb){bb=document.createElement('div');bb.id='lcCapBr';bb.className='lc-capbr';bb.innerHTML='<button class="lc-btn lc-cap">⟲ Capture what I just played</button>';bb.firstChild.addEventListener('click',function(){lcCapture('studio');});bc.parentNode.insertBefore(bb,bc.nextSibling);}bb.hidden=bc.hidden;}}
  setInterval(function(){try{lcTap();inject();var kw=$('#kbwrap');if(showTab.cur==='t-ln')sec.style.paddingBottom=Math.round((kw&&!kw.hidden?kw.getBoundingClientRect().height:0)+110)+'px';if(LC.on&&!seq.on)lcEnded();if(showTab.cur==='t-ln'){if(LC.ui)lcRender();else lcState();}}catch(e){}},250);})();
/* QA/offline: render the launcher with a scripted performance [{k:step,a:{t:'scene',sc}}] — same engine as live */
function lcRenderScript(script,bars,opts){var E=lcNewE(0);E.script=script.slice().sort(function(a,b){return a.k-b.k;});var done=function(){if(LC.offE===E)LC.offE=null;};
  var go=function(){LC.offE=E;return renderOffline(Object.assign({src:'arrange',range:[0,bars*16]},opts||{}));};
  return Promise.resolve(tsPending()?tsWait():0).then(go).then(function(r){done();return {buf:r.buf,log:E.log,E:E};},function(e){done();throw e;});}
