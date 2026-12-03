/* ---------- FM-1 PROBE: advanced diagnostics (Instr. → M-VAVE FM-1 → Advanced). Read-only by default. ----------
   Every outgoing byte goes through pbSend(), which classifies it against a whitelist:
   - SysEx: ONLY Universal Identity Request (F0 7E 7F 06 01 F7) and the DX7 dump requests F0 43 2n 00 F7 (voice) / F0 43 2n 09 F7 (bank).
     Anything else starting with F0 (parameter writes, bulk dumps, M-VAVE update/bootloader traffic) is refused and logged.
   - System common/realtime (F1–FF, incl. reset FF): refused.
   - CC: only from the sweep, values 32–96, never bank select / data entry / NRPN / RPN / channel mode (0,6,32,38,96–101,120–127).
   - Program change: only after the user confirms.   - Note on/off: test notes only. */
var PB={acc:null,inp:null,out:null,t0:performance.now(),log:[],sent:[],blocked:[],rt:{clock:0,sense:0},sysex:null,id:null,dumps:[],pc:null,
  listen:[],step:-1,sweep:[],swI:-1,swList:[],audio:null,busy:false,wait:null,ports:{inputs:[],outputs:[]},ran:false};
var PB_ID=[0xF0,0x7E,0x7F,0x06,0x01,0xF7],PB_CC_DENY=[0,6,32,38,96,97,98,99,100,101,120,121,122,123,124,125,126,127],PB_RE=/fm-?1|m-?vave/i;
var PB_STEPS=[['keys','Play a few keys, lowest to highest, first softly, then hard.'],['knob1','Turn knob 1 slowly from minimum to maximum.'],['knob2','Turn knob 2 slowly from minimum to maximum.'],
  ['knob3','Turn knob 3 slowly from minimum to maximum.'],['knob4','Turn knob 4 slowly from minimum to maximum.'],['encoder','Turn the main dial/encoder both ways, then press it if it clicks.'],
  ['buttons','Press each button once, left to right (remember the order).'],['preset','Change the preset on the FM-1 itself (one step up, one step down).'],
  ['fx','Open an effect page on the FM-1 and change one effect value.'],['other','Move anything else: sliders, touch strip, Shift + knob combinations.']];
function pbHex(d){return Array.prototype.map.call(d,function(x){return ('0'+(x&255).toString(16)).slice(-2);}).join(' ');}
function pbNow(){return Math.round((performance.now()-PB.t0)*10)/10;}
function pbSleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function pbClass(b){if(!b||!b.length)return 'blocked';var s=b[0];
  if(s===0xF0){if(b.length===6&&PB_ID.every(function(x,i){return b[i]===x;}))return 'identity';
    if(b.length===5&&b[1]===0x43&&(b[2]&0xF0)===0x20&&b[4]===0xF7){if(b[3]===0x00)return 'dump-voice';if(b[3]===0x09)return 'dump-bank';}return 'blocked';}
  if(s>=0xF0||s<0x80)return 'blocked';var ty=s&0xF0;
  if(ty===0xB0&&b.length===3)return PB_CC_DENY.indexOf(b[1])>=0||b[2]<32||b[2]>96?'blocked':'cc';
  if(ty===0xC0&&b.length===2)return 'pc';
  if((ty===0x90||ty===0x80)&&b.length===3)return 'note';
  return 'blocked';}
function pbSend(bytes,o){o=o||{};var b=Array.prototype.slice.call(bytes),k=pbClass(b),why='';
  if(k==='pc'&&!o.confirmed){k='blocked';why='program change without confirmation';}
  if(k==='cc'&&!o.sweep){k='blocked';why='CC outside the sweep';}
  if(k==='blocked'){PB.blocked.push({t:pbNow(),hex:pbHex(b),why:why||'not on the whitelist'});pbLogAdd('blocked',b);pbSummary();return false;}
  if(!PB.out)return false;
  try{PB.out.send(new Uint8Array(b));}catch(e){PB.blocked.push({t:pbNow(),hex:pbHex(b),why:'send failed: '+e.message});return false;}
  PB.sent.push({t:pbNow(),hex:pbHex(b),kind:k});pbLogAdd('out',b);return true;}
