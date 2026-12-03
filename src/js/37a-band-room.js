/* ===== Band room (Home quick-start): record voice / guitar / bass over an automatic drummer =====
   Built only from existing parts: Backing Band engine (drums only) -> normal Song tracks/patterns on the Studio timeline,
   dawRecord (count-in, loop takes, latency offset), audioInId input routing, hpAsk sheet, detectPitch (YIN), undo/history.
   Desktop (>= 900 px) turns the Studio tab into a tracks view: library column left, headers + timeline, editor below. */
var BRM={st:'funk',bars:8,cx:0.5,ld:0.6,fills:true,takes:0,tBars:4,mon:false,inst:{},lat:{},taps:[],tun:null,cal:null};
try{var _br=JSON.parse(localStorage.getItem('ecou.br')||'null');if(_br){['inst','lat','mon'].forEach(function(k){if(_br[k]!=null)BRM[k]=_br[k];});}}catch(e){}
function brSave(){try{localStorage.setItem('ecou.br',JSON.stringify({inst:BRM.inst,lat:BRM.lat,mon:BRM.mon}));}catch(e){}}
var BRINST={voice:{n:'Voice',ch:'L'},guitar:{n:'Guitar',ch:'L'},bass:{n:'Bass',ch:'L'}};
var BRSTY=[['rock','Rock'],['pop','Pop'],['funk','Funk'],['blues','Blues'],['ballad68','Ballad 6/8'],['hiphop','Hip-hop'],['reggae','Reggae'],['house','Electronic'],['soul','Soul'],['country','Country'],['jazz','Jazz'],['metal','Metal']];
var BRPRE=[['Steady',0.25,0.5],['Driving',0.55,0.85],['Busy',0.85,0.7],['Laid back',0.35,0.35],['Sparse',0.1,0.25]];
var BRPC=[['kick','Kick',/kick|bd/i],['snare','Snare',/snare|clap|rim/i],['toms','Toms',/tom/i],['hat','Hi-hat',/hat|hh/i],['cym','Cymbals',/crash|ride|cym/i],['perc','Percussion',/./]];
var BRCH=[['L','In 1 (L)'],['R','In 2 (R)'],['LR','Stereo'],['M','Mono sum']];
/* per-piece drum gain, read by trigPad (live and offline) */
function brPieceOf(i){var p=pads[i],nm=(p&&p.name)||'';for(var k=0;k<BRPC.length;k++)if(BRPC[k][2].test(nm))return BRPC[k][0];return 'perc';}
function brPG(i){var m=GAR.band.pmix;if(!m)return 1;var v=m[brPieceOf(i)];return v==null?1:v;}
/* ---- input picker: wired / USB interface first, built-in next, Bluetooth never auto-chosen ---- */
var BRUSB=/usb|irig|interface|valeton|line ?6|helix|headrush|boss|zoom|focusrite|scarlett|audient|motu|presonus|behringer|tascam|steinberg|universal audio|apollo|ux1|pod|kemper|quad cortex|nux|mooer|hotone|fractal/i;
function brScore(d){var l=d.label||'';if(BTRE.test(l))return -1;if(BRUSB.test(l))return 3;if(d.deviceId==='default'||d.deviceId==='communications')return 0;return 1;}
function brPrefer(list,inst){var ins=(list||[]).filter(function(d){return d.kind==='audioinput'&&d.deviceId;}),p=BRM.inst[inst];
  if(p&&p.dev&&ins.some(function(d){return d.deviceId===p.dev;}))return p.dev;
  var best=null,bs=-1;ins.forEach(function(d){var s=brScore(d);if(s>bs){bs=s;best=d;}});return best&&bs>=0?best.deviceId:'';}
function brInputs(){var md=navigator.mediaDevices;if(!md||!md.enumerateDevices)return Promise.resolve([]);return md.enumerateDevices().then(function(l){return l.filter(function(d){return d.kind==='audioinput';});}).catch(function(){return [];});}
function brPref(inst){var p=BRM.inst[inst]||(BRM.inst[inst]={dev:'',ch:BRINST[inst].ch});if(!p.ch)p.ch='L';return p;}
function brLabels(){/* labels need one permission grant: open, read, close at once */
  var md=navigator.mediaDevices;if(!md||!md.getUserMedia){micBlocked();return Promise.resolve();}
  return md.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(function(s){var n=0;try{n=s.getAudioTracks()[0].getSettings().channelCount||0;}catch(e){}s.getTracks().forEach(function(t){t.stop();});updMic();BRM.lastCh=n;}).catch(function(){micBlocked();}).then(brRender);}
