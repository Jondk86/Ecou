/* ---------- CLIP EFFECTS: an effect on one part of an audio clip (Studio) or of one stem (Master a song › Edit vocal) ----------
   Non-destructive: a clip keeps c.rg=[{id,a,b,fx,p}] (a,b = seconds in its source buffer); a stem keeps SM.set.rg[stem].
   Playback, offline render, stems and the DAW package all play one cached render of the source with the regions applied
   (startAudioClip -> cfxBufOf). Outside a region the samples are copied untouched (bit-exact); inside, the effect fades in and
   out over 20 ms (raised-cosine, equal gain) so the edges never click. Lo-Fi is the Lo-Fi FX quantiser (crushCurve) + hold + tone. */
var CFXT={lofi:{n:'Lo-Fi',col:'#FFB15C',p:{bits:6,rate:11025,tone:5000,mix:50,hp:400,lp:3000,drv:20}},tune:{n:'Tune',col:'#5CE1E6',p:{st:'hard',k:-1,mi:0}},tel:{n:'Telephone',col:'#B69CFF',p:{mix:50,hp:400,lp:3000,drv:20}},
  rev:{n:'Reverse',col:'#FF8FB5',p:{}},gain:{n:'Gain',col:'#7CF29A',p:{db:-6}},mute:{n:'Mute',col:'#9AA0B4',p:{}},pitch:{n:'Pitch',col:'#FFC94D',p:{sm:2}}};
/* character effects (spec 1): Mix 0-100 % dry/wet up front; High-pass, Low-pass, Drive behind a disclosure. Mix 0 % = the region is skipped (bit-exact bypass). */
var CFXCH={lofi:1,tel:1},CFXADV={hp:1,lp:1,drv:1};
var CFXP={mix:['Mix',0,100,1,' %'],hp:['High-pass',100,1000,10,' Hz'],lp:['Low-pass',1500,8000,50,' Hz'],drv:['Drive',0,100,1,' %'],bits:['Bits',4,16,1,' bit'],rate:['Rate',1000,44100,1,' Hz'],tone:['Tone',500,18000,1,' Hz'],db:['Gain',-24,12,0.5,' dB'],sm:['Semitones',-12,12,1,' st'],k:['Key',-1,11,1,''],mi:['Minor',0,1,1,'']};
var CFX={cache:{},keys:[],xf:0.02,sel:{},ed:null,byp:false,au:null,sk:null,ssel:null,sed:{},nid:0};
function cfxNorm(rg){if(!Array.isArray(rg))return [];return rg.filter(function(r){return r&&CFXT[r.fx]&&isFinite(+r.a)&&isFinite(+r.b)&&+r.b>+r.a;}).slice(0,32).map(function(r){var D=CFXT[r.fx].p,p={},rp=r.p;
  /* regions saved before Mix existed keep their sound: full wet; Telephone 320 Hz-3.4 kHz with its old drive, Lo-Fi without the shape filters */
  if(CFXCH[r.fx]&&rp&&typeof rp==='object'&&rp.mix==null)rp=Object.assign({},rp,r.fx==='tel'?{mix:100,hp:320,lp:3400,drv:30}:{mix:100,hp:100,lp:8000,drv:0});
  for(var k in D){var v=rp&&rp[k]!=null?rp[k]:D[k];if(typeof D[k]==='number'){v=+v;if(!isFinite(v))v=D[k];if(CFXP[k])v=clamp(v,CFXP[k][1],CFXP[k][2]);}else v=VTSTY[v]?String(v):D[k];p[k]=v;}
  return {id:String(r.id||('r'+Date.now().toString(36)+(++CFX.nid))),a:Math.max(0,+r.a),b:+r.b,fx:r.fx,p:p};});}
function cfxNormRgs(o){var out={};if(o&&typeof o==='object')SMK.forEach(function(k){var r=cfxNorm(o[k]);if(r.length)out[k]=r;});return out;}
/* one effect on a segment (chans with margin); i0..i1 is the region inside the segment */
function cfxFx(seg,sr,r,i0,i1){var p=r.p,n=seg[0].length,map=function(f){return seg.map(function(x){var y=new Float32Array(n);f(x,y);return y;});};
  if(r.fx==='mute')return map(function(){});
  if(r.fx==='gain'){var g=dbg(p.db);return map(function(x,y){for(var i=0;i<n;i++)y[i]=x[i]*g;});}
  if(r.fx==='rev')return map(function(x,y){y.set(x);for(var i=i0;i<i1;i++)y[i]=x[i1-1-(i-i0)];});
  if(CFXCH[r.fx])return map(function(x,y){var P=cfxChar(r.fx,p,sr);for(var i=0;i<n;i++)y[i]=P(x[i]);});
  if(r.fx==='pitch'){var d=n/sr,J=tsEngine(seg,sr,{O:[0,d],S:[0,d],Q:[p.sm],off:0,loop:false},{fm:seg.length>0,warp:typeof vmWarp==='function'?vmWarp:null}),g2=0;while(!J.done&&g2++<1e6)J.step(1e6);
    return seg.map(function(_,c){var y=new Float32Array(n),o=J.out[Math.min(c,J.out.length-1)];y.set(o.subarray(0,Math.min(n,o.length)));return y;});}
  if(r.fx==='tune'){var b=new AudioBuffer({length:n,sampleRate:sr,numberOfChannels:seg.length});seg.forEach(function(x,c){b.copyToChannel(x,c);});
    var v=vtDef(VTSTY[p.st]?p.st:'hard');if(p.k>=0){v.k=Math.round(p.k);v.sc=p.mi?'aeolian':'ionian';}else v.sc='chrom';var R=vtRenderBuf(b,v,null);
    return seg.map(function(_,c){return new Float32Array(R.buf.getChannelData(Math.min(c,R.buf.numberOfChannels-1)));});}
  return seg;}