function pbLogAdd(dir,d){var e={t:pbNow(),dir:dir,hex:pbHex(d.length>48?Array.prototype.slice.call(d,0,48):d)+(d.length>48?' … ('+d.length+' bytes)':''),len:d.length};
  if(PB.step>=0&&PB.step<PB_STEPS.length&&dir==='in')e.step=PB_STEPS[PB.step][0];if(PB.swI>=0&&PB.swList[PB.swI]&&dir!=='in')e.sweep='cc'+PB.swList[PB.swI].cc;
  PB.log.push(e);if(PB.log.length>3000)PB.log.shift();var el=$('#pbLog');
  if(el){var ln=(e.t/1000).toFixed(3)+'s '+(dir==='in'?'← ':dir==='out'?'→ ':'✕ blocked ')+e.hex;el.textContent=(ln+'\n'+el.textContent).slice(0,6000);}}
function pbName(p){return p?(p.name||'?')+(p.manufacturer?' ('+p.manufacturer+')':''):'';}
function pbPorts(){var a=PB.acc;if(!a)return;var ins=[],outs=[];a.inputs.forEach(function(x){ins.push(x);});a.outputs.forEach(function(x){outs.push(x);});
  PB.ports={inputs:ins.map(function(x){return {id:x.id,name:x.name,manufacturer:x.manufacturer,version:x.version,state:x.state};}),outputs:outs.map(function(x){return {id:x.id,name:x.name,manufacturer:x.manufacturer,version:x.version,state:x.state};})};
  var fill=function(sel,list,cur){var s=$(sel);s.innerHTML='';var o0=document.createElement('option');o0.value='';o0.textContent=list.length?'— none —':'no ports found';s.appendChild(o0);
    list.forEach(function(x){var o=document.createElement('option');o.value=x.id;o.textContent=pbName(x)+(PB_RE.test(x.name||'')?' ★':'');s.appendChild(o);});
    var pick=cur&&list.filter(function(x){return x.id===cur.id;})[0]||list.filter(function(x){return PB_RE.test(x.name||'');})[0]||null;s.value=pick?pick.id:'';return pick;};
  pbUseIn(fill('#pbIn',ins,PB.inp));PB.out=fill('#pbOut',outs,PB.out);pbUi();}
function pbUseIn(p){if(PB.inp===p)return;if(PB.inp)try{PB.inp.removeEventListener('midimessage',pbOnMsg);}catch(e){}PB.inp=p||null;if(PB.inp)PB.inp.addEventListener('midimessage',pbOnMsg);}
function pbConnect(){ensureAudio();if(!navigator.requestMIDIAccess){toast('MIDI needs Chrome (Android or desktop).',3000);return;}
  var done=function(acc,sx){PB.acc=acc;PB.sysex=sx;acc.onstatechange=pbPorts;pbPorts();fm1.probe=true;
    toast((PB.out||PB.inp?'Ports found'+(PB.inp&&PB_RE.test(PB.inp.name)?': FM-1 selected':'. Pick the FM-1 if it isn’t selected'):'No MIDI ports. Plug the FM-1 in over USB-C and tap again.')+(sx?'':' (SysEx not allowed: identity/dump tests are off)'),3200);};
  navigator.requestMIDIAccess({sysex:true}).then(function(a){done(a,true);}).catch(function(){navigator.requestMIDIAccess().then(function(a){done(a,false);}).catch(function(e){toast('MIDI was not allowed: '+(e&&e.message||e),3000);});});}