function brGum(dev){var a={echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2}};if(dev)a.deviceId={exact:dev};return navigator.mediaDevices.getUserMedia({audio:a});}
/* ---- drummer: Backing Band, drums only, onto track 0 of the timeline ---- */
function brApplyStyle(){var B=GAR.band,G0=BGEN[BRM.st]||BGEN.funk;B.genre=BRM.st;B.meter=G0.m;B.dS=G0.d;B.bS=G0.b;B.kS=G0.k;B.feel=G0.f;B.swing=G0.sw;B.gOn={d:false,b:false,k:false};
  B.dyn=BRM.ld;B.fills=BRM.fills?0.6:0;B.fillEvery=4;B.pen[B.edit]=BRM.cx;}
function brDrums(quiet){if(!ensureAudio())return false;if(seq.on)transportStop();var B=GAR.band,mb=B.mB,mk=B.mK,ok=true;brApplyStyle();bandFix();B.mB=B.mK=true;
  try{
    if(SEC.list.length){SEC.list.forEach(function(s){s.genre=BRM.st;s.cx=BRM.cx;s.ld=BRM.ld;});ok=secBuild(true)!==false;}
    else{/* replace the previous Band room drum region; nothing else on the timeline is touched */
      var old={};daw.clips.forEach(function(c){if(c.br)old[c.p]=1;});daw.clips=daw.clips.filter(function(c){return !c.br;});
      Object.keys(old).forEach(function(pi){var pt=patterns[+pi];pt.drums.forEach(function(a){for(var s=0;s<64;s++)a[s]=false;});pt.notes.forEach(function(n,i){pt.notes[i]=[];});pt.locks={};});
      var N=bandN(),per=Math.max(1,Math.floor(64/N)),bars=BRM.bars,chunks=Math.ceil(bars/per),free=[],prog=bandPart(B.edit),prev=null,pos=0,dy=0.35+0.65*B.dyn;
      for(var i=0;i<patterns.length&&free.length<chunks;i++)if(!patHas(patterns[i]))free.push(i);
      if(free.length<chunks){toast('Not enough empty patterns for the drummer. Clear one in Song.',3000);return false;}
      for(var ck=0;ck<chunks;ck++){var pi=free[ck],pt=patterns[pi],nb=Math.min(per,bars-ck*per);pt.len=nb*N;pt.locks={};pt.drums.forEach(function(a){for(var s=0;s<64;s++)a[s]=false;});
        for(var bb=0;bb<nb;bb++){var gb=ck*per+bb,pb=gb%prog.length,fill=B.fills>0.05&&((gb+1)%B.fillEvery===0||gb===bars-1);
          var pl=bandPlan({c:prog[pb],n:prog[(pb+1)%prog.length],fill:fill,first:gb===0,bar:gb,E:BRM.cx,prev:prev});prev=pl.vLast||pl.vo;
          Object.keys(pl.d).forEach(function(p){Object.keys(pl.d[p]).forEach(function(s){var e=pl.d[p][s],k=bb*N+(+s);if(k<64){pt.drums[+p][k]=Math.round(clamp(e.v*dy*B.lvD,0.05,1)*100)/100;if(e.r>1)pt.locks[p+':'+k]={p:0,l:1,r:e.r};}});});}
        var c=newClip({type:'pat',ti:0,s:pos,l:pt.len,p:pi,o:0});c.br=1;pos+=pt.len;}
      renderPatSegs();}
  }finally{B.mB=mb;B.mK=mk;}
  dawNeed=true;markDirty();if(!quiet)toast('Drummer ready: '+(BGEN[BRM.st]||{}).n+', '+(SEC.list.length?'follows your Song sections':BRM.bars+' bars')+'.',2200);brRender();return ok;}
function brHasDrums(){return daw.clips.some(function(c){return c.type==='pat'&&c.ti===0;});}
function brPlay(){if(!ensureAudio())return;if(seq.on){transportStop();brRender();return;}if(!brHasDrums()&&!brDrums(true))return;daw.play=0;transportStart('arrange');brRender();}
function brTap(){var n=performance.now(),T=BRM.taps;if(T.length&&n-T[T.length-1]>2000)T.length=0;T.push(n);if(T.length>6)T.shift();
  if(T.length>=3){var d=(T[T.length-1]-T[0])/(T.length-1),b=Math.round(60000/d);setParam('bpm',clamp(b,P.bpm.min,P.bpm.max));markDirty();brRender();}}
