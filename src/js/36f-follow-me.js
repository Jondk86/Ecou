/* Follow Me (board/spec-follow-me.md, basic): while the song plays, its tempo and beat follow what you play (mic, or a MIDI keyboard).
   Onsets → position on the scheduler's grid (FOL.map, one entry per scheduled 1/16 step) → error to the nearest 1/8.
   Phase-locked: each accepted onset moves the grid by half its error (at most 8 ms per step, so no jumps); the tempo moves by the change of the error
   between onsets (the player's drift), at most 0.75 bpm per onset. Locked only when ≥6 of the last 8 onsets (within 5 s) are there and ≥80 % of them keep the same timing (within 0.15 step of their median error, and within 0.45 step of the grid)
   (noise and talking are ignored, the tempo holds). When the grid cannot keep up (the player is far off), steady inter-onset times steer the tempo instead.
   Always inside ±8 % of the song tempo; the song tempo comes back when the song stops. Simulated and tuned in /tmp/fol (ramp, late, jitter, noise, too fast). */
var FOL={on:false,run:false,base:0,bpm:0,map:[],gc:0,shift:0,hist:[],ioi:[],last:null,lastIn:-1,locked:false,lastOk:0,
  r:0.08,a:0.5,b:0.4,trim:0,mic:null,midiT:-1e9,src:'',log:[],ui:null,setOn:null,setRes:null,dot:0};
function folLat(midi){return (ctx.outputLatency||0)+(ctx.baseLatency||0)+(midi?0:0.01)+FOL.trim/1000;}
/* called by the schedulers once per 1/16 step, before it is scheduled; returns true when the step length changed */
function folStep(isArr){if(!FOL.run)return false;var ch=false,nx=isArr?arr.next:seq.next,d=Math.max(-0.008,Math.min(0.008,FOL.shift));
  if(Math.abs(d)>1e-6){FOL.shift-=d;nx+=d;ch=true;}
  if(Math.abs(FOL.bpm-P.bpm.v)>1e-6){P.bpm.v=FOL.bpm;ch=true;}
  if(isArr){arr.next=nx;if(ch){arr.tl0=nx;arr.g0=arr.g;arr.anchors.push({t:nx,g:arr.g});if(arr.anchors.length>8)arr.anchors.shift();}}else seq.next=nx;
  FOL.map.push({t:nx,g:FOL.gc,sd:stepDur()});if(FOL.map.length>128)FOL.map.shift();FOL.gc++;return ch;}
function folBegin(){if(!FOL.on||FOL.run)return;if(daw.tmap&&daw.tmap.length&&seq.mode==='arrange'){toast('This song has tempo changes, so Follow me stays off. Clear the tempo map to use it.',3200);return;}
  if(seq.mode!=='arrange'&&seq.mode!=='pattern'&&seq.mode!=='song')return;
  FOL.run=true;FOL.base=P.bpm.v;FOL.bpm=P.bpm.v;FOL.map=[];FOL.shift=0;FOL.hist=[];FOL.ioi=[];FOL.last=null;FOL.locked=false;FOL.log=[];
  FOL.gc=seq.mode==='arrange'?(((arr.g%16)+16)%16):(seq.step||0);folSrcOpen();folUi();}
function folEnd(){if(!FOL.run)return;FOL.run=false;var b=FOL.base;if(b&&Math.abs(P.bpm.v-b)>1e-6){P.bpm.v=b;try{P.bpm.on&&P.bpm.on(b);P.bpm.set&&P.bpm.set(b);}catch(e){}}if(!FOL.setOn)folSrcClose();folUi();}
var _folStart=transportStart;transportStart=function(){var r=_folStart.apply(this,arguments);try{if(seq.on)folBegin();}catch(e){}return r;};
var _folStop=transportStop;transportStop=function(){try{folEnd();}catch(e){}return _folStop.apply(this,arguments);};
/* ---------- sources: the mic (an AudioWorklet that reports attacks) or a MIDI keyboard ---------- */
var FOL_WK="class F extends AudioWorkletProcessor{constructor(){super();this.a=0;this.n=0;this.t0=0;this.E=[];this.last=-1;this.fl=-90;}"+
  "process(i){var x=i[0]&&i[0][0];if(!x)return true;if(this.n===0)this.t0=currentTime;for(var k=0;k<x.length;k++)this.a+=x[k]*x[k];this.n+=x.length;"+
  "if(this.n>=256){var db=10*Math.log10(this.a/this.n+1e-12),t=this.t0,E=this.E;this.a=0;this.n=0;E.push(db);if(E.length>8)E.shift();"+
  "if(db<this.fl)this.fl=db;else this.fl+=0.002*(db-this.fl);var mn=1e9;for(var j=0;j<E.length-1;j++)if(E[j]<mn)mn=E[j];"+
  "if(E.length>=7&&db-mn>=6&&db>this.fl+12&&db>-55&&t-this.last>0.09){this.last=t;this.port.postMessage(t);}}return true;}}registerProcessor('fol-on',F);";