function pbUi(){var on=!!PB.out,busy=PB.busy;$('#pbRun').disabled=!on||busy||!PB.sysex;$('#pbPc').disabled=!on||busy;$('#pbLs').disabled=!PB.inp||busy&&PB.step<0;$('#pbSw').disabled=!on||busy;
  var lst=PB.step>=0;$('#pbNext').hidden=!lst;$('#pbSkip').hidden=!lst;$('#pbLs').textContent=lst?'Stop listening':(PB.listen.length?'Listen again':'Start listening');
  var sw=PB.swI>=0;['#pbYes','#pbNo','#pbAgain','#pbSwStop'].forEach(function(s){$(s).hidden=!sw;});$('#pbSw').hidden=sw;pbSummary();}
/* ---- incoming ---- */
function pbParseId(d){if(d.length<13||d[0]!==0xF0||d[1]!==0x7E||d[3]!==0x06||d[4]!==0x02)return null;var i=5,man;
  if(d[5]===0){man=[0,d[6],d[7]];i=8;}else{man=[d[5]];i=6;}
  var w=function(a,b){return (a|(b<<7));};return {deviceId:d[2],manufacturer:pbHex(man),family:w(d[i],d[i+1]),model:w(d[i+2],d[i+3]),version:pbHex(Array.prototype.slice.call(d,i+4,i+8)),raw:pbHex(d)};}
function pbOnMsg(e){var d=e.data;if(!d||!d.length)return;var s=d[0];if(s===0xF8){PB.rt.clock++;return;}if(s===0xFE){PB.rt.sense++;return;}
  pbLogAdd('in',d);if(PB.wait)PB.wait.got.push(Array.prototype.slice.call(d));
  if(PB.step>=0&&PB.step<PB_STEPS.length){var L=PB.listen[PB.listen.length-1],st=L.steps[PB.step],ty=s&0xF0,ch=(s&15)+1,typ,num=null,val=null;
    if(s===0xF0){typ='sysex';num=d.length;}else if(s>0xF0){typ='system';num=s;}else if(ty===0xB0){typ='cc';num=d[1];val=d[2];}else if(ty===0x90||ty===0x80){typ=ty===0x90&&d[2]?'note':'note-off';num=d[1];val=d[2];}
    else if(ty===0xC0){typ='program';num=d[1];}else if(ty===0xE0){typ='pitchbend';val=d[1]|(d[2]<<7);}else if(ty===0xD0){typ='aftertouch';val=d[1];}else if(ty===0xA0){typ='poly-aftertouch';num=d[1];val=d[2];}else typ='other';
    if(typ==='note-off')return pbStepTx();
    var key=typ+'|'+ch+'|'+num,c=st.controls[key]||(st.controls[key]={type:typ,channel:ch,number:num,min:val,max:val,count:0,first:pbNow()});c.count++;if(val!=null){c.min=c.min==null?val:Math.min(c.min,val);c.max=c.max==null?val:Math.max(c.max,val);}
    if(typ==='sysex')c.sample=pbHex(d.length>24?Array.prototype.slice.call(d,0,24):d);st.msgs++;pbStepTx();}}
/* ---- 2: safe probe (identity + documented dump requests) ---- */
function pbCollect(ms){PB.wait={got:[]};return pbSleep(ms).then(function(){var g=PB.wait.got;PB.wait=null;return g;});}
function pbRun(){if(PB.busy||!PB.out)return;PB.busy=true;PB.ran=true;pbUi();var ch=+$('#pbCh').value-1;$('#pbRun').textContent='Probing…';
  pbSend(PB_ID);pbCollect(1500).then(function(g){var r=null;g.forEach(function(d){r=r||pbParseId(d);});PB.id={sent:pbHex(PB_ID),reply:r,otherReplies:g.filter(function(d){return !pbParseId(d);}).map(pbHex).slice(0,10)};
    var req=[[0x00,'voice','DX7 single voice dump request'],[0x09,'bank','DX7 32-voice bank dump request']];PB.dumps=[];
    return req.reduce(function(p,q){return p.then(function(){var m=[0xF0,0x43,0x20|(ch&15),q[0],0xF7];pbSend(m);return pbCollect(q[1]==='bank'?3500:2000).then(function(g){
      var sx=g.filter(function(d){return d[0]===0xF0;}),bytes=sx.reduce(function(a,d){return a+d.length;},0),names=[];
      sx.forEach(function(d){try{FMC.parseSyx(new Uint8Array(d)).forEach(function(v){names.push(FMC.name(v));});}catch(e){}});
      PB.dumps.push({kind:q[1],what:q[2],sent:pbHex(m),replied:sx.length>0,replyBytes:bytes,replyHeads:sx.map(function(d){return pbHex(d.slice(0,8));}).slice(0,4),voices:names.length,names:names.slice(0,32)});});});},Promise.resolve());})
  .then(function(){PB.busy=false;$('#pbRun').textContent='2 · Run safe probe again';pbUi();toast('Probe done. See the summary below.',2200);});}