/* ---- recording: one named audio track per instrument, armed alone ---- */
function brTrack(inst){var nm=BRINST[inst].n,ti=-1;tracks.forEach(function(t,i){if(ti<0&&t.kind==='audio'&&t.name===nm)ti=i;});
  if(ti<0){ti=addAudioTrack(nm,true);if(ti<0)return -1;var t=tracks[ti];t.rev=0;t.dly=0;t.fx=false;applyMix();}return ti;}
function brRecord(inst){if(!ensureAudio())return;if(arr.rec){transportStop();brRender();return;}
  if(!brHasDrums()&&!brDrums(true))return;var ti=brTrack(inst);if(ti<0)return;var p=brPref(inst);
  tracks.forEach(function(t,i){if(t.kind==='audio')t.arm=i===ti;});tracks[ti].inCh=p.ch||'L';daw.lane=ti;
  if(BRM.takes>0){var a=0;daw.loop={on:true,a:a,b:a+BRM.tBars*16};daw.play=a;}else{daw.loop.on=false;daw.play=0;}
  var keepIn=audioInId,keepOff=daw.offMs,keepMon=daw.mon;
  brInputs().then(function(l){if(!brIsOpen())return;var dev=brPrefer(l,inst);if(dev){p.dev=dev;brSave();}
    if(dev)audioInId=dev;if(BRM.lat[dev||'default']!=null)daw.offMs=BRM.lat[dev||'default'];daw.mon=!!(BRM.mon&&VT.hp);
    try{dawRecord(true);}finally{audioInId=keepIn;}BRM.recInst=inst;BRM.keepOff=keepOff;BRM.keepMon=keepMon;
    if(BRM.takes>0)brTakeWatch(BRM.takes);brRender();renderDawHeads();});}
/* loop takes: stop right after pass n ends. dawRecord opens the input asynchronously, so arr.rec appears later: wait for it
   (the old watcher saw no arr.rec on its first tick, cleared itself and the loop recorded forever) */
function brTakeWatch(n){clearInterval(BRM.tw);var seen=null,t0=Date.now();BRM.tw=setInterval(function(){var R=arr.rec;
  if(!R||(seen&&R!==seen)){if(seen||Date.now()-t0>20000){clearInterval(BRM.tw);BRM.tw=null;brAfter();}return;}seen=R;
  if(R.cyc&&R.cyc.length>n){var tj=R.cyc[n].t,cl=(daw.loop.b-daw.loop.a)*stepDur();/* wait until the end of pass n has really come in (input latency), well before a pass n+1 counts */
    if(ctx.currentTime>=tj+Math.min((R.lat||0)+0.1,cl*0.2))transportStop();}},20);}