/* one channel of a character effect as a per-sample processor (shared by cfxFx and the sliced cfxJob, so both give the same samples).
   Lo-Fi: hold + quantise + 2x2-pole tone; both: 4-pole high-pass, 4-pole low-pass, tanh drive with unity small-signal gain (Lo-Fi: HP at 100 Hz / LP at 8 kHz = off) */
function cfxChar(fx,p,sr){var ny=sr*0.45,F=[],lf=fx==='lofi',L=0,h=1,ph=0,hv=0,kd=p.drv>0?1+p.drv/25:0;
  if(lf){L=Math.pow(2,Math.round(p.bits))/2;h=sr/Math.min(p.rate,sr);var tn=Math.min(p.tone,ny);F.push(cfxBq('lp',tn,0.707,sr),cfxBq('lp',tn,0.707,sr));}
  if(!(lf&&p.hp<=100))F.push(cfxBq('hp',p.hp,0.707,sr),cfxBq('hp',p.hp,0.707,sr));
  if(!(lf&&p.lp>=8000)){var lq=Math.min(p.lp,ny);F.push(cfxBq('lp',lq,0.707,sr),cfxBq('lp',lq,0.707,sr));}
  return function(x){var v=x;if(lf){if(ph<=0){var c=x>1?1:x<-1?-1:x;hv=Math.round(c*L)/L;ph+=h;}ph-=1;v=hv;}for(var j=0;j<F.length;j++)v=cfxBqS(F[j],v);return kd?Math.tanh(kd*v)/kd:v;};}
function cfxWet(r){return CFXCH[r.fx]?clamp(+r.p.mix,0,100)/100:1;}
/* all regions of a list on copies of the channels */
function cfxApply(chs,sr,rg){var out=chs.map(function(c){return new Float32Array(c);}),len=out[0].length;
  (rg||[]).forEach(function(r){cfxRegion(out,sr,r);});return out;}
function cfxRegion(out,sr,r){var len=out[0].length,a=Math.max(0,Math.round(r.a*sr)),b=Math.min(len,Math.round(r.b*sr)),wm=cfxWet(r);if(b-a<64||!(wm>0))return;
  var M=Math.round(0.05*sr),xa=Math.max(0,a-M),xb=Math.min(len,b+M),seg=out.map(function(c){return c.slice(xa,xb);}),y=cfxFx(seg,sr,r,a-xa,b-xa),F=Math.max(1,Math.min(Math.round(CFX.xf*sr),(b-a)>>1));
  for(var ch=0;ch<out.length;ch++){var o=out[ch],yc=y[Math.min(ch,y.length-1)];for(var i=a;i<b;i++){var u=Math.min(1,(i-a+0.5)/F,(b-i-0.5)/F),w=(u>=1?1:0.5-0.5*Math.cos(Math.PI*u))*wm;o[i]=o[i]+(yc[i-xa]-o[i])*w;}}}
/* the same render in ~10 ms slices (no long task on phones): Lo-Fi, Telephone, Gain, Mute and Reverse stream in 16k-sample chunks with
   stateful filters (same arithmetic as biq, so the result equals cfxApply sample for sample); Tune and Pitch run as one step */
function cfxBq(type,f,q,sr){var w=2*Math.PI*f/sr,c=Math.cos(w),s=Math.sin(w),a=s/(2*q),o={a0:1+a,a1:-2*c,a2:1-a,x1:0,x2:0,y1:0,y2:0};if(type==='lp'){o.b0=(1-c)/2;o.b1=1-c;o.b2=(1-c)/2;}else{o.b0=(1+c)/2;o.b1=-(1+c);o.b2=(1+c)/2;}return o;}
function cfxBqS(F,x){var v=(F.b0*x+F.b1*F.x1+F.b2*F.x2-F.a1*F.y1-F.a2*F.y2)/F.a0;F.x2=F.x1;F.x1=x;F.y2=F.y1;F.y1=v;return v;}
function cfxJob(out,sr,r){var len=out[0].length,a=Math.max(0,Math.round(r.a*sr)),b=Math.min(len,Math.round(r.b*sr)),p=r.p,wm=cfxWet(r);if(b-a<64||!(wm>0))return function(){return true;};
  if(!/^(lofi|tel|gain|mute|rev)$/.test(r.fx))return function(){cfxRegion(out,sr,r);return true;};
  var xa=Math.max(0,a-Math.round(0.05*sr)),F=Math.max(1,Math.min(Math.round(CFX.xf*sr),(b-a)>>1)),pos=r.fx==='lofi'||r.fx==='tel'?xa:a,src=null,g=r.fx==='gain'?dbg(p.db):0,
    st=out.map(function(){return CFXCH[r.fx]?{P:cfxChar(r.fx,p,sr)}:{};});
  return function(){if(r.fx==='rev'&&!src)src=out.map(function(c){return c.slice(a,b);});var e=Math.min(b,pos+16384);
    for(var ch=0;ch<out.length;ch++){var o=out[ch],S=st[ch];for(var i=pos;i<e;i++){var x=o[i],y;
      if(S.P)y=S.P(x);
      else if(r.fx==='gain')y=x*g;else if(r.fx==='mute')y=0;else y=src[ch][b-1-i];
      if(i<a)continue;var u=Math.min(1,(i-a+0.5)/F,(b-i-0.5)/F),w=(u>=1?1:0.5-0.5*Math.cos(Math.PI*u))*wm;o[i]=x+(y-x)*w;}}
    pos=e;return pos>=b;};}