/* ---- program change round trip (asks first) ---- */
function pbPc(){if(!PB.out||PB.busy)return;var ch=+$('#pbCh').value,n=+$('#pbPcN').value;
  if(!confirm('Program change test\n\nEcou will switch the FM-1 (channel '+ch+') to preset '+n+'. Nothing is stored or overwritten, but unsaved edits on the FM-1’s current sound may be lost.\n\nContinue?'))return;
  PB.busy=true;pbUi();pbSend([0xC0|((ch-1)&15),(n-1)&127],{confirmed:true});pbCollect(1500).then(function(g){
    var ok=confirm('Did the FM-1 switch to preset '+n+'?\n\nOK = yes · Cancel = no');PB.pc={channel:ch,program:n,sent:true,echo:g.map(pbHex).slice(0,10),userSawChange:ok};PB.busy=false;pbUi();});}
/* ---- 3: guided listen ---- */
function pbStepTx(){var t=$('#pbStepTx'),o=$('#pbLsO');if(!t)return;if(PB.step<0){t.textContent=PB.listen.length?'Listening finished. Mapped controls are in the summary.':'Tap Start, then follow each step on the FM-1. Every message it sends is logged with a timestamp.';o.textContent='';return;}
  var L=PB.listen[PB.listen.length-1],st=L.steps[PB.step],cs=Object.keys(st.controls).map(function(k){return st.controls[k];});
  t.textContent='Step '+(PB.step+1)+'/'+PB_STEPS.length+': '+PB_STEPS[PB.step][1]+(PB.step>0&&PB.step<5?' (no such knob? tap Skip)':'');
  o.textContent=st.msgs?st.msgs+' msgs · '+cs.slice(-3).map(pbCtlTx).join(', '):'waiting…';}
function pbCtlTx(c){return c.type+(c.number!=null?' '+c.number:'')+' ch'+c.channel+(c.min!=null&&c.max!==c.min?' ('+c.min+'–'+c.max+')':'');}
function pbListen(){if(PB.step>=0){pbStepEnd();PB.step=-1;fm1.probe=true;pbUi();pbStepTx();return;}
  PB.listen.push({started:pbNow(),steps:PB_STEPS.map(function(s){return {id:s[0],instruction:s[1],controls:{},msgs:0,skipped:false};})});PB.step=0;pbUi();pbStepTx();}
function pbStepEnd(){var L=PB.listen[PB.listen.length-1];if(L&&L.steps[PB.step])L.steps[PB.step].ended=pbNow();}
function pbNext(skip){if(PB.step<0)return;var L=PB.listen[PB.listen.length-1];if(skip)L.steps[PB.step].skipped=true;pbStepEnd();PB.step++;if(PB.step>=PB_STEPS.length){PB.step=-1;toast('All steps done.',1800);}pbUi();pbStepTx();}
/* ---- 4: CC sweep, one CC at a time, gentle values, user says yes/no ---- */
function pbSwBuild(){var vc=+$('#pbCh').value,ec=+$('#pbEc').value,l=[];
  [[1,'Mod wheel'],[7,'Volume (V16)'],[11,'Expression (V16)'],[5,'Portamento time'],[10,'Pan'],[71,'Resonance (GM)'],[72,'Release (GM)'],[73,'Attack (GM)'],[74,'Cutoff (GM)'],[91,'Reverb send (GM)'],[93,'Chorus send (GM)']].forEach(function(x){l.push({cc:x[0],ch:vc,label:x[1]});});
  if(ec!==vc)for(var c=70;c<=93;c++){var fx=['Filter','Reverb','Delay','Distortion','Chorus','Phaser'][(c-70)>>2],pi=(c-70)&3;l.push({cc:c,ch:ec,label:fx+' '+(pi?'param '+pi:'on/off')+' (V16 effect CC)'});}
  return l;}