function brAfter(){if(BRM.keepOff!=null){daw.offMs=BRM.keepOff;daw.mon=BRM.keepMon;BRM.keepOff=null;}brRender();}
/* takes: pick one, the others stay on the clip; undoable like any edit */
function brTakeClip(inst){var nm=BRINST[inst||BRM.recInst||'guitar'].n,c=null;daw.clips.forEach(function(x){if(x.type==='aud'&&tracks[x.ti]&&tracks[x.ti].name===nm&&x.takes&&x.takes.length>1)c=x;});return c;}
function brPickTake(id,k){var c=daw.clips.filter(function(x){return x.id===id;})[0];if(!c||!c.takes||!c.takes[k])return false;c.buf=c.takes[k];dawNeed=true;markDirty();try{renderInsp();}catch(e){}brRender();return true;}
/* ---- latency calibration: clicks out, the same clicks back in; the median lag is stored for that input ---- */
function brCalibrate(inst){if(!ensureAudio())return;if(arr.rec||BRM.cal)return;var p=brPref(inst||'guitar');
  brInputs().then(function(l){var dev=brPrefer(l,inst||'guitar');return brGum(dev).then(function(st){return loadInWorklet().then(function(){return {st:st,dev:dev};});});}).then(function(o){
    var st=o.st,sr=ctx.sampleRate,src=ctx.createMediaStreamSource(st),ch=[],node,z=G(0),C=BRM.cal={st:st};
    if(inModOk){node=new AudioWorkletNode(ctx,'ecou-in',{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:'explicit'});node.port.onmessage=function(e){ch.push(e.data);};}
    else{node=ctx.createScriptProcessor(4096,2,2);var cnt=null;node.onaudioprocess=function(ev){var ib=ev.inputBuffer;if(cnt==null)cnt=Math.round(ctx.currentTime*sr)-4096;ch.push({f:cnt,l:new Float32Array(ib.getChannelData(0))});cnt+=ib.length;};}
    src.connect(node);node.connect(z);z.connect(ctx.destination);
    var t0=ctx.currentTime+0.4,K=6,ts=[],cg=ctx.createGain(),d0=tracks[0]&&tracks[0].n&&!tracks[0].mute?tracks[0].n.in:null;
    /* clicks take the drummer's own path (track + master processing have look-ahead), so the measured lag is what a take really sees */
    cg.connect(d0||ctx.destination);
    for(var i=0;i<K;i++){var tc=t0+i*0.5,os=ctx.createOscillator(),g=ctx.createGain();os.frequency.value=1500;g.gain.setValueAtTime(0.9,tc);g.gain.exponentialRampToValueAtTime(0.001,tc+0.03);os.connect(g);g.connect(cg);os.start(tc);os.stop(tc+0.04);ts.push(tc);}
    toast('Calibrating: keep the output near the input (or loop the headphone out back into the interface).',2600);
    setTimeout(function(){try{src.disconnect();node.disconnect();z.disconnect();cg.disconnect();}catch(e){}st.getTracks().forEach(function(t){t.stop();});BRM.cal=null;updMic();
      if(!ch.length){toast('Calibration heard nothing.',2400);return;}var F0=ch[0].f,last=ch[ch.length-1],n=last.f+last.l.length-F0,x=new Float32Array(n);ch.forEach(function(c){var off=c.f-F0;if(off>=0&&off+c.l.length<=n)x.set(c.l,off);});
      var lags=[];ts.forEach(function(tc){var a=Math.round(tc*sr)-F0,b=a+Math.round(0.45*sr),m=0,i;if(a<0||b>n)return;for(i=a;i<b;i++)m=Math.max(m,Math.abs(x[i]));if(m<0.02)return;for(i=a;i<b;i++)if(Math.abs(x[i])>m*0.35){lags.push((i-a)/sr);break;}});
      if(lags.length<3){toast('Calibration could not hear the clicks clearly. Turn the output up or use a loopback cable.',3200);BRM.calLast=null;brRender();return;}
      lags.sort(function(a,b){return a-b;});var lag=lags[lags.length>>1],sl=0;try{var s2=st.getAudioTracks()[0].getSettings();if(s2&&typeof s2.latency==='number')sl=s2.latency;}catch(e){}
      var off=Math.round((lag-sl-recLatency())*10000)/10;BRM.lat[o.dev||'default']=off;BRM.calLast={lag:lag,off:off,n:lags.length};brSave();
      toast('Latency '+Math.round(lag*1000)+' ms measured and stored for this input.',2600);brRender();},Math.round((0.4+K*0.5+0.6)*1000));
  }).catch(function(){BRM.cal=null;micBlocked();});}
/* ---- tuner: YIN detectPitch on the selected input ---- */
var BRTUNE={std:['Standard',[40,45,50,55,59,64]],dropd:['Drop D',[38,45,50,55,59,64]],bass:['Bass EADG',[28,33,38,43]]};
function brTuneRead(d,sr,set){var pk=0,i;for(i=0;i<d.length;i++)pk=Math.max(pk,Math.abs(d[i]));if(pk<1e-4)return null;
  if(pk<0.5){var g=0.5/pk,e=new Float32Array(d.length);for(i=0;i<d.length;i++)e[i]=d[i]*g;d=e;}/* quiet DI signals: normalise before YIN */
  var hz=detectPitch(d,sr);if(!hz)return null;var m=69+12*Math.log(hz/440)/Math.LN2,r=Math.round(m),strs=(BRTUNE[set||'std']||BRTUNE.std)[1],near=strs.reduce(function(a,s){return Math.abs(s-m)<Math.abs(a-m)?s:a;},strs[0]);
  return {hz:hz,midi:r,note:nname(r),cents:Math.round((m-r)*1000)/10,str:nname(near),strC:Math.round((m-near)*1000)/10};}
function brTunerToggle(inst){if(BRM.tun){brTunerStop();return;}if(!ensureAudio())return;var set=inst==='bass'?'bass':(BRM.tset||'std');
  brInputs().then(function(l){return brGum(brPrefer(l,inst||'guitar'));}).then(function(st){var src=ctx.createMediaStreamSource(st),an=ctx.createAnalyser();an.fftSize=4096;src.connect(an);
    var buf=new Float32Array(4096),T=BRM.tun={st:st,src:src,an:an,set:set};
    T.timer=setInterval(function(){an.getFloatTimeDomainData(buf);var pk=0;for(var i=0;i<buf.length;i++)pk=Math.max(pk,Math.abs(buf[i]));var r=pk>0.01?brTuneRead(buf,ctx.sampleRate,T.set):null;brTunerShow(r,pk);},90);brRender();
  }).catch(function(){micBlocked();});}