function folSrcOpen(){if(Date.now()-FOL.midiT<60000){FOL.src='midi';return;}if(FOL.mic||FOL.micBusy)return;FOL.src='mic';FOL.micBusy=true;
  var url=URL.createObjectURL(new Blob([FOL_WK],{type:'application/javascript'}));
  var getS=window.__folTestStream?Promise.resolve(window.__folTestStream()):navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  Promise.all([ctx.audioWorklet.addModule(url),getS]).then(function(r){var st=r[1];FOL.micBusy=false;if((!FOL.run&&!FOL.setOn)||FOL.src!=='mic'){st.getTracks().forEach(function(t){t.stop();});return;}
    var s=ctx.createMediaStreamSource(st),hp=ctx.createBiquadFilter(),wk=new AudioWorkletNode(ctx,'fol-on'),z=ctx.createGain();hp.type='highpass';hp.frequency.value=120;z.gain.value=0;
    s.connect(hp);hp.connect(wk);wk.connect(z);z.connect(ctx.destination);wk.port.onmessage=function(e){folIn(e.data-folLat(false));};FOL.mic={st:st,s:s,hp:hp,wk:wk,z:z};folUi();
    if((ctx.outputLatency||0)>0.1)toast('Your audio output has a long delay (Bluetooth?). Follow me works best with wired headphones or the phone speaker.',3600);})
  .catch(function(e){FOL.micBusy=false;FOL.src='';toast('Follow me needs the microphone (or play a MIDI keyboard). '+(e&&e.name==='NotAllowedError'?'Allow the mic in the browser settings.':''),3200);folUi();});}
function folSrcClose(){var m=FOL.mic;FOL.mic=null;if(m){try{m.wk.port.onmessage=null;m.s.disconnect();m.hp.disconnect();m.wk.disconnect();m.z.disconnect();}catch(e){}m.st.getTracks().forEach(function(t){t.stop();});}FOL.src=FOL.src==='midi'?'midi':'';}
if(typeof MIDI_TAPS!=='undefined')MIDI_TAPS.push(function(d){if(((d[0]&0xF0)===0x90)&&d[2]>0&&ctx){FOL.midiT=Date.now();if(FOL.run||FOL.setOn){if(FOL.src!=='midi'){FOL.src='midi';folSrcClose();FOL.src='midi';}folIn(ctx.currentTime-folLat(true));}}return false;});
/* ---------- one onset (te = audio time on the song's clock) ---------- */
function folIn(te){if(te-FOL.lastIn<0.09)return;FOL.lastIn=te;if(FOL.setOn){FOL.setOn.push(te);FOL.dot=Date.now();folUi();return;}if(!FOL.run)return;
  var M=FOL.map,k=M.length-1;if(k<1||te<M[0].t)return;while(k>0&&M[k].t>te)k--;var pos=M[k].g+(te-M[k].t)/M[k].sd,q=Math.round(pos/2)*2,err=pos-q,sd=M[k].sd,e=err*sd,bpm=FOL.bpm;
  var L=FOL.last;if(L){var I=te-L.te,best=null;[0.5,1,2].forEach(function(n){var b=60/(I/n);if(best==null||Math.abs(b-bpm)<Math.abs(best-bpm))best=b;});if(I>0.12&&I<2.5){FOL.ioi.push(best);if(FOL.ioi.length>5)FOL.ioi.shift();}}
  FOL.hist.push({te:te,err:err});FOL.hist=FOL.hist.filter(function(h){return h.te>te-5;}).slice(-8);var med=compMed(FOL.hist.map(function(h){return h.err;})),okr=FOL.hist.filter(function(h){return Math.abs(h.err-med)<0.15&&Math.abs(h.err)<0.45;}).length/FOL.hist.length,locked=FOL.hist.length>=6&&okr>=0.8;
  var it=null;if(FOL.ioi.length>=5){var s=FOL.ioi.slice().sort(function(x,y){return x-y;}),m=s[2];if((s[3]-s[1])/m<0.03)it=m;}
  if(locked&&Math.abs(err)<0.6){FOL.shift+=FOL.a*e;if(L&&L.acc){var I2=te-L.te;if(I2>0.05&&I2<3){var dr=(e-L.e*(1-FOL.a))/I2;bpm+=Math.max(-0.75,Math.min(0.75,-FOL.b*bpm*dr));}}FOL.lastOk=Date.now();}
  else if(it&&Math.abs(it-bpm)/bpm>0.01)bpm+=Math.max(-0.75,Math.min(0.75,(it-bpm)*0.5));
  bpm=Math.max(Math.max(P.bpm.min,FOL.base*(1-FOL.r)),Math.min(Math.min(P.bpm.max,FOL.base*(1+FOL.r)),bpm));FOL.bpm=bpm;FOL.locked=locked;
  FOL.last={te:te,e:locked?e:0,acc:locked&&Math.abs(err)<0.6};FOL.log.push({te:te,e:e,bpm:bpm,L:locked});if(FOL.log.length>256)FOL.log.shift();FOL.dot=Date.now();}