function pbSwStart(){if(!PB.out)return;if(+$('#pbEc').value===+$('#pbCh').value)toast('Voice and effect channels are equal: the V16 effect CCs (70–93) are skipped.',3000);
  PB.swList=pbSwBuild();PB.sweep=[];PB.swI=0;pbUi();pbSwPlay();}
function pbSwPlay(){var it=PB.swList[PB.swI];if(!it)return pbSwEnd();var ch=(it.ch-1)&15,note=$('#pbNote').checked,vc=(+$('#pbCh').value-1)&15;
  $('#pbSwTx').textContent='CC '+it.cc+' on channel '+it.ch+' · '+it.label+' ('+(PB.swI+1)+'/'+PB.swList.length+'). Listen and watch the FM-1 screen: did something change?';
  if(note)pbSend([0x90|vc,60,80]);[64,80,48,64].forEach(function(v,i){setTimeout(function(){if(PB.swI>=0&&PB.swList[PB.swI]===it)pbSend([0xB0|ch,it.cc,v],{sweep:true});},i*260);});
  if(note)setTimeout(function(){pbSend([0x80|vc,60,0]);},1150);}
function pbSwAns(a){var it=PB.swList[PB.swI];if(!it)return;PB.sweep.push({cc:it.cc,channel:it.ch,label:it.label,changed:a,valuesSent:[64,80,48,64]});PB.swI++;if(PB.swI>=PB.swList.length)pbSwEnd();else pbSwPlay();pbSummary();}
function pbSwEnd(){PB.swI=-1;$('#pbSwTx').textContent=PB.sweep.length?'Sweep finished: '+PB.sweep.filter(function(s){return s.changed;}).length+' CCs changed something. Swept CCs are left at 64 in the FM-1’s live sound; reload the preset to get it back exactly.':'Sends one CC at a time (values 48–80 only) and asks you whether anything changed.';pbUi();}
/* ---- 5: USB audio ----
   Never opens the default mic: only enumerateDevices() (no permission prompt), then getUserMedia with deviceId EXACT = the FM-1 input
   (exact never falls back to another device). Every stream is stopped and untracked on every exit: success, error, cancel, leaving the screen. */