function cfxApplyAsync(chs,sr,rg){var len=chs[0].length,out=chs.map(function(){return new Float32Array(len);}),ci=0,jobs=[function(){var e=Math.min(len,ci+(1<<19));out.forEach(function(o,c){o.set(chs[c].subarray(ci,e),ci);});ci=e;return ci>=len;}];
  (rg||[]).forEach(function(r){var J=null;jobs.push(function(){if(!J)J=cfxJob(out,sr,r);return J();});});
  return new Promise(function(res){var j=0;(function step(){var t0=performance.now();while(j<jobs.length&&performance.now()-t0<10){if(jobs[j]())j++;}if(j<jobs.length)setTimeout(step,0);else res(out);})();});}
/* the buffer a clip plays (live and in every export) */
function cfxKey(c,b){return c.buf+'|'+b.length+'|'+JSON.stringify(c.rg);}
function cfxPut(key,nb){CFX.cache[key]=nb;CFX.keys.push(key);while(CFX.keys.length>12)delete CFX.cache[CFX.keys.shift()];}
function cfxWarm(c){var b=abuf[c.buf];if(!b||!c.rg||!c.rg.length)return Promise.resolve();var key=cfxKey(c,b);if(CFX.cache[key])return Promise.resolve();var chs=[];for(var i=0;i<b.numberOfChannels;i++)chs.push(b.getChannelData(i));
  return cfxApplyAsync(chs,b.sampleRate,c.rg).then(function(o){if(CFX.cache[key])return;var nb=new AudioBuffer({length:b.length,sampleRate:b.sampleRate,numberOfChannels:o.length});o.forEach(function(x,i){nb.copyToChannel(x,i);});cfxPut(key,nb);dawNeed=true;});}
function cfxBufOf(c){var b=abuf[c.buf];if(!b||!c.rg||!c.rg.length||(CFX.byp&&!offlineRender))return b;var key=cfxKey(c,b),e=CFX.cache[key];if(e)return e;
  var chs=[];for(var i=0;i<b.numberOfChannels;i++)chs.push(b.getChannelData(i));var o=cfxApply(chs,b.sampleRate,c.rg),nb=new AudioBuffer({length:b.length,sampleRate:b.sampleRate,numberOfChannels:chs.length});
  o.forEach(function(x,i){nb.copyToChannel(x,i);});cfxPut(key,nb);return nb;}
function cfxLbl(r,sec){return CFXT[r.fx].n+(r.fx==='pitch'?' '+(r.p.sm>0?'+':'')+r.p.sm:r.fx==='gain'?' '+dec(r.p.db,1)+' dB':r.fx==='tune'?' '+VTSTY[r.p.st].n:'')+(sec?' · '+sec:'');}
function cfxT(t){var m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+dec(s,1);}
/* timeline: coloured bands on the clip */
function cfxDraw(g,c,x0,y,w,h){var sd=stepDur(),ppx=daw.ppx;g.save();g.font='700 9px Inter, system-ui, sans-serif';
  c.rg.forEach(function(r){var xa=x0+(r.a-c.off)/sd*ppx,xb=x0+(r.b-c.off)/sd*ppx;if(xb<x0||xa>x0+w)return;xa=Math.max(xa,x0);xb=Math.min(xb,x0+w);var col=CFXT[r.fx].col;
    g.fillStyle=hexA(col,0.22);g.fillRect(xa,y,xb-xa,h);g.fillStyle=hexA(col,0.95);g.fillRect(xa,y+h-12,xb-xa,12);g.fillStyle='#101018';if(xb-xa>24)g.fillText(cfxLbl(r),xa+3,y+h-3);});g.restore();}
/* tap on a band: open that region in the clip inspector (edit its settings or remove it) */
function cfxTapBand(c,x){var t=cfxSrc(c,x/daw.ppx+daw.sx),r=c.rg.filter(function(q){return t>=q.a&&t<q.b;}).pop();if(!r)return false;
  daw.sel=c.id;daw.lane=c.ti;CFX.ed=r.id;CFX.sel[c.id]={g0:Math.max(c.s,cfxStep(c,r.a)),g1:Math.min(clipEnd(c),cfxStep(c,r.b))};CFX.tapT=performance.now();renderInsp();setTimeout(function(){var k=$('#cfxCard [data-cfe="'+r.id+'"]');if(k&&k.scrollIntoView)k.scrollIntoView({block:'nearest'});},450);toast(CFXT[r.fx].n+' part: change it below or ✕ to remove it.',1600);return true;}
