/* ---------- Master a song: one flow from Home quick-start, Share and Song Doctor "Import a song".
   Song Doctor analysis -> automatic 4-stem split (Spleeter, existing splitter) -> beginner stem console -> stem master + loudness-matched A/B.
   "Other" is the mix minus vocals, drums and bass at the source rate, so at neutral settings the stems add back to the original exactly. ---------- */
var SMK=['vocals','drums','bass','other'],SMN={vocals:'Vocals',drums:'Drums',bass:'Bass',other:'Other'};
var SMC={vocals:['Presence / air','duller','brighter'],drums:['Punch','softer','punchier'],bass:['Weight','tighter','heavier'],other:['Width / warmth','narrower','wider, warmer']};
/* typical stem loudness against the full mix (LU), used only for the plain-language advice */
var SMREF={vocals:-4,drums:-5,bass:-7,other:-4};
/* an AudioBuffer filled in slices (no long UI task even for 5-minute songs at 4x CPU throttle) */
function abufFrom(chs,sr){return new Promise(function(ok,no){try{var n=chs[0].length,b=ctx.createBuffer(chs.length,Math.max(1,n),sr),c=0,i=0,S=1<<18;}catch(e){no(e);return;}
  (function step(){var t0=performance.now();do{var e=Math.min(n,i+S);b.copyToChannel(chs[c].subarray(i,e),c,i);i=e;if(i>=n){i=0;c++;}}while(c<chs.length&&performance.now()-t0<12);if(c<chs.length)setTimeout(step,0);else ok(b);})();});}
/* copy two channels into new arrays of length n (padded or trimmed), in slices */
function smCopyN(a,b,n){return new Promise(function(ok){var x=new Float32Array(n),y=new Float32Array(n),m=Math.min(n,a.length),i=0,S=1<<18;(function step(){var t0=performance.now();do{var e=Math.min(m,i+S);x.set(a.subarray(i,e),i);y.set(b.subarray(i,e),i);i=e;}while(i<m&&performance.now()-t0<12);if(i<m)setTimeout(step,0);else ok([x,y]);})();});}
/* resample to 44.1 kHz stereo in 20 s pieces (50 ms overlap each side): one big OfflineAudioContext hands back a 100 MB buffer in one long main-thread task */
function smRes44(buf){var sr=buf.sampleRate,n=buf.length,c0=buf.getChannelData(0),c1=buf.numberOfChannels>1?buf.getChannelData(1):c0;if(sr===44100)return docCopy(c0,c1);
  var r=44100/sr,N=Math.ceil(n*r),L=new Float32Array(N),R=new Float32Array(N),C=Math.round(20*sr),P=Math.round(0.05*sr),k=0;
  return new Promise(function(ok,no){(function next(){var a=k*C;if(a>=n){ok([L,R]);return;}var s0=Math.max(0,a-P),e0=Math.min(n,a+C+P);
    abufFrom([c0.subarray(s0,e0),c1.subarray(s0,e0)],sr).then(function(b){var oc=new OfflineAudioContext(2,Math.max(1,Math.round((e0-s0)*r)),44100),s=oc.createBufferSource();s.buffer=b;s.connect(oc.destination);s.start();return oc.startRendering();})
      .then(function(o){var off=Math.round((a-s0)*r),o0=Math.round(a*r),cnt=Math.min(N-o0,Math.round(Math.min(C,n-a)*r),o.length-off);L.set(o.getChannelData(0).subarray(off,off+cnt),o0);R.set(o.getChannelData(1).subarray(off,off+cnt),o0);k++;setTimeout(next,0);},no);})();});}
/* waveform peaks for the Studio clips, computed in slices before the clips are drawn (peaksOf would do a 5-minute stem in one task) */
function smPeaks(b){if(peakCache.get(b))return Promise.resolve();return new Promise(function(ok){var n=Math.ceil(b.length/256),mx=new Float32Array(n),c0=b.getChannelData(0),c1=b.numberOfChannels>1?b.getChannelData(1):c0,i=0;
  (function step(){var t0=performance.now();do{var m=0;for(var j=i*256,e=Math.min(b.length,j+256);j<e;j++){var a=c0[j]<0?-c0[j]:c0[j];if(a>m)m=a;a=c1[j]<0?-c1[j]:c1[j];if(a>m)m=a;}mx[i++]=m;}while(i<n&&(i&1023||performance.now()-t0<12));if(i<n)setTimeout(step,0);else{peakCache.set(b,mx);ok();}})();});}