var PB_ST=[];
function pbStopAll(){if(PB.lat){var l=PB.lat;PB.lat=null;l.stop();}PB_ST.forEach(function(st){st.getTracks().forEach(function(t){try{t.stop();}catch(e){}});try{openStreams.delete(st);}catch(e){}});PB_ST=[];try{updMic();}catch(e){}}
function pbAudio(){if(PB.aBusy)return;if(!navigator.mediaDevices||!navigator.mediaDevices.enumerateDevices){toast('Audio inputs need Chrome.');return;}ensureAudio();var b=$('#pbAud'),tok={};PB.aBusy=tok;b.textContent='Checking…';
  var res={checked:new Date().toISOString(),inputs:[],fm1Found:false,status:'checking',contextSampleRate:ctx?ctx.sampleRate:null,contextBaseLatencyMs:ctx&&ctx.baseLatency!=null?Math.round(ctx.baseLatency*10000)/10:null,contextOutputLatencyMs:ctx&&ctx.outputLatency?Math.round(ctx.outputLatency*10000)/10:null};
  var live=function(){return PB.aBusy===tok;};
  navigator.mediaDevices.enumerateDevices().then(function(ds){if(!live())throw new Error('cancelled');
    var ins=ds.filter(function(d){return d.kind==='audioinput';}),hidden=ins.length>0&&ins.every(function(d){return !d.label;});res.labelsHidden=hidden;res.inputs=ins.map(function(d){return d.label||'(label hidden)';});
    var fm=ins.filter(function(d){return d.deviceId&&PB_RE.test(d.label||'');})[0];
    if(!fm){res.status='no-usb-audio-input';toast('No USB audio input from the FM-1'+(hidden?' (input names are hidden: allow the microphone once in Capture, then check again)':'')+'.',3000);return;}
    res.fm1Found=true;res.fm1Label=fm.label;
    return navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:fm.deviceId},echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(function(st){PB_ST.push(st);if(!live())throw new Error('cancelled');
      var tr=st.getAudioTracks()[0],se=tr&&tr.getSettings?tr.getSettings():{};if(tr&&tr.label&&!PB_RE.test(tr.label)&&res.inputs.indexOf(tr.label)>=0)throw new Error('browser opened “'+tr.label+'” instead of the FM-1');
      res.trackSettings={sampleRate:se.sampleRate||null,channelCount:se.channelCount||null,latencyMs:se.latency!=null?Math.round(se.latency*10000)/10:null,sampleSize:se.sampleSize||null};
      try{var cp=tr.getCapabilities?tr.getCapabilities():null;if(cp)res.capabilities={sampleRate:cp.sampleRate||null,channelCount:cp.channelCount||null,latency:cp.latency||null};}catch(e){}
      return pbLatency(st).then(function(m){res.signal=m;res.status=m.aborted?'cancelled':'ok';});});
  }).catch(function(e){var m=String(e&&e.message||e);res.status=m==='cancelled'?'cancelled':'error';if(res.status==='error')res.error=m;})
  .then(function(){pbStopAll();if(PB.aBusy===tok)PB.aBusy=null;PB.audio=res;b.textContent='5 · Check USB audio again';pbSummary();});}
function pbAudioCancel(){if(PB.aBusy){PB.aBusy=null;$('#pbAud').textContent='5 · Check USB audio';}pbStopAll();}
/* rough MIDI→audio latency: send one test note, timestamp the first audio block above the noise floor */
function pbLatency(st){return new Promise(function(done){var src=ctx.createMediaStreamSource(st),sp=ctx.createScriptProcessor(256,1,1),mute=ctx.createGain();mute.gain.value=0;src.connect(sp);sp.connect(mute);mute.connect(ctx.destination);
  var floor=0,peak=0,sentAt=null,hit=null,t0=performance.now(),vc=(+$('#pbCh').value-1)&15,tm=null,fin=false;
  var end=function(aborted){if(fin)return;fin=true;clearTimeout(tm);if(PB.lat&&PB.lat.st===st)PB.lat=null;if(sentAt>0)pbSend([0x80|vc,69,0]);try{sp.onaudioprocess=null;sp.disconnect();src.disconnect();mute.disconnect();}catch(e){}
    var db=function(v){return v>0?Math.round(20*Math.log10(v)*10)/10:null;};done({aborted:!!aborted,noiseFloorDb:db(floor),peakDb:db(peak),audioFlows:peak>0.003,testNoteSent:sentAt>0,midiToAudioMs:hit!=null?Math.round(hit):null,note:'rough, ±1 block (≈5 ms) plus browser scheduling'});};
  PB.lat={st:st,stop:function(){end(true);}};
  sp.onaudioprocess=function(e){var x=e.inputBuffer.getChannelData(0),r=0;for(var i=0;i<x.length;i++)r+=x[i]*x[i];r=Math.sqrt(r/x.length);peak=Math.max(peak,r);var now=performance.now();
    if(sentAt==null){floor=Math.max(floor,r);if(now-t0>300){sentAt=now;if(!PB.out||!pbSend([0x90|vc,69,100]))sentAt=-1;}}
    else if(sentAt>0&&hit==null&&r>Math.max(0.01,floor*4))hit=now-sentAt-x.length/ctx.sampleRate*1000;};
  tm=setTimeout(function(){end(false);},1600);});}