/* ---- Studio inspector: "Effect on a part" ---- */
function cfxSecList(g0,g1){var cnt={},tot={};(SEC.reg||[]).forEach(function(s){tot[s.name]=(tot[s.name]||0)+1;});
  return (SEC.reg||[]).map(function(s){cnt[s.name]=(cnt[s.name]||0)+1;return {a:s.s,b:s.s+s.l,n:s.name+(tot[s.name]>1?' '+cnt[s.name]:'')};}).filter(function(s){return s.b>g0&&s.a<g1;});}
function cfxSrc(c,g){return c.off+(g-c.s)*stepDur();}
function cfxStep(c,t){return c.s+(t-c.off)/stepDur();}
function cfxBar(g){return 'bar '+(Math.floor(g/16)+1)+(g%16?'.'+(Math.floor((g%16)/4)+1):'');}
function cfxInspRow(c){if(!c||c.type!=='aud')return '';var g0=c.s,g1=clipEnd(c),S=CFX.sel[c.id];if(!S||S.g0<g0||S.g1>g1||S.g1<=S.g0){var ss=cfxSecList(g0,g1)[0];S=CFX.sel[c.id]=ss?{g0:Math.max(g0,ss.a),g1:Math.min(g1,ss.b)}:{g0:g0,g1:g1};}
  var secs=cfxSecList(g0,g1),rg=c.rg||[],step=4,rng=function(id,lbl,v){return '<label class="ctl"><span class="row"><span>'+lbl+'</span><output>'+cfxBar(v)+'</output></span><input type="range" id="'+id+'" min="'+Math.floor(g0)+'" max="'+Math.ceil(g1)+'" step="'+step+'" value="'+v+'" aria-label="Part '+lbl.toLowerCase()+'"></label>';};
  var h='<div class="card" id="cfxCard" style="padding:10px;margin:8px 0"><div class="row"><span class="kicker">Effect on a part</span><span class="mu">'+cfxBar(S.g0)+' → '+cfxBar(S.g1)+'</span></div>'+
    (secs.length?'<div class="chips" id="cfxSecs" style="flex-wrap:wrap">'+secs.map(function(s){var a=Math.max(g0,s.a),b=Math.min(g1,s.b);return '<button data-cfs="'+a+','+b+'" aria-pressed="'+(Math.abs(S.g0-a)<1e-6&&Math.abs(S.g1-b)<1e-6)+'">'+escH(s.n)+'</button>';}).join('')+'</div>':'')+
    '<div class="grid2">'+rng('cfxA','From',S.g0)+rng('cfxB','To',S.g1)+'</div><div class="btns" style="flex-wrap:wrap">'+Object.keys(CFXT).map(function(f){return '<button class="btn" data-cfx="'+f+'">+ '+CFXT[f].n+'</button>';}).join('')+'</div>';
  rg.forEach(function(r){var on=CFX.ed===r.id,a=cfxStep(c,r.a),b=cfxStep(c,r.b);h+='<div class="fx" style="border-left:4px solid '+CFXT[r.fx].col+';padding-left:8px;margin:6px 0"><div class="row"><button class="btn" data-cfe="'+r.id+'" aria-pressed="'+on+'" style="flex:1;text-align:left">'+escH(cfxLbl(r))+' · '+cfxBar(Math.round(a))+'–'+cfxBar(Math.round(b))+'</button><button class="mv" data-cfd="'+r.id+'" aria-label="Remove '+CFXT[r.fx].n+'">✕</button></div>'+(on?cfxParams(r):'')+'</div>';});
  h+='<div class="btn3"><button class="btn" id="cfxPlay">▶ Hear the part</button><button class="btn" id="cfxAB" aria-pressed="'+!CFX.byp+'">'+(CFX.byp?'B: original':'A: with effects')+'</button></div><p class="note" style="margin:0">Only the part changes; the rest of the clip stays exactly as recorded. Undo, save, export and Send to DAW include it.</p></div>';
  return h;}
function cfxParams(r){var D=CFXT[r.fx].p;if(r.fx==='tune')return '<div class="chips">'+Object.keys(VTSTY).map(function(s){return '<button data-cfst="'+s+'" data-r="'+r.id+'" aria-pressed="'+(r.p.st===s)+'">'+VTSTY[s].n+'</button>';}).join('')+'</div><label class="ctl"><span>Key</span><select data-cfk="'+r.id+'" aria-label="Key"><option value="-1">Chromatic (every note)</option>'+
    [0,1,2,3,4,5,6,7,8,9,10,11].map(function(k){return '<option value="'+k+'"'+(r.p.k===k&&!r.p.mi?' selected':'')+'>'+GNOTE[k]+' major</option><option value="'+(k+12)+'"'+(r.p.k===k&&r.p.mi?' selected':'')+'>'+GNOTE[k]+' minor</option>';}).join('')+'</select></label>';
  var one=function(k){var d=CFXP[k];return '<label class="ctl"><span class="row"><span>'+d[0]+'</span><output>'+dec(r.p[k],d[3]<1?1:0)+d[4]+'</output></span><input type="range" min="'+d[1]+'" max="'+d[2]+'" step="'+d[3]+'" value="'+r.p[k]+'" data-cfp="'+k+'" data-r="'+r.id+'" aria-label="'+d[0]+'"></label>';},ks=Object.keys(D),adv=ks.filter(function(k){return CFXADV[k];});
  return ks.filter(function(k){return !CFXADV[k];}).map(one).join('')+(adv.length?'<details class="dpro cfxshape"'+(CFX.shOpen?' open':'')+'><summary>Shape: high-pass, low-pass, drive</summary>'+adv.map(one).join('')+'</details>':'');}