/* duck hidden until it passes G5 on real splits (2026-12-02) */
var SM_DUCK_UI=false;
var SM={kin:1,st:null,lu:null,mixLu:null,set:null,sig:'',busy:false,state:'',room:true,play:null,duck:false,saved:null};
function smDef(){return {g:[0,0,0,0],c:[0,0,0,0],bypass:false,rg:{}};}
function smSig(){return DOC.L?DOC.name+'|'+DOC.L.length+'|'+DOC.sr:'';}
function smStoreAll(){try{return JSON.parse(localStorage.getItem('ecou-sm')||'{}')||{};}catch(e){return {};}}
function smNorm(d){var o=smDef();if(!d)return o;for(var j=0;j<4;j++){o.g[j]=clamp(+(d.g&&d.g[j])||0,-6,6);o.c[j]=clamp(+(d.c&&d.c[j])||0,-1,1);}o.bypass=!!d.bypass;o.rg=cfxNormRgs(d.rg);return o;}
function smStore(){if(!SM.sig||!SM.set)return;try{var all=smStoreAll();all[SM.sig]={g:SM.set.g,c:SM.set.c,bypass:SM.set.bypass,rg:SM.set.rg||{},t:Date.now()};Object.keys(all).sort(function(a,b){return all[b].t-all[a].t;}).slice(20).forEach(function(k){delete all[k];});localStorage.setItem('ecou-sm',JSON.stringify(all));}catch(e){}SM.saved={sig:SM.sig,g:SM.set.g.slice(),c:SM.set.c.slice(),bypass:SM.set.bypass,rg:JSON.parse(JSON.stringify(SM.set.rg||{}))};}
function smRestore(){var a=smStoreAll()[SM.sig];if(a)return smNorm(a);if(SM.saved&&SM.saved.sig===SM.sig)return smNorm(SM.saved);return smDef();}
/* project file: the stem settings of the last song travel with the project */
function smSave(){return SM.saved?{sig:SM.saved.sig,g:SM.saved.g,c:SM.saved.c,bypass:SM.saved.bypass,rg:SM.saved.rg||{}}:null;}
function smLoad(d){if(!d||typeof d.sig!=='string')return;var n=smNorm(d);SM.saved={sig:d.sig,g:n.g,c:n.c,bypass:n.bypass,rg:n.rg};try{var all=smStoreAll();if(!all[d.sig]){all[d.sig]={g:n.g,c:n.c,bypass:n.bypass,rg:n.rg,t:Date.now()};localStorage.setItem('ecou-sm',JSON.stringify(all));}}catch(e){}}
function smPick(){var f=$('#smFile');if(f)f.click();}
/* the one entry for all three buttons */
function smOpen(file){if(!file)return Promise.resolve();if(DOC.busy||TRX.busy||SM.busy){toast('Busy: wait for the current job or cancel it.');return Promise.resolve();}
  subGo('doctor');smStopP();SM.st=null;SM.lu=null;SM.state='';SM.sig='';var c=$('#smCard');if(c)c.remove();
  return docImport(file).then(function(){if(!DOC.res)return;SM.orig={L:DOC.L,R:DOC.R,sr:DOC.sr,name:DOC.name,res:DOC.res};SM.sig=smSig();SM.set=smRestore();smRender();return smSplit();});}
/* a question inside the splitter overlay; resolves true/false */
function smAsk(title,html,yes,no){return new Promise(function(res){var box=$('#trxOvSec');$('#trxOvRun').hidden=true;box.hidden=false;$('#trxOvT').textContent=title;
  box.innerHTML='<p class="note" style="margin:0">'+html+'</p><div class="btns"><button class="btn" id="smAskNo">'+no+'</button><button class="btn primary" id="smAskGo">'+yes+'</button></div>';
  $('#smAskNo').addEventListener('click',function(){box.hidden=true;res(false);});$('#smAskGo').addEventListener('click',function(){box.hidden=true;$('#trxOvRun').hidden=false;res(true);});});}