/* ---- 6: report ---- */
function pbMapped(){var out=[];PB.listen.forEach(function(L){L.steps.forEach(function(s){Object.keys(s.controls).forEach(function(k){var c=s.controls[k];out.push({step:s.id,type:c.type,channel:c.channel,number:c.number,min:c.min,max:c.max,count:c.count,sample:c.sample});});});});return out;}
function pbReport(){var sel=function(p){return p?{id:p.id,name:p.name,manufacturer:p.manufacturer,version:p.version}:null;};
  return {tool:'ecou-fm1-probe',reportVersion:1,created:new Date().toISOString(),app:new URL('./',document.baseURI).href,userAgent:navigator.userAgent,
    midi:{supported:!!navigator.requestMIDIAccess,sysexGranted:PB.sysex,inputs:PB.ports.inputs,outputs:PB.ports.outputs,selectedInput:sel(PB.inp),selectedOutput:sel(PB.out),voiceChannel:+$('#pbCh').value,effectChannel:+$('#pbEc').value,realtimeSeen:PB.rt},
    identity:PB.id,dumpRequests:PB.dumps,programChange:PB.pc,listen:PB.listen.map(function(L){return {started:L.started,steps:L.steps.map(function(s){return {id:s.id,skipped:s.skipped,messages:s.msgs,controls:Object.keys(s.controls).map(function(k){return s.controls[k];})};})};}),
    mappedControls:pbMapped(),ccSweep:PB.sweep,audio:PB.audio,summary:pbSummaryLines(),
    safety:{sent:PB.sent,blocked:PB.blocked,sysexSent:PB.sent.filter(function(m){return m.hex.slice(0,2)==='f0';}).map(function(m){return m.kind+': '+m.hex;}),rules:'whitelist: identity request + DX7 dump requests only; no parameter/bulk writes, no firmware/bootloader messages'},
    log:PB.log};}
function pbSummaryLines(){var L=[],f=function(x){L.push(x);};
  f(PB.acc?('MIDI: '+(PB.inp||PB.out?'using '+(pbName(PB.inp)||'no input')+' / '+(pbName(PB.out)||'no output'):'no ports')+(PB.sysex?'':' · SysEx not allowed')):'MIDI: not checked yet (tap 1).');
  if(PB.id)f(PB.id.reply?'Identity: replied · manufacturer '+PB.id.reply.manufacturer+', family '+PB.id.reply.family+', model '+PB.id.reply.model+', version '+PB.id.reply.version:'Identity: no reply (common on small synths, not an error).');
  PB.dumps.forEach(function(d){f((d.kind==='voice'?'Voice':'Bank')+' dump request: '+(d.replied?'answered, '+d.replyBytes+' bytes'+(d.voices?', '+d.voices+' DX7 voice'+(d.voices>1?'s':'')+(d.names[0]?' (“'+d.names[0]+'”…)':''):''):'no answer.'));});
  if(PB.pc)f('Program change: sent preset '+PB.pc.program+' on ch '+PB.pc.channel+' · FM-1 '+(PB.pc.userSawChange?'switched':'did not switch')+(PB.pc.echo.length?' · it replied with '+PB.pc.echo.length+' message(s)':''));
  var m=pbMapped();if(PB.listen.length)f('Controls heard: '+(m.length?m.map(function(c){return c.step+' → '+pbCtlTx(c);}).slice(0,14).join('; ')+(m.length>14?'; …':''):'none (the FM-1 may not send its knobs over MIDI).'));
  if(PB.sweep.length){var y=PB.sweep.filter(function(s){return s.changed;});f('CC sweep: '+PB.sweep.length+' tested, '+y.length+' changed something'+(y.length?': '+y.map(function(s){return 'CC '+s.cc+'/ch'+s.channel;}).join(', '):'')+'.');}
  var a=PB.audio;if(a)f(a.status==='cancelled'?'USB audio: check cancelled (mic released).':a.fm1Found?'USB audio: FM-1 found ('+a.fm1Label+')'+(a.trackSettings?' · '+(a.trackSettings.sampleRate||'?')+' Hz, '+(a.trackSettings.channelCount||'?')+' ch, input latency '+(a.trackSettings.latencyMs!=null?a.trackSettings.latencyMs+' ms':'n/a'):'')+(a.signal?' · signal '+(a.signal.audioFlows?'OK':'silent')+(a.signal.midiToAudioMs!=null?', MIDI→audio ≈'+a.signal.midiToAudioMs+' ms':''):''):'USB audio: no USB audio input from the FM-1'+(a.labelsHidden?' (input names hidden: allow the microphone once in Capture, then check again)':'')+(a.error?' ('+a.error+')':'')+'. The phone mic was not opened.');
  f('Safety: '+PB.sent.length+' message(s) sent, '+PB.blocked.length+' blocked, nothing written to the FM-1’s memory.');return L;}