document.addEventListener('toggle',function(e){var d=e.target;if(d&&d.classList&&d.classList.contains('cfxshape'))CFX.shOpen=d.open;},true);
function cfxStop(){var a=CFX.au;CFX.au=null;if(a){try{a.stop();}catch(e){}}}
function cfxChanged(c,keepUi){c.rg=cfxNorm(c.rg);if(!c.rg.length)delete c.rg;else cfxWarm(c);dawNeed=true;markDirty();if(!keepUi)renderInsp();}
function cfxBindInsp(c){var el=$('#cfxCard');if(!el||!c)return;var S=CFX.sel[c.id],find=function(id){return (c.rg||[]).filter(function(r){return r.id===id;})[0];};
  el.addEventListener('click',function(e){var b;if(performance.now()-(CFX.tapT||0)<450)return;/* the click that ends a band tap must not land on the card */
    if((b=e.target.closest('[data-cfs]'))){var v=b.getAttribute('data-cfs').split(',');CFX.sel[c.id]={g0:+v[0],g1:+v[1]};renderInsp();return;}
    if((b=e.target.closest('[data-cfx]'))){var f=b.getAttribute('data-cfx'),r={a:cfxSrc(c,S.g0),b:cfxSrc(c,S.g1),fx:f,p:JSON.parse(JSON.stringify(CFXT[f].p))};if(f==='lofi'&&P.lfBits){r.p.bits=clamp(Math.round(P.lfBits.v),4,16);r.p.tone=clamp(P.lfTone.v,500,18000);}
      c.rg=(c.rg||[]).concat([r]);c.rg=cfxNorm(c.rg);CFX.ed=c.rg[c.rg.length-1].id;cfxChanged(c);toast(CFXT[f].n+' on '+cfxBar(S.g0)+' → '+cfxBar(S.g1)+'.',1400);return;}
    if((b=e.target.closest('[data-cfe]'))){var id=b.getAttribute('data-cfe');CFX.ed=CFX.ed===id?null:id;renderInsp();return;}
    if((b=e.target.closest('[data-cfd]'))){var id2=b.getAttribute('data-cfd');c.rg=(c.rg||[]).filter(function(r){return r.id!==id2;});cfxChanged(c);return;}
    if((b=e.target.closest('[data-cfst]'))){var r2=find(b.getAttribute('data-r'));if(r2){r2.p.st=b.getAttribute('data-cfst');cfxChanged(c);}return;}
    if(e.target.closest('#cfxAB')){CFX.byp=!CFX.byp;dawNeed=true;renderInsp();if(CFX.au)cfxPreview(c);return;}
    if(e.target.closest('#cfxPlay')){if(CFX.au){cfxStop();return;}cfxPreview(c);}});
  el.addEventListener('input',function(e){var x=e.target;if(x.id==='cfxA'||x.id==='cfxB'){var v=+x.value;if(x.id==='cfxA')S.g0=Math.min(v,S.g1-1);else S.g1=Math.max(v,S.g0+1);var o=x.parentNode.querySelector('output');if(o)o.textContent=cfxBar(v);return;}
    if(x.hasAttribute('data-cfp')){var r=find(x.getAttribute('data-r')),k=x.getAttribute('data-cfp'),d=CFXP[k];if(!r)return;r.p[k]=+x.value;var o2=x.parentNode.querySelector('output');if(o2)o2.textContent=dec(r.p[k],d[3]<1?1:0)+d[4];}});
  el.addEventListener('change',function(e){var x=e.target;if(x.id==='cfxA'||x.id==='cfxB'){renderInsp();return;}if(x.hasAttribute('data-cfp')){cfxChanged(c);return;}
    if(x.hasAttribute('data-cfk')){var r=find(x.getAttribute('data-cfk')),v=+x.value;if(r){r.p.k=v<0?-1:v%12;r.p.mi=v>=12?1:0;cfxChanged(c);}}});}
/* hear the selected part (1 s before and after) through the clip's track, with or without the effects (A/B) */
function cfxPreview(c){cfxStop();if(!ensureAudio())return;if(c.rg&&c.rg.length&&!CFX.byp&&!CFX.cache[cfxKey(c,abuf[c.buf])]){cfxWarm(c).then(function(){cfxPreview(c);});return;}var tr=tracks[c.ti],S=CFX.sel[c.id],r=(c.rg||[]).filter(function(x){return x.id===CFX.ed;})[0],a=r?r.a:cfxSrc(c,S.g0),b=r?r.b:cfxSrc(c,S.g1),buf=cfxBufOf(c);if(!buf||!tr||!tr.n)return;
  var s=ctx.createBufferSource(),g=ctx.createGain(),st=Math.max(0,a-1);s.buffer=buf;g.gain.value=dbg(c.gain||0);s.connect(g);g.connect(tr.n.in);s.start(ctx.currentTime+0.03,st,Math.min(buf.duration-st,b-st+1));CFX.au=s;s.onended=function(){if(CFX.au===s)CFX.au=null;};}