/* room + memory + storage checks BEFORE the split, so a finished split is never thrown away */
function smChecks(){var dur=DOC.L.length/DOC.sr;SM.room=MAXAUD-audioCount()>=SMK.length;
  if(dur>420){SM.state='long';return Promise.resolve(false);}
  var need=dur*44100*2*4*8+250e6,have=(navigator.deviceMemory||4)*1e9*0.35;
  var st=stemsCached().then(function(ok){if(ok||!navigator.storage||!navigator.storage.estimate)return true;return navigator.storage.estimate().then(function(e){return !e.quota||e.quota-(e.usage||0)>(STEMS_MB+20)*1e6;}).catch(function(){return true;});});
  var net=stemsCached().then(function(ok){if(ok)return true;return fetch(new URL('vendor/stems/manifest.json',document.baseURI).href,{cache:'no-store'}).then(function(r){return r.ok;}).catch(function(){return false;});});
  return net.then(function(on){if(!on){SM.state='offline';return 'off';}return st;}).then(function(space){if(space==='off')return 'off';
    if(!space)return smAsk('Not enough storage','The stem splitter needs about '+STEMS_MB+' MB of free space on this phone, and there is less. Free some space, or use Quick master (no split).','Try anyway','Quick master only');
    if(need>have)return smAsk('Long song for this phone','Splitting '+docT(dur)+' needs about '+Math.round(need/1e6)+' MB of memory and this phone may run out. Quick master (no split) is safe; you can also trim the song first.','Split anyway','Quick master only');
    return true;}).then(function(go){if(go==='off')return false;if(!go)SM.state='skip';return go;});}
function smSplit(){if(!DOC.res||!ensureAudio())return Promise.resolve();TRX.busy=true;TRX.cancel=false;SM.busy=true;trxOv(true,DOC.name);$('#trxOvT').textContent='Splitting into 4 stems';trxStep('Checking room and memory…',0.01);
  var done=function(st){TRX.busy=false;SM.busy=false;trxOv(false);if(st)SM.state=st;smRender();};
  return smChecks().then(function(go){if(!go){done();return;}
    return abufFrom([DOC.L,DOC.R],DOC.sr).then(function(b){if(TRX.cancel)throw new Error('cancel');return stemsSplit(b);}).then(function(st){if(TRX.cancel)throw new Error('cancel');trxStep('Lining the stems up with the original…',0.7);return smAlign(st);})
      .then(function(st3){if(TRX.cancel)throw new Error('cancel');SM.st=st3;trxStep('Measuring each stem…',0.85);return smEnsure(true);})
      .then(function(r){if(TRX.cancel)throw new Error('cancel');SM.st.other=r.other;SM.lu=r.lu;SM.mixLu=r.mix;SM.kin=r.kin||1;done('ok');});})
  .catch(function(e){var m=(e&&e.message)||'';SM.st=null;if(m!=='cancel'&&!/download|manifest|fetch|Network|demucs/i.test(m)&&m!=='mem')console.warn(e);
    done(m==='cancel'?(SM.state==='offline'?'offline':'cancel'):m==='mem'?'mem':/download|manifest|fetch|Network|demucs/i.test(m)?'offline':'fail');});}
/* stems come back at 44.1 kHz: resample to the source rate and trim to the original length */
function smAlign(st){var n=DOC.L.length,sr=DOC.sr,out={};
  return ['vocals','drums','bass'].reduce(function(p,k){return p.then(function(){var b=st[k],q;if(TRX.cancel)throw new Error('cancel');
    if(b.sampleRate===sr)q=Promise.resolve(b);else{var oc=new OfflineAudioContext(2,Math.max(1,Math.round(b.length*sr/b.sampleRate)),sr),s=oc.createBufferSource();s.buffer=b;s.connect(oc.destination);s.start();q=oc.startRendering();}
    return q.then(function(r){return smCopyN(r.getChannelData(0),r.getChannelData(1),n);}).then(function(c){out[k]=c;});});},Promise.resolve()).then(function(){return out;});}
/* make sure the Song Doctor worker holds the original and the stems (it is restarted after a cancel) */
function smEnsure(force){var p=DOC.w?Promise.resolve():docCopy(DOC.L,DOC.R).then(function(c){return docCall({cmd:'load',L:c[0],R:c[1],sr:DOC.sr},[c[0].buffer,c[1].buffer]);});
  return p.then(function(){if(!force&&DOC.w&&DOC.w._st===SM.sig)return null;var o={},tr=[];
    return ['vocals','drums','bass'].reduce(function(q,k){return q.then(function(){return docCopy(SM.st[k][0],SM.st[k][1]).then(function(c){o[k]=c;tr.push(c[0].buffer,c[1].buffer);});});},Promise.resolve())
      .then(function(){return docCall({cmd:'stload',st:o},tr,function(f,m){if(TRX.busy)trxStep('Measuring each stem…',0.85+f*0.14);});}).then(function(r){if(DOC.w)DOC.w._st=SM.sig;return r;});});}