function brTunerStop(){var T=BRM.tun;if(!T)return;clearInterval(T.timer);try{T.src.disconnect();}catch(e){}T.st.getTracks().forEach(function(t){t.stop();});BRM.tun=null;updMic();brRender();}
function brTunerShow(r,pk){var e=$('#brTun');if(!e)return;var lv=$('#brLv');if(lv){lv.style.width=Math.round(clamp((20*Math.log10(pk+1e-6)+60)/60,0,1)*100)+'%';lv.parentNode.classList.toggle('clip',pk>0.98);}
  var w=$('#brClip');if(w)w.hidden=!(pk>0.98);if(!r){$('#brTunN').textContent='—';return;}
  $('#brTunN').textContent=r.str+' '+(r.strC>0?'+':'')+r.strC.toFixed(1)+' ¢';$('#brNeedle').style.transform='rotate('+clamp(r.strC,-50,50)*0.9+'deg)';$('#brTunN').classList.toggle('ok',Math.abs(r.strC)<3);}
/* ---- UI ---- */
function brSel(o,v){return o.map(function(x){return '<option value="'+escapeH(x[0])+'"'+(x[0]===v?' selected':'')+'>'+escapeH(x[1])+'</option>';}).join('');}
function brRender(){var w=$('#brCard');if(!w)return;var recI=arr.rec&&BRM.recInst,play=seq.on&&!arr.rec;
  var h='<div class="row"><span class="kicker">Band room</span><span class="mu">drummer + your takes</span><button class="mv" id="brClose" aria-label="Close Band room" style="margin-left:auto;width:auto;padding:0 10px">Close</button></div>'+
  '<div class="br-drum"><div class="row" style="gap:8px;flex-wrap:wrap"><label class="mu" for="brSt">Style</label><select id="brSt" class="dsel">'+brSel(BRSTY,BRM.st)+'</select>'+
  '<div class="tempo" role="group" aria-label="Tempo"><button class="mv" id="brBpmDn" aria-label="Tempo down">−</button><button class="tbpm" id="brTap" aria-label="Tap tempo"><b id="brBpm">'+Math.round(P.bpm.v)+'</b><small>BPM · tap</small></button><button class="mv" id="brBpmUp" aria-label="Tempo up">+</button></div></div>'+
  '<label class="br-sl">Simple<input type="range" id="brCx" min="0" max="1" step="0.05" value="'+BRM.cx+'" aria-label="Simple to complex">Complex</label>'+
  '<label class="br-sl">Quiet<input type="range" id="brLd" min="0" max="1" step="0.05" value="'+BRM.ld+'" aria-label="Quiet to loud">Loud</label>'+
  '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="mv ms tgl" id="brFills" aria-pressed="'+BRM.fills+'">Fills</button><button class="mv ms tgl" id="brCount" aria-pressed="'+!!daw.count+'">Count-in</button>'+
  '<button class="btn" id="brMake">'+(brHasDrums()?'Update drummer':'Make drummer')+'</button><button class="btn primary" id="brPlay">'+(play?'■ Stop':'▶ Play')+'</button></div></div>'+
  '<div class="br-rec">'+['voice','guitar','bass'].map(function(k){return '<button class="btn rec br-big" data-brrec="'+k+'"'+(recI===k?' aria-pressed="true"':'')+'>'+(recI===k?'■ Stop '+BRINST[k].n.toLowerCase():'● Record '+BRINST[k].n.toLowerCase())+'</button>';}).join('')+'</div>'+
  '<div class="row" style="gap:8px;flex-wrap:wrap"><label class="mu" for="brTk">Takes</label><select id="brTk" class="dsel">'+brSel([['0','One pass'],['2','Loop ×2'],['3','Loop ×3'],['4','Loop ×4']],String(BRM.takes))+'</select><select id="brTkB" class="dsel" aria-label="Loop length">'+brSel([['4','4 bars'],['8','8 bars']],String(BRM.tBars))+'</select></div>';
  var tc=brTakeClip();if(tc){var k0=tc.takes.indexOf(tc.buf);h+='<div class="row" style="gap:6px;flex-wrap:wrap" id="brTakes"><span class="mu">'+escapeH(tracks[tc.ti].name)+' takes</span>'+tc.takes.map(function(b,k){return '<button class="gx-chip" data-brtk="'+k+'" data-cid="'+tc.id+'" aria-pressed="'+(k===k0)+'">Take '+(k+1)+'</button>';}).join('')+'</div>';}
  h+='<details class="br-adv"'+(BRM.advOpen?' open':'')+'><summary>Inputs, tuner, latency and monitoring</summary>'+
  ['voice','guitar','bass'].map(function(k){var p=brPref(k);return '<div class="row" style="gap:6px;flex-wrap:wrap"><b style="min-width:52px">'+BRINST[k].n+'</b><select class="dsel" data-brdev="'+k+'" aria-label="'+BRINST[k].n+' input"><option value="">Automatic (USB first)</option>'+(BRM.devs||[]).map(function(d){return '<option value="'+escapeH(d.deviceId)+'"'+(d.deviceId===p.dev?' selected':'')+'>'+escapeH(d.label||'Input')+(BTRE.test(d.label||'')&&!/bluetooth/i.test(d.label||'')?' (Bluetooth)':'')+'</option>';}).join('')+'</select><select class="dsel" data-brch="'+k+'" aria-label="'+BRINST[k].n+' channel">'+brSel(BRCH,p.ch)+'</select></div>';}).join('')+
  '<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="brList">List inputs</button><button class="btn" id="brCal">Calibrate latency</button><span class="mu" id="brCalR">'+(BRM.calLast?'last: '+Math.round(BRM.calLast.lag*1000)+' ms':'')+'</span></div>'+
  '<div class="br-tun"><button class="btn" id="brTunB">'+(BRM.tun?'Stop tuner':'Tuner + input meter')+'</button><select id="brTset" class="dsel" aria-label="Tuning">'+brSel(Object.keys(BRTUNE).map(function(k){return [k,BRTUNE[k][0]];}),BRM.tset||'std')+'</select>'+
  (BRM.tun?'<div id="brTun"><div class="br-dial"><i id="brNeedle"></i></div><b id="brTunN">—</b><div class="rlvl"><i id="brLv" style="width:0"></i></div><span class="mu" id="brClip" hidden>Clipping: lower the processor output</span></div>':'')+'</div>'+
  '<label class="row" style="gap:8px"><input type="checkbox" id="brMon"'+(BRM.mon?' checked':'')+'> Hear myself through Ecou</label><p class="note">Off by default. Ecou adds about '+Math.round(((ctx&&recLatency())||0.02)*1000)+' ms; for zero delay listen through your processor\'s or interface\'s headphone output (direct monitoring). Bluetooth headphones add ~200 ms.</p></details>'+
  '<div class="row" style="gap:8px"><button class="btn" id="brMix">Mix it</button><button class="btn" id="brMaster">Master it</button></div>';
  w.innerHTML=h;brBind(w);brLib();brMixRender();}