/* ---- Master a song › Edit vocal (any stem): the same regions on the stem, applied in Master it ---- */
var CFXSN={vocals:'vocal',drums:'drums',bass:'bass',other:'other'};
function cfxStemSecs(){var S=(DOC.res&&DOC.res.secs)||[],tot={},cnt={},nm=function(s){var n=String(s.name||'').replace(/\?/g,'');return n?n.charAt(0).toUpperCase()+n.slice(1):'Part '+s.L;};
  S.forEach(function(s){var n=nm(s);tot[n]=(tot[n]||0)+1;});return S.map(function(s){var n=nm(s);cnt[n]=(cnt[n]||0)+1;return {a:s.t0,b:s.t1,n:n+(tot[n]>1?' '+cnt[n]:'')};});}
function cfxStemRg(k){var s=SM.set||(SM.set=smDef());s.rg=s.rg||{};return s.rg[k]||[];}
function cfxStemEd(k){var rg=cfxStemRg(k),key=SM.sig+'|'+SM.st[k][0].length+'|'+JSON.stringify(rg),e=CFX.sed[k];if(e&&e.key===key)return e.p;var p=rg.length?cfxApplyAsync(SM.st[k],DOC.sr,rg):Promise.resolve(SM.st[k]);CFX.sed[k]={key:key,p:p};return p;}
function cfxStemSum(k){var S=cfxStemSecs();return cfxStemRg(k).map(function(r){var m=S.filter(function(s){return Math.abs(s.a-r.a)<0.05&&Math.abs(s.b-r.b)<0.05;})[0];return cfxLbl(r,m?m.n:cfxT(r.a)+'–'+cfxT(r.b));}).join(', ');}
/* the worker's stems: "other" stays the original mix minus the ORIGINAL stems, edited stems replace theirs (stset) */
function smPushEd(fresh){if(!SM.st||!DOC.w)return Promise.resolve();var rg=(SM.set&&SM.set.rg)||{},key=SM.sig+JSON.stringify(rg);if(!fresh&&DOC.w._ed===key)return Promise.resolve();
  var was=fresh?{}:(DOC.w._edk||{}),now={},ks=SMK.filter(function(k){return SM.st[k]&&((rg[k]&&rg[k].length)||was[k]);});
  return ks.reduce(function(q,k){return q.then(function(){var on=!!(rg[k]&&rg[k].length);return Promise.resolve(on?cfxStemEd(k):SM.st[k]).then(function(ch){return docCopy(ch[0],ch[1]);}).then(function(c){if(on)now[k]=1;return docCall({cmd:'stset',k:k,st:c},[c[0].buffer,c[1].buffer]);});});},Promise.resolve())
    .then(function(){if(DOC.w){DOC.w._ed=key;DOC.w._edk=now;}});}
smEnsure=(function(f){return function(force){return f(force).then(function(r){return smPushEd(r!=null).then(function(){return r;});});};})(smEnsure);
function cfxStemOpen(k){if(!SM.st||!SM.st[k]||SM.busy||DOC.busy)return;smStopP();docStop();var sh=$('#cfxSh');
  if(!sh){sh=document.createElement('div');sh.id='cfxSh';sh.setAttribute('role','dialog');sh.setAttribute('aria-label','Edit a stem');
    sh.style.cssText='position:fixed;left:0;right:0;bottom:0;max-height:88vh;overflow:auto;z-index:9000;background:#14141c;border-top:1px solid #34344a;border-radius:16px 16px 0 0;padding:14px 14px 28px;box-shadow:0 -8px 30px rgba(0,0,0,.6);max-width:760px;margin:0 auto';
    document.body.appendChild(sh);cfxStemBind(sh);}
  CFX.sk=k;CFX.ed=null;var S=cfxStemSecs();CFX.ssel=null;sh.hidden=false;cfxStemRender();}
function cfxStemRender(){var sh=$('#cfxSh'),k=CFX.sk;if(!sh||!k)return;var S=cfxStemSecs(),sel=CFX.ssel,rg=cfxStemRg(k);
  var h='<div class="row"><strong>Edit '+CFXSN[k]+'</strong><button class="btn primary" id="cfxBack">Done · back to Master a song</button></div>'+
    '<p class="note">Pick a part: a section, or drag across the waveform. Then pick an effect. Only that part of the '+CFXSN[k]+' stem changes; Master it includes it.</p>'+
    '<canvas id="cfxW" style="width:100%;height:96px;display:block;touch-action:none;border-radius:8px;background:#0d0d13" aria-label="'+CFXSN[k]+' waveform: drag to pick a part"></canvas>'+
    '<div class="chips" id="cfxSs" style="flex-wrap:wrap;margin-top:8px">'+S.map(function(s){return '<button data-cfs="'+s.a+','+s.b+'" aria-pressed="'+!!(sel&&Math.abs(sel[0]-s.a)<1e-6&&Math.abs(sel[1]-s.b)<1e-6)+'">'+escH(s.n)+'</button>';}).join('')+'</div>'+
    '<p class="note" id="cfxSel">'+(sel?'Part: '+cfxT(sel[0])+' → '+cfxT(sel[1]):'No part picked yet.')+'</p>'+
    (function(){var D=Math.floor(SM.st[k][0].length/DOC.sr*2)/2,r=function(id,l,v){return '<label class="ctl"><span>'+l+'</span><input type="range" id="'+id+'" min="0" max="'+D+'" step="0.5" value="'+v+'" aria-label="Part '+l.toLowerCase()+' (seconds)"></label>';};return '<div class="grid2">'+r('cfxSa','From',sel?sel[0]:0)+r('cfxSb','To',sel?sel[1]:0)+'</div>';})()+
    '<div class="btns" style="flex-wrap:wrap">'+Object.keys(CFXT).map(function(f){return '<button class="btn" data-cfx="'+f+'"'+(sel?'':' disabled')+'>+ '+CFXT[f].n+'</button>';}).join('')+'</div>';
  rg.forEach(function(r){var on=CFX.ed===r.id;h+='<div class="fx" style="border-left:4px solid '+CFXT[r.fx].col+';padding-left:8px;margin:6px 0"><div class="row"><button class="btn" data-cfe="'+r.id+'" aria-pressed="'+on+'" style="flex:1;text-align:left">'+escH(cfxLbl(r))+' · '+cfxT(r.a)+'–'+cfxT(r.b)+'</button><button class="mv" data-cfd="'+r.id+'" aria-label="Remove '+CFXT[r.fx].n+'">✕</button></div>'+(on?cfxParams(r):'')+'</div>';});
  h+='<div class="btn3"><button class="btn" id="cfxPE">▶ Edited</button><button class="btn" id="cfxPO">▶ Original</button><button class="btn" id="cfxPS">■ Stop</button></div>';
  sh.innerHTML=h;cfxStemDraw();}