function pbSummary(){var el=$('#pbSum');if(el)el.textContent=pbSummaryLines().join('\n');}
function pbCopy(){var s=JSON.stringify(pbReport(),null,1),ok=function(){toast('Report copied. Paste it into a message to the Ecou team.',2600);};
  var fb=function(){var t=document.createElement('textarea');t.value=s;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();var r=false;try{r=document.execCommand('copy');}catch(e){}t.remove();if(r)ok();else toast('Copy is blocked here: use Download report.',2600);};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(s).then(ok,fb);else fb();}
function pbDownload(){saveBlob(new Blob([JSON.stringify(pbReport(),null,1)],{type:'application/json'}),'ecou-fm1-probe-'+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')+'.json','Report saved. Send the .json file to the Ecou team.');}
function initProbe(){var bx=$('#pbBox');if(!bx)return;
  $('#pbConn').addEventListener('click',pbConnect);$('#pbRun').addEventListener('click',pbRun);$('#pbPc').addEventListener('click',pbPc);
  $('#pbIn').addEventListener('change',function(e){var p=null;if(PB.acc)PB.acc.inputs.forEach(function(x){if(x.id===e.target.value)p=x;});pbUseIn(p);pbUi();});
  $('#pbOut').addEventListener('change',function(e){var p=null;if(PB.acc)PB.acc.outputs.forEach(function(x){if(x.id===e.target.value)p=x;});PB.out=p;pbUi();});
  [['#pbCh','#pbChO'],['#pbEc','#pbEcO'],['#pbPcN','#pbPcNO']].forEach(function(a){$(a[0]).addEventListener('input',function(e){$(a[1]).textContent=e.target.value;});});
  $('#pbEc').value=F1C.ec||2;$('#pbEcO').textContent=$('#pbEc').value;$('#pbCh').value=F1C.vo&&F1C.vo[0]?F1C.vo[0].ch:1;$('#pbChO').textContent=$('#pbCh').value;
  $('#pbLs').addEventListener('click',pbListen);$('#pbNext').addEventListener('click',function(){pbNext(false);});$('#pbSkip').addEventListener('click',function(){pbNext(true);});
  $('#pbSw').addEventListener('click',pbSwStart);$('#pbYes').addEventListener('click',function(){pbSwAns(true);});$('#pbNo').addEventListener('click',function(){pbSwAns(false);});
  $('#pbAgain').addEventListener('click',pbSwPlay);$('#pbSwStop').addEventListener('click',pbSwEnd);$('#pbAud').addEventListener('click',pbAudio);
  $('#pbCopy').addEventListener('click',pbCopy);$('#pbDl').addEventListener('click',pbDownload);
  bx.addEventListener('toggle',function(){fm1.probe=bx.open&&!!PB.acc;if(!bx.open)pbAudioCancel();});
  document.addEventListener('visibilitychange',function(){if(document.hidden)pbAudioCancel();});
  setInterval(function(){if(PB.aBusy&&!bx.offsetParent)pbAudioCancel();},250); /* left the screen (tab switch hides the card) */pbStepTx();pbSwEnd();pbUi();}