function smAdvice(k){var lu=SM.lu&&SM.lu[k],mx=SM.mixLu;if(lu==null||mx==null)return '';var rel=lu-mx,d=rel-SMREF[k];
  if(rel<-30)return 'Almost nothing here, so leave it at 0.';
  if(Math.abs(d)<2.5)return SMN[k]+' sit well against the full mix. Leave at 0 or nudge to taste.';
  var a=Math.min(6,Math.round(Math.abs(d)));return SMN[k]+' sit '+a+' dB '+(d<0?'low':'high')+' against the full mix. Try '+(d<0?'+':'−')+Math.min(3,a)+' dB.';}
function smWarnTxt(j){var s=SM.set;return Math.abs(s.g[j])>=6||Math.abs(s.c[j])>=0.8?'Big move: this may expose separation artefacts. Listen solo, then A/B.':'';}
function smRender(){var out=$('#docOut');if(!out||!DOC.res||!SM.sig||SM.sig!==smSig())return;var c=$('#smCard'),s=SM.set||(SM.set=smDef());
  if(!c){c=document.createElement('div');c.className='card';c.id='smCard';}if(out.firstChild!==c)out.insertBefore(c,out.firstChild);
  var qm=$('#docMas');if(qm&&!DOC.busy)qm.textContent=DOC.mast&&!DOC.mast.o.stems?'Quick master again (no split)':'Quick master (no split)';
  var msg={'':'Splitting the song into vocals, drums, bass and other…',cancel:'Split stopped. Nothing was lost: split again, or use Quick master (no split) below.',skip:'Split skipped. Quick master (no split) below works on the whole mix.',
    offline:'The stem splitter is not on this phone yet and could not be downloaded. Quick master (no split) below works offline.',long:'Songs over 7 minutes are not split. Quick master (no split) below works on the whole song.',
    mem:'This phone ran out of memory while splitting. Quick master (no split) below needs much less.',fail:'The split did not work in this browser. Quick master (no split) below still works.'}[SM.state];
  var h='<span class="kicker">Master a song · 4 stems</span>';
  if(!SM.st){h+='<p class="note" id="smMsg">'+(msg||'')+'</p>'+(SM.state&&SM.state!=='long'?'<div class="btns"><button class="btn" id="smRe">Split into 4 stems</button></div>':'');c.innerHTML=h;var re=$('#smRe');if(re)re.addEventListener('click',function(){if(!SM.busy&&!DOC.busy){SM.state='';smRender();smSplit();}});return;}
  h+='<p class="note">Each stem has a level and one character knob. Song Doctor’s advice is under each name. Then Master it and compare A/B at matched loudness.'+(SM.room?'':' Open in Studio will put the stems in a new project (this one is saved first).')+'</p><div class="sm-strips">';
  SMK.forEach(function(k,j){var cc=SMC[k];h+='<div class="sm-st" data-smk="'+k+'"><div class="row"><b>'+SMN[k]+'</b><button class="btn sm-solo" data-smsolo="'+k+'" aria-pressed="'+(SM.play&&SM.play.k===k?'true':'false')+'" aria-label="Solo '+SMN[k]+'">Solo</button></div>'+
    '<p class="note sm-adv">'+escH(smAdvice(k))+'</p>'+'<div class="row" style="gap:6px"><button class="btn sm-ed" data-smed="'+k+'" aria-label="Edit '+CFXSN[k]+': an effect on one part">Edit '+CFXSN[k]+'</button></div>'+(cfxStemRg(k).length?'<p class="note sm-rg" id="smRg'+j+'">'+escH(cfxStemSum(k))+'</p>':'')+
    '<label class="sm-l"><span>Level <output id="smGo'+j+'">'+smDb(s.g[j])+'</output></span><input type="range" min="-6" max="6" step="0.5" value="'+s.g[j]+'" data-smg="'+j+'" aria-label="'+SMN[k]+' level"></label>'+
    '<label class="sm-l"><span>'+cc[0]+' <output id="smCo'+j+'">'+smCh(j)+'</output></span><input type="range" min="-1" max="1" step="0.05" value="'+s.c[j]+'" data-smc="'+j+'" aria-label="'+SMN[k]+' '+cc[0]+'"></label>'+
    '<p class="note sm-mv" id="smM'+j+'"'+(smMoveTxt(j)?'':' hidden')+'>'+smMoveTxt(j)+'</p><p class="note warn sm-w" id="smW'+j+'"'+(smWarnTxt(j)?'':' hidden')+'>'+smWarnTxt(j)+'</p></div>';});
  h+='</div><div class="seg" id="smTgt" role="group" aria-label="Loudness target">'+DOCTG.map(function(t){return '<button data-tg="'+t[0]+'" aria-pressed="'+(DOC.tgt===t[0])+'">'+t[1]+'</button>';}).join('')+'</div>'+docTgtNote('smTgtN')+
    '<div class="btns"><button class="btn" id="smReset">Reset stems</button><button class="btn primary" id="smGo">Master it</button></div><div id="smAB"></div>'+
    '<details class="dpro" id="smPro"><summary>Pro: inserts, sends, sidechain, automation</summary>'+
    '<label class="chk"><span>Master chain on (EQ, glue, limiter)</span><input type="checkbox" id="smChain"'+(s.bypass?'':' checked')+'></label>'+
    (SM_DUCK_UI?'<label class="chk"><span>Bass ducked by drums (sidechain)</span><input type="checkbox" id="smDuck"'+(SM.duck?' checked':'')+'></label>':'')+
    '<p class="note">Open in Studio puts the 4 stems on tracks with these levels and characters. The Mix console then gives each stem full inserts (EQ, comp, sat, gate, delay), sends A/B, sidechain and automation. Master the Studio mix comes back here; Share › Send to DAW exports the stems.</p>'+
    '<div class="btns"><button class="btn" id="smStudio">Open in Studio</button><button class="btn" id="smProj">Master the Studio mix</button></div></details>';
  c.innerHTML=h;
  $$('#smCard [data-smg]').forEach(function(el){el.addEventListener('input',function(){var j=+el.getAttribute('data-smg');s.g[j]=clamp(+el.value,-6,6);$('#smGo'+j).textContent=smDb(s.g[j]);smWarn(j);if(SM.play&&SM.play.k===SMK[j])SM.play.g.gain.setTargetAtTime(dbg(s.g[j]),ctx.currentTime,0.02);smStoreSoon();});});
  $$('#smCard [data-smc]').forEach(function(el){el.addEventListener('input',function(){var j=+el.getAttribute('data-smc');s.c[j]=clamp(+el.value,-1,1);$('#smCo'+j).textContent=smCh(j);smWarn(j);smStoreSoon();});});
  $$('#smCard [data-smed]').forEach(function(b){b.addEventListener('click',function(){cfxStemOpen(b.getAttribute('data-smed'));});});
  $$('#smCard [data-smsolo]').forEach(function(b){b.addEventListener('click',function(){smSolo(b.getAttribute('data-smsolo'));});});
  $$('#smTgt button').forEach(function(b){b.addEventListener('click',function(){docTgtSet(+b.getAttribute('data-tg'));});});
  $('#smReset').addEventListener('click',function(){var by=s.bypass;SM.set=smDef();SM.set.bypass=by;SM.duck=false;smStore();smRender();});
  $('#smGo').addEventListener('click',smMaster);$('#smChain').addEventListener('change',function(e){s.bypass=!e.target.checked;smStore();});if($('#smDuck'))$('#smDuck').addEventListener('change',function(e){SM.duck=e.target.checked;});
  $('#smStudio').addEventListener('click',smStudio);$('#smProj').addEventListener('click',docProject);
  if(DOC.mast&&DOC.mast.o.stems)docABui();}