function cfxStemDraw(){var cv=$('#cfxW'),k=CFX.sk;if(!cv||!SM.st||!SM.st[k])return;var dpr=window.devicePixelRatio||1,W=Math.max(10,Math.round(cv.clientWidth*dpr)),H=Math.round(96*dpr);cv.width=W;cv.height=H;var g=cv.getContext('2d'),x=SM.st[k][0],n=x.length,dur=n/DOC.sr,X=function(t){return t/dur*W;};
  cfxStemSecs().forEach(function(s,i){g.fillStyle=i%2?'rgba(255,255,255,.035)':'rgba(255,255,255,.07)';g.fillRect(X(s.a),0,X(s.b)-X(s.a),H);});
  if(CFX.ssel){g.fillStyle='rgba(212,255,58,.18)';g.fillRect(X(CFX.ssel[0]),0,X(CFX.ssel[1])-X(CFX.ssel[0]),H);}
  cfxStemRg(k).forEach(function(r){g.fillStyle=hexA(CFXT[r.fx].col,0.35);g.fillRect(X(r.a),0,X(r.b)-X(r.a),H);g.fillStyle=hexA(CFXT[r.fx].col,1);g.fillRect(X(r.a),H-14*dpr,X(r.b)-X(r.a),14*dpr);g.fillStyle='#101018';g.font=(700)+' '+Math.round(10*dpr)+'px Inter, system-ui, sans-serif';g.fillText(cfxLbl(r),X(r.a)+3,H-3*dpr);});
  g.fillStyle='#8FB8FF';var step=Math.max(1,Math.floor(n/W));for(var px=0;px<W;px++){var i0=px*step,m=0;for(var i=i0;i<i0+step&&i<n;i+=4){var a=x[i]<0?-x[i]:x[i];if(a>m)m=a;}var hh=Math.max(1,m*H*0.45);g.fillRect(px,H/2-hh,1,hh*2);}}
/* after a drag: update the part text, chips and effect buttons in place (a re-render here would swallow the click that ends a lost pointer) */
function cfxStemSelUi(){var sel=CFX.ssel,e=$('#cfxSel');if(e)e.textContent=sel?'Part: '+cfxT(sel[0])+' → '+cfxT(sel[1]):'No part picked yet.';$$('#cfxSh [data-cfx]').forEach(function(b){b.disabled=!sel;});$$('#cfxSs button').forEach(function(b){b.setAttribute('aria-pressed','false');});cfxStemDraw();}
function cfxStemPlay(raw){cfxStop();if(!ensureAudio())return;var k=CFX.sk,r=cfxStemRg(k).filter(function(x){return x.id===CFX.ed;})[0],sel=r?[r.a,r.b]:CFX.ssel||(cfxStemRg(k)[0]?[cfxStemRg(k)[0].a,cfxStemRg(k)[0].b]:[0,8]);
  Promise.resolve(raw?SM.st[k]:cfxStemEd(k)).then(function(chs){return abufFrom(chs,DOC.sr);}).then(function(b){var s=ctx.createBufferSource(),st=Math.max(0,sel[0]-1);s.buffer=b;s.connect(ctx.destination);s.start(ctx.currentTime+0.03,st,Math.min(b.duration-st,sel[1]-st+1));CFX.au=s;s.onended=function(){if(CFX.au===s)CFX.au=null;};});}