/* ---------- Set tempo by playing (song stopped): 2–4 bars of strums or notes → tempo + where beat 1 is ---------- */
function folEstimate(ts){if(ts.length<6)return null;var C=[],mx=0;
  for(var bpm=70;bpm<=160.001;bpm+=0.1){var B=60/bpm,c=0,s=0,c2=0,s2=0;ts.forEach(function(t){var ph=2*Math.PI*(t-ts[0])/B;c+=Math.cos(ph);s+=Math.sin(ph);c2+=Math.cos(2*ph);s2+=Math.sin(2*ph);});
    var n=ts.length,sc=Math.max(Math.sqrt(c*c+s*s)/n,0.9*Math.sqrt(c2*c2+s2*s2)/n);C.push({bpm:bpm,sc:sc});if(sc>mx)mx=sc;}
  if(mx<0.6)return null;var i0=-1;for(var i=0;i<C.length;i++)if(C[i].sc>=0.92*mx){i0=i;break;}var bi=i0;for(i=i0;i<C.length&&C[i].bpm<=C[i0].bpm*1.03;i++)if(C[i].sc>C[bi].sc)bi=i;
  var E=60/C[bi].bpm/2,xs=[],ys=[];ts.forEach(function(t){xs.push(Math.round((t-ts[0])/E));ys.push(t);});var n2=xs.length,mx2=0,my=0;for(i=0;i<n2;i++){mx2+=xs[i];my+=ys[i];}mx2/=n2;my/=n2;var sxy=0,sxx=0;for(i=0;i<n2;i++){sxy+=(xs[i]-mx2)*(ys[i]-my);sxx+=(xs[i]-mx2)*(xs[i]-mx2);}
  if(!sxx)return null;var sl=sxy/sxx,b0=my-sl*mx2;return {bpm:Math.round(60/(2*sl)*10)/10,t0:b0,conf:mx};}
function folSetStart(){if(!ensureAudio())return;if(seq.on){toast('Stop the song first, then play 2–4 bars.',2200);return;}FOL.setOn=[];FOL.setRes=null;FOL.setT=Date.now();folSrcOpen();folUi();
  clearInterval(FOL.setTm);FOL.setTm=setInterval(function(){var S=FOL.setOn;if(!S){clearInterval(FOL.setTm);return;}var idle=S.length?ctx.currentTime-S[S.length-1]-folLat(FOL.src==='midi'):0;
    if((S.length>=8&&idle>2.2)||S.length>=24||Date.now()-FOL.setT>20000)folSetEnd();},200);}
function folSetEnd(){var S=FOL.setOn;FOL.setOn=null;clearInterval(FOL.setTm);if(!FOL.run)folSrcClose();var r=S?folEstimate(S):null;FOL.setRes=r;
  if(r&&r.bpm>=P.bpm.min&&r.bpm<=P.bpm.max){setParam('bpm',r.bpm);markDirty();try{updDawTr();}catch(e){}toast('Tempo set to '+dec(r.bpm,1)+' bpm from your playing. Beat 1 is your first note.',2600);}
  else toast(S&&S.length<6?'Not enough notes — play at least 2 bars.':'No steady beat heard — try again, a bit louder or more even.',2600);folUi();}
/* ---------- UI: Studio bar button + status line; the Tempo sheet in the GarageBand-style view ---------- */
function folToggle(v){FOL.on=v==null?!FOL.on:!!v;try{localStorage.setItem('ecou.follow',FOL.on?'1':'0');}catch(e){}if(FOL.on&&seq.on)folBegin();if(!FOL.on)folEnd();folUi();
  if(FOL.on&&!seq.on)toast('Follow me is on: press play and play along — the song follows your tempo and beat.',2600);}