function smDb(v){return (v>0?'+':v<0?'−':'')+dec(Math.abs(v),1)+' dB';}
function smCh(j){var v=SM.set.c[j],w=SMC[SMK[j]];return Math.abs(v)<0.01?'neutral':(v<0?w[1]:w[2])+' '+Math.round(Math.abs(v)*100)+'%';}
var SMMV={vocals:['vocal','singing','voice'],drums:['drum','drum sound','drums'],bass:['bass','bass','bass'],other:['other','instrument sound','instruments']};
function smMoveTxt(j){var v=SM.set.g[j],w=SMMV[SMK[j]];if(Math.abs(v)<0.05)return '';var a=dec(Math.abs(v),1).replace(/\.0$/,''),up=v>0;
  return (up?'+':'−')+a+' dB '+(up?'lifts':'lowers')+' the '+w[0]+' stem by '+a+' dB. Some '+w[1]+' stays in the other stems and the limiter evens out peaks, so the '+w[2]+' can '+(up?'rise':'drop')+' less.';}
function smWarn(j){var e=$('#smW'+j);if(e){var t=smWarnTxt(j);e.textContent=t;e.hidden=!t;}var m=$('#smM'+j);if(m){var x=smMoveTxt(j);m.textContent=x;m.hidden=!x;}}
var smStoreT=0;function smStoreSoon(){clearTimeout(smStoreT);smStoreT=setTimeout(smStore,250);}
/* stems -> sum -> master chain (or bypass) in the Song Doctor worker; the A/B and export are Song Doctor's */
function smMaster(){if(!DOC.res||DOC.busy||SM.busy||!SM.st)return;docStop();smStopP();smStore();var o=docOpts(),btn=$('#smGo'),t0=performance.now();o.sg=SM.set.g.slice();o.sc=SM.set.c.slice();o.bypass=!!SM.set.bypass;o.stems=1;o.duck=!!SM.duck;o.amt=6;
  docBusy(true,'Mastering the stems…');btn.disabled=true;
  return smEnsure(false).then(function(){return docCall({cmd:'smaster',o:o},[],function(f,m){docP(f,m);var b=$('#smGo');if(b)b.textContent=m+'… '+Math.round(f*100)+'%';});})
    .then(function(m){m.o=o;m.ms=Math.round(performance.now()-t0);DOC.mast=m;DOC.bA=DOC.bB=null;docABui();var q=$('#docMas');if(q)q.textContent='Quick master (no split)';})
    .catch(function(e){if(e.message!=='cancel'){console.warn(e);toast('Mastering failed.');}}).then(function(){docBusy(false);var b=$('#smGo');if(b){b.disabled=false;b.textContent='Master again';}});}