function brBind(w){function on(q,ev,fn){$$(q).forEach(function(e){e.addEventListener(ev,fn);});}
  on('#brClose','click',function(){brClose();});
  on('#brSt','change',function(){BRM.st=this.value;if(brHasDrums())brDrums(true);brRender();});
  on('#brCx','change',function(){BRM.cx=+this.value;if(brHasDrums())brDrums(true);});on('#brLd','change',function(){BRM.ld=+this.value;if(brHasDrums())brDrums(true);});
  on('#brFills','click',function(){BRM.fills=!BRM.fills;if(brHasDrums())brDrums(true);brRender();});on('#brCount','click',function(){daw.count=!daw.count;try{updDawTr();}catch(e){}brRender();});
  on('#brBpmDn','click',function(){setParam('bpm',P.bpm.v-1);markDirty();brRender();});on('#brBpmUp','click',function(){setParam('bpm',P.bpm.v+1);markDirty();brRender();});on('#brTap','click',brTap);
  on('#brMake','click',function(){brDrums();});on('#brPlay','click',brPlay);
  on('[data-brrec]','click',function(){var k=this.getAttribute('data-brrec');if(arr.rec){transportStop();brRender();return;}if(BRM.mon&&!VT.hp)hpAsk('Hear yourself while recording?',function(){brRecord(k);},function(){BRM.mon=false;brRecord(k);});else brRecord(k);});
  on('#brTk','change',function(){BRM.takes=+this.value;});on('#brTkB','change',function(){BRM.tBars=+this.value;});
  on('[data-brtk]','click',function(){brPickTake(+this.getAttribute('data-cid'),+this.getAttribute('data-brtk'));});
  on('.br-adv','toggle',function(){BRM.advOpen=this.open;});
  on('[data-brdev]','change',function(){brPref(this.getAttribute('data-brdev')).dev=this.value;brSave();});
  on('[data-brch]','change',function(){var k=this.getAttribute('data-brch');brPref(k).ch=this.value;brSave();tracks.forEach(function(t){if(t.kind==='audio'&&t.name===BRINST[k].n)t.inCh=brPref(k).ch;});});
  on('#brList','click',function(){brLabels().then(function(){return brInputs();}).then(function(l){BRM.devs=l;brRender();});});
  on('#brCal','click',function(){brCalibrate('guitar');});on('#brTunB','click',function(){brTunerToggle(BRM.tset==='bass'?'bass':'guitar');});on('#brTset','change',function(){BRM.tset=this.value;if(BRM.tun)BRM.tun.set=this.value;});
  on('#brMon','change',function(){var c=this;if(c.checked)hpAsk('Hear yourself through Ecou?',function(){BRM.mon=true;brSave();btMonHint();},function(){BRM.mon=false;c.checked=false;});else{BRM.mon=false;brSave();}});
  on('#brMix','click',function(){navGo('mix');});on('#brMaster','click',function(){navGo('mix');try{subGo('doctor');}catch(e){}});}