function folTxt(){if(FOL.setOn)return 'Play 2–4 bars… '+FOL.setOn.length+' notes heard';if(!FOL.on)return '';if(!FOL.run)return 'Follow me: press play and play along';
  if(!FOL.src&&!FOL.micBusy)return 'Follow me: no input';var dot=Date.now()-FOL.dot<160?'●':'○';
  return dot+' '+(FOL.locked&&Date.now()-FOL.lastOk<3000?'Following · '+dec(FOL.bpm,1)+' bpm':'Listening… · '+dec(FOL.bpm,1)+' bpm')+(FOL.src==='midi'?' · MIDI':FOL.mic?' · mic':'');}
function folUi(){var b=$('#dawFollow');if(b)b.setAttribute('aria-pressed',FOL.on?'true':'false');var bar=$('#folBar');if(bar){var show=FOL.on||!!FOL.setOn;bar.hidden=!show;var t=$('#folTxt');if(t)t.textContent=folTxt();var sb=$('#folSet');if(sb){sb.textContent=FOL.setOn?'Done':'Set tempo by playing';sb.disabled=seq.on&&!FOL.setOn;}}
  var gs=$('#gtFol');if(gs)gs.setAttribute('aria-pressed',FOL.on?'true':'false');var gt=$('#gtFolTxt');if(gt)gt.textContent=folTxt()||'Off';var gb=$('#gtSet');if(gb){gb.textContent=FOL.setOn?'Done':'Set tempo by playing';gb.disabled=seq.on&&!FOL.setOn;}
  clearInterval(FOL.ui);if(FOL.run||FOL.setOn)FOL.ui=setInterval(function(){var t=$('#folTxt');if(t)t.textContent=folTxt();var g=$('#gtFolTxt');if(g)g.textContent=folTxt()||'Off';var e=$('#dawBpm');if(e&&FOL.run)e.textContent=Math.round(P.bpm.v);if(!FOL.run&&!FOL.setOn)clearInterval(FOL.ui);},150);}
function folInitUi(){var cnt=$('#dawCount');if(cnt&&!$('#dawFollow')){var b=document.createElement('button');b.className='mv ms tgl';b.id='dawFollow';b.setAttribute('aria-pressed','false');b.setAttribute('aria-label','Follow me: the song follows your tempo');b.title='The song follows your tempo and beat while you play';b.textContent='↝ Follow';b.style.cssText='white-space:nowrap;width:auto;flex:0 0 auto;padding:0 12px';cnt.parentNode.insertBefore(b,cnt.nextSibling);
    var bar=document.createElement('div');bar.id='folBar';bar.className='row';bar.hidden=true;bar.setAttribute('role','status');bar.style.cssText='gap:8px;align-items:center;padding:4px 2px;flex-wrap:wrap';
    bar.innerHTML='<span id="folTxt" class="mu" style="flex:1;min-width:160px;font-variant-numeric:tabular-nums"></span><button class="mv" id="folSet" style="width:auto;padding:0 10px;font-size:12px">Set tempo by playing</button>';
    var db=cnt.closest('.dawbar');db.parentNode.insertBefore(bar,db.nextSibling);
    b.addEventListener('click',function(){folToggle();});$('#folSet').addEventListener('click',function(){if(FOL.setOn)folSetEnd();else folSetStart();});}
  try{FOL.on=localStorage.getItem('ecou.follow')==='1';}catch(e){}folUi();}
function folGarRows(){return '<div class="gx-row"><span>Follow me<small style="display:block;opacity:.7" id="gtFolTxt">'+(folTxt()||'Off')+'</small></span><button class="gx-sw" id="gtFol" aria-pressed="'+FOL.on+'" aria-label="Follow me: the song follows your tempo"></button></div>'+
  '<div class="gx-row"><span>Play 2–4 bars, get the tempo</span><button class="gx-btn" id="gtSet" style="width:auto;padding:0 12px">Set tempo by playing</button></div>';}
function folGarBind(){var s=$('#gtFol');if(s)s.addEventListener('click',function(){folToggle();});var g=$('#gtSet');if(g)g.addEventListener('click',function(){if(FOL.setOn)folSetEnd();else folSetStart();var v=$('#gtV');if(v)setTimeout(function(){v.textContent=Math.round(P.bpm.v);},50);});}
if(document.readyState!=='loading')folInitUi();else document.addEventListener('DOMContentLoaded',folInitUi);