function smBuf(k,raw){var rg=!raw&&SM.set&&SM.set.rg&&SM.set.rg[k];return Promise.resolve(rg&&rg.length?cfxStemEd(k):SM.st[k]).then(function(ch){return abufFrom(ch,DOC.sr);});}
function smSolo(k){var was=SM.play&&SM.play.k;smStopP();if(was===k||!SM.st||!ensureAudio())return;transportStop();docStop();
  SM.soloK=k;smBuf(k).then(function(buf){if(SM.soloK!==k||SM.play)return;var c=ctx,src=c.createBufferSource(),g=c.createGain(),ld=DOC.res.secs.slice().sort(function(x,y){return y.lu-x.lu;})[0];g.gain.value=dbg(SM.set.g[SMK.indexOf(k)]);src.buffer=buf;src.connect(g);g.connect(c.destination);
  src.start(c.currentTime+0.03,ld?ld.t0:0);SM.play={k:k,src:src,g:g};src.onended=function(){if(SM.play&&SM.play.src===src)smStopP();};smSoloUi();});}
function smStopP(){var p=SM.play;SM.play=null;SM.soloK=null;if(p){try{p.src.stop();}catch(e){}try{p.g.disconnect();}catch(e){}}smSoloUi();}
function smSoloUi(){$$('#smCard [data-smsolo]').forEach(function(b){b.setAttribute('aria-pressed',String(!!(SM.play&&SM.play.k===b.getAttribute('data-smsolo'))));});}
/* Pro: the 4 stems on Studio tracks with the stem settings (level -> fader, character -> EQ insert), optional sidechain bass <- drums */
var SMEQ={vocals:function(c){return {mf:3500,mid:c*4,hi:c*3};},bass:function(c){return {lo:c*4};},other:function(c){return {mf:300,mid:c*2};}};
function smStudio(){if(!SM.st||SM.busy||DOC.busy||!ensureAudio())return Promise.resolve();SM.busy=true;smStopP();docStop();var st={};
  /* the duck is printed into the bass track: the Mix console sidechain can only key from one track, and a real split leaves part of each kick in the bass stem */
  var duck=SM.duck,db=duck?smEnsure(false).then(function(){return docCall({cmd:'sbass',amt:6},[]);}):Promise.resolve(null);
  return db.then(function(r){SM.dkBass=r;return SMK.reduce(function(p,k){return p.then(function(){return (k==='bass'&&r?abufFrom([r.L,r.R],DOC.sr):smBuf(k,true)).then(function(b){st[k]=b;return smPeaks(b);});});},Promise.resolve());}).then(function(){return stemsToTracks(st,DOC.name);}).then(function(n){smSong();var ti={};SMK.forEach(function(k){for(var i=tracks.length-1;i>=0;i--)if(tracks[i].name===SMN[k]){ti[k]=i;break;}});
    SMK.forEach(function(k,j){var i=ti[k];if(i==null)return;var t=tracks[i];mxSet(String(i),SM.set.g[j]);var c=SM.set.c[j];t.ins=t.ins||[];
      if(Math.abs(c)>=0.01&&SMEQ[k])t.ins.push({type:'eq',on:true,p:SMEQ[k](c)});
      var rg=SM.set.rg&&SM.set.rg[k];if(rg&&rg.length)daw.clips.forEach(function(cl){if(cl.ti===i&&cl.type==='aud')cl.rg=cfxNorm(JSON.parse(JSON.stringify(rg)));});
});
    return smSteps([function(){insRebuildAll();},function(){try{applyMix();}catch(e){}},function(){try{renderMixer();}catch(e){}markDirty();},function(){if(n)stemsShow(DOC.name);}]).then(function(){SM.busy=false;SM.ti=ti;return ti;});})
  .catch(function(e){SM.busy=false;console.warn(e);toast('Could not place the stems.');});}