/* library column (desktop: left panel; phone: inside the card) */
function brLib(){var e=$('#brLib');if(!e)return;
  e.innerHTML='<div class="kicker">Drummer styles</div><div class="br-list">'+BRSTY.map(function(s){return '<button data-brst="'+s[0]+'" aria-pressed="'+(s[0]===BRM.st)+'">'+s[1]+'</button>';}).join('')+'</div>'+
  '<div class="kicker">Presets</div><div class="br-list">'+BRPRE.map(function(p,i){return '<button data-brpre="'+i+'">'+p[0]+'</button>';}).join('')+'</div>'+
  '<div class="kicker">Kits</div><div class="br-list">'+GKITS.map(function(k){return '<button data-brkit="'+k[0]+'" aria-pressed="'+(GAR.kit===k[0])+'">'+escapeH(k[1])+'</button>';}).join('')+'</div>';
  $$('#brLib [data-brst]').forEach(function(b){b.addEventListener('click',function(){BRM.st=b.getAttribute('data-brst');brDrums(true);brRender();});});
  $$('#brLib [data-brpre]').forEach(function(b){b.addEventListener('click',function(){var p=BRPRE[+b.getAttribute('data-brpre')];BRM.cx=p[1];BRM.ld=p[2];brDrums(true);brRender();});});
  $$('#brLib [data-brkit]').forEach(function(b){b.addEventListener('click',function(){ensureAudio();var k=b.getAttribute('data-brkit');try{loadKit(k);GAR.kit=k;}catch(x){}brRender();});});}
/* drummer editor: per-piece mix (multiplies pad levels in trigPad), room = drum reverb send */
function brMixRender(){var e=$('#brMixEd');if(!e)return;var m=GAR.band.pmix||(GAR.band.pmix={}),t0=tracks[0];
  e.innerHTML='<div class="row"><span class="kicker">Drummer mix</span><span class="mu">per piece</span></div><div class="br-knobs">'+BRPC.map(function(p){var v=m[p[0]]==null?1:m[p[0]];return '<label>'+p[1]+'<input type="range" min="0" max="1.5" step="0.05" value="'+v+'" data-brpc="'+p[0]+'" aria-label="'+p[1]+' level"></label>';}).join('')+
  '<label>Compression<input type="range" min="0" max="1" step="0.05" value="'+(t0?t0.comp||0:0)+'" id="brComp" aria-label="Drum compression amount"></label>'+
  '<label>Room<input type="range" min="0" max="1" step="0.05" value="'+(t0?t0.room||0:0)+'" id="brRoom" aria-label="Room"></label></div>';
  $$('#brMixEd [data-brpc]').forEach(function(r){r.addEventListener('input',function(){m[r.getAttribute('data-brpc')]=+r.value;});r.addEventListener('change',markDirty);});
  var cp=$('#brComp');if(cp)cp.addEventListener('input',function(){if(tracks[0]){tracks[0].comp=+cp.value;applyMix();}});if(cp)cp.addEventListener('change',function(){markDirty();try{renderMixer();}catch(e){}});
  var rm=$('#brRoom');if(rm)rm.addEventListener('input',function(){var t=tracks[0];if(t){t.room=+rm.value;if(t.n)applyStrip(t);markDirty();}});}