function cfxStemChanged(){var s=SM.set;s.rg[CFX.sk]=cfxNorm(s.rg[CFX.sk]);if(!s.rg[CFX.sk].length)delete s.rg[CFX.sk];smStoreSoon();markDirty();cfxStemRender();}
/* close the Edit-stem sheet (Done, Escape, or leaving the page): it is fixed over the bottom nav, so it must never outlive its page */
function cfxStemClose(){var sh=$('#cfxSh');if(!sh||sh.hidden)return;cfxStop();sh.hidden=true;CFX.sk=null;CFX.ssel=null;try{smStore();smRender();}catch(e){}smPushEd(false).catch(function(){});}
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('#cfxSh')&&!$('#cfxSh').hidden){cfxStemClose();e.stopPropagation();}},true);
function cfxStemBind(sh){var drag=null,tOf=function(e){var cv=$('#cfxW'),R=cv.getBoundingClientRect();return clamp((e.clientX-R.left)/R.width,0,1)*SM.st[CFX.sk][0].length/DOC.sr;},find=function(id){return cfxStemRg(CFX.sk).filter(function(r){return r.id===id;})[0];};
  sh.addEventListener('pointerdown',function(e){if(e.target.id!=='cfxW')return;e.preventDefault();try{e.target.setPointerCapture(e.pointerId);}catch(x){}var t=tOf(e);drag=t;CFX.ssel=[t,t];cfxStemDraw();});
  sh.addEventListener('pointermove',function(e){if(drag==null)return;var t=tOf(e);CFX.ssel=[Math.min(drag,t),Math.max(drag,t)];cfxStemDraw();});
  var up=function(){if(drag==null)return;drag=null;if(CFX.ssel&&CFX.ssel[1]-CFX.ssel[0]<0.1)CFX.ssel=null;cfxStemSelUi();};sh.addEventListener('pointerup',up);sh.addEventListener('pointercancel',up);
  /* a touch tap right after a waveform drag can arrive without its click (Chrome drops it), so the tap was lost:
     act on the touch pointerup of the same button, and skip the click that may still follow it */
  var pdB=null,puB=null,puT=0;
  sh.addEventListener('pointerdown',function(e){pdB=e.pointerType==='touch'&&e.target.closest?e.target.closest('#cfxSh button'):null;},true);
  sh.addEventListener('pointerup',function(e){var b=e.pointerType==='touch'&&e.target.closest?e.target.closest('#cfxSh button'):null;if(!b||b!==pdB||b.disabled){pdB=null;return;}pdB=null;puB=b;puT=performance.now();cfxSheetAct({target:e.target});},true);
  sh.addEventListener('pointercancel',function(){pdB=null;},true);
  sh.addEventListener('click',function(e){if(puB&&performance.now()-puT<800&&(!e.target.isConnected||(e.target.closest&&e.target.closest('button')===puB))){puB=null;return;}cfxSheetAct(e);});
  function cfxSheetAct(e){var b,s=SM.set||(SM.set=smDef());s.rg=s.rg||{};
    if((b=e.target.closest('[data-cfs]'))){var v=b.getAttribute('data-cfs').split(',');CFX.ssel=[+v[0],+v[1]];CFX.ed=null;cfxStemRender();return;}
    if((b=e.target.closest('[data-cfx]'))){if(!CFX.ssel)return;var f=b.getAttribute('data-cfx'),r={a:CFX.ssel[0],b:CFX.ssel[1],fx:f,p:JSON.parse(JSON.stringify(CFXT[f].p))};s.rg[CFX.sk]=cfxStemRg(CFX.sk).concat([r]);s.rg[CFX.sk]=cfxNorm(s.rg[CFX.sk]);CFX.ed=s.rg[CFX.sk][s.rg[CFX.sk].length-1].id;cfxStemChanged();return;}
    if((b=e.target.closest('[data-cfe]'))){var id=b.getAttribute('data-cfe');CFX.ed=CFX.ed===id?null:id;cfxStemRender();return;}
    if((b=e.target.closest('[data-cfd]'))){var id2=b.getAttribute('data-cfd');s.rg[CFX.sk]=cfxStemRg(CFX.sk).filter(function(r){return r.id!==id2;});cfxStemChanged();return;}
    if((b=e.target.closest('[data-cfst]'))){var r2=find(b.getAttribute('data-r'));if(r2){r2.p.st=b.getAttribute('data-cfst');cfxStemChanged();}return;}
    if(e.target.closest('#cfxPE')){cfxStemPlay(false);return;}if(e.target.closest('#cfxPO')){cfxStemPlay(true);return;}if(e.target.closest('#cfxPS')){cfxStop();return;}
    if(e.target.closest('#cfxBack')){cfxStemClose();var c=$('#smCard');if(c&&c.scrollIntoView)c.scrollIntoView({block:'nearest'});}}
  sh.addEventListener('input',function(e){var x=e.target;if(x.id==='cfxSa'||x.id==='cfxSb'){var A=+$('#cfxSa').value,B=+$('#cfxSb').value;CFX.ssel=B-A>=0.5?[Math.min(A,B),Math.max(A,B)]:null;cfxStemSelUi();return;}if(!x.hasAttribute('data-cfp'))return;var r=find(x.getAttribute('data-r')),k=x.getAttribute('data-cfp'),d=CFXP[k];if(!r)return;r.p[k]=+x.value;var o=x.parentNode.querySelector('output');if(o)o.textContent=dec(r.p[k],d[3]<1?1:0)+d[4];});
  sh.addEventListener('change',function(e){var x=e.target;if(x.hasAttribute('data-cfp')){cfxStemChanged();return;}if(x.hasAttribute('data-cfk')){var r=find(x.getAttribute('data-cfk')),v=+x.value;if(r){r.p.k=v<0?-1:v%12;r.p.mi=v>=12?1:0;cfxStemChanged();}}});}