/* the Studio project takes the song's analysis: tempo and key (Song Doctor), the stem clips' source tempo/key (so nothing is stretched),
   one marker per Song Doctor section (named, at its time) and the song's name if the project has none */
function smSong(){var r=DOC.res;if(!r)return;var pre=(DOC.name||'Song').slice(0,28)+' · ',cs=daw.clips.filter(function(c){return c.type==='aud'&&c.name&&c.name.indexOf(pre)===0;});if(!cs.length)return;
  var c0=cs.reduce(function(a,b){return b.s<a.s?b:a;});
  if(r.bpm>=40&&r.bpm<=240&&Math.abs(P.bpm.v-r.bpm)>1e-6){setParam('bpm',r.bpm);P.bpm.v=clamp(r.bpm,P.bpm.min,P.bpm.max);}
  /* beat phase: move the stem clips (less than one beat later) so the song's beats sit on the project's beat lines */
  if(r.beat0!=null&&r.bpm){var bd=60/r.bpm,sh=((bd-(r.beat0%bd))%bd)/stepDur();if(sh>0.04&&sh<4-0.04){var sh0=Math.round(sh*1e4)/1e4;cs.forEach(function(c){c.s=c.s+sh0;});}}
  var sd=stepDur(),g0=c0.s-(c0.off||0)/sd,k=r.key&&r.key[0],mi=r.key&&r.key[1]==='min';
  if(k!=null){GAR.key=k;GAR.minor=mi;try{GAR.band.mode=mi?'aeolian':'ionian';}catch(e){}GAR.chords=null;var ks=$('#garKey');if(ks)ks.value=k+(mi?'m':'');}
  cs.forEach(function(c){c.st={f:'fixed',b0:r.bpm||P.bpm.v,k0:k!=null?k:(GAR.key||0)};});
  var S=[];try{S=cfxStemSecs();}catch(e){}
  if(S.length>1){var own=(daw.markers||[]).filter(function(m){return !m.doc;});daw.markers=own.concat(S.map(function(x){return {s:Math.round(g0+x.a/sd),name:x.n,doc:1};})).sort(function(a,b){return a.s-b.s;});}
  if(!project.name||/^untitled beat$/i.test(project.name))project.name=DOC.name;
  try{updTransportUI();}catch(e){}dawNeed=true;markDirty();}
function smSteps(fs){return fs.reduce(function(p,f){return p.then(function(){return new Promise(function(r){setTimeout(function(){f();r();},0);});});},Promise.resolve());}
function smInit(){var f=document.createElement('input');f.type='file';f.id='smFile';f.accept='audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac';f.className='vh';f.hidden=true;document.body.appendChild(f);
  f.addEventListener('change',function(){var x=f.files&&f.files[0];f.value='';smOpen(x);});}
try{smInit();}catch(e){errLog.push('sm: '+e.message);}