function brOpen(){ensureAudio();showTab('t-daw');document.body.classList.add('br-on');var c=$('#brCard');if(c){c.hidden=false;$('#brLib').hidden=false;$('#brMixEd').hidden=false;}
  brInputs().then(function(l){BRM.devs=l;brRender();});brRender();setTimeout(brFit,60);}
function brIsOpen(){var c=$('#brCard');return !!(c&&!c.hidden);}
function brInputLost(id){var ch=false;Object.keys(BRM.inst).forEach(function(k){if(BRM.inst[k]&&BRM.inst[k].dev===id){BRM.inst[k].dev='';ch=true;}});if(ch)brSave();brInputs().then(function(l){BRM.devs=l;brRender();});}
/* closing keeps a running take (stopped and placed like Stop does) and releases the input */
function brClose(){if(BRM.tun)brTunerStop();clearInterval(BRM.tw);BRM.tw=null;if(arr.rec){try{transportStop();}catch(e){}}brAfter();try{micSweep();}catch(e){}document.body.classList.remove('br-on');['#brCard','#brLib','#brMixEd'].forEach(function(q){var e=$(q);if(e)e.hidden=true;});setTimeout(brFit,60);}
function initBandRoom(){var tab=$('#t-daw');if(!tab)return;
  var lib=document.createElement('div');lib.id='brLib';lib.className='card br-lib';lib.hidden=true;
  var card=document.createElement('div');card.id='brCard';card.className='card br-card';card.hidden=true;
  var ed=document.createElement('div');ed.id='brMixEd';ed.className='card br-mixed';ed.hidden=true;
  var side=document.createElement('div');side.id='brSide';side.appendChild(lib);side.appendChild(card);var hd=tab.firstElementChild;tab.insertBefore(side,hd.nextSibling);
  window.addEventListener('resize',function(){clearTimeout(brFit.t);brFit.t=setTimeout(brFit,120);});var ins=$('#dawInsp');ins.parentNode.insertBefore(ed,ins.nextSibling);
  window.addEventListener('pagehide',function(){if(BRM.tun)brTunerStop();});
  /* export from the tracks view: once the WAV is saved the Take ready sheet closes and the view returns to the top */
  var ts=$('#takeSave'),tc=$('#takeClose');if(ts)ts.addEventListener('click',function(){if(!brIsOpen())return;setTimeout(function(){if($('#take').classList.contains('show'))closeOverlay('take');setTimeout(brFit,60);},350);});
  if(tc)tc.addEventListener('click',function(){if(brIsOpen())setTimeout(brFit,60);});
  setInterval(function(){if(!$('#brCard')||$('#brCard').hidden)return;var rec=!!arr.rec,pl=!!seq.on;if(rec!==BRM._r||pl!==BRM._p){BRM._r=rec;BRM._p=pl;if(!rec&&BRM.keepOff!=null)brAfter();else brRender();}},250);}
/* desktop tracks view: timeline gets every pixel between the transport bar and a ~30 % editor, so nothing needs scrolling */
function brFit(){var t=$('#t-daw');if(!t)return;var desk=document.body.classList.contains('br-on')&&innerWidth>=900&&!!(window.matchMedia&&matchMedia('(pointer:fine)').matches),fine=desk;DLH=fine?40:64;var side=$('#brSide');
  if(!desk){t.style.removeProperty('--brTl');t.style.removeProperty('--brEd');t.style.removeProperty('--brSideH');if(side)side.style.gridRow='';}
  else{var m=$('main');if(m)m.scrollTop=0;var nav=$('[data-nav="home"]'),nb=nav?nav.getBoundingClientRect().top:innerHeight,top=t.getBoundingClientRect().top,bar=t.querySelector('#t-daw>.card:not(#dawInsp):not(#brMixEd)'),bh=bar?bar.offsetHeight:0,
    ed=Math.round(innerHeight*(fine?0.2:0.28)),tl=Math.max(180,Math.floor(nb-top-bh-ed-24));t.style.setProperty('--brTl',tl+'px');t.style.setProperty('--brEd',ed+'px');
    /* the side column spans every row (export cards below included) and stays in view while the page scrolls */
    if(side){var k=0;Array.prototype.forEach.call(t.children,function(c){if(c!==side&&c.id!=='brMixEd'&&getComputedStyle(c).display!=='none')k++;});side.style.gridRow='1 / span '+Math.max(3,k);t.style.setProperty('--brSideH',Math.max(300,Math.floor(nb-top-12))+'px');}}
  try{resizeDaw();dawNeed=true;}catch(e){}}
