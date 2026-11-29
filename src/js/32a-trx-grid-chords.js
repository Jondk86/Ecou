/* ===================== TRANSCRIPTION: beat grid, chords, note check =====================
   Beat grid: onset strength (drums stem if there is one, else the mix) -> tempo (autocorrelation with comb support and a
   log-normal prior around 120 bpm, as in Song Doctor) -> dynamic-programming beat tracking (Ellis 2007) -> downbeat phase
   from kick/bass energy and chord changes. Notes are quantised to this grid (steps = 1/16 between detected beats).
   Chords: beat-synchronous chroma of the "other" (+ bass) stem, templates maj/min/7/sus4 + no chord, Viterbi with key-aware
   and bar-position-aware change costs; bass stem picks inversions. All DSP, on the main thread, linear time. */
function trxOnsetEnv(b){var sr=b.sampleRate,fps=100,n=Math.floor(b.length/sr*fps),c0=b.getChannelData(0),c1=b.numberOfChannels>1?b.getChannelData(1):c0;
  var aL=Math.exp(-2*Math.PI*200/sr),aH=Math.exp(-2*Math.PI*2000/sr),l1=0,h1=0,E=[new Float32Array(n),new Float32Array(n),new Float32Array(n)],mx=[1e-20,1e-20,1e-20],i,j,c;
  for(i=0;i<n;i++){var o0=Math.round(i*sr/fps),o1=Math.min(b.length,Math.round((i+1)*sr/fps)),e0=0,e1=0,e2=0;
    for(j=o0;j<o1;j++){var x=(c0[j]+c1[j])*0.5;l1=x+(l1-x)*aL;h1=x+(h1-x)*aH;var hi=x-h1,mi=h1-l1;e0+=l1*l1;e1+=mi*mi;e2+=hi*hi;}
    var w=Math.max(1,o1-o0);E[0][i]=e0/w;E[1][i]=e1/w;E[2][i]=e2/w;for(c=0;c<3;c++)if(E[c][i]>mx[c])mx[c]=E[c][i];}
  var all=new Float32Array(n),low=new Float32Array(n),mid=new Float32Array(n),pv=[0,0,0];
  for(i=0;i<n;i++){var v=0;for(c=0;c<3;c++){var le=Math.log(Math.max(E[c][i],mx[c]*1e-4)),d=i?Math.max(0,le-pv[c]):0;pv[c]=le;v+=d;if(c===0)low[i]=d;if(c===1)mid[i]=d;}all[i]=v;}
  function norm(a){var m=0,k;for(k=0;k<n;k++)m+=a[k];m/=Math.max(1,n);var s=0;for(k=0;k<n;k++){a[k]=Math.max(0,a[k]-m);s+=a[k]*a[k];}s=Math.sqrt(s/Math.max(1,n))||1;for(k=0;k<n;k++)a[k]/=s;}
  norm(all);norm(low);norm(mid);
  var sm=new Float32Array(n);for(i=0;i<n;i++){var s2=0,ww=0;for(j=-2;j<=2;j++){var q=i+j;if(q<0||q>=n)continue;var g=3-Math.abs(j);s2+=all[q]*g;ww+=g;}sm[i]=s2/ww;}
  return {all:sm,low:low,mid:mid,fps:fps,n:n};}
/* tempo in bpm and how clear it is. Window 80-160 bpm (log-normal prior around 120, 0.9 octave; the 110 prior of the old estimator lost Vibe Ace 130 -> 103).
   ref = the old estimator's reading: a 3:2, 2:3, 2:1 or 1:2 jump away from it is only accepted when it scores clearly (15%) better. */
function trxTempo(env,fps,ref){var n=env.length,R={};if(n<fps*4)return {bpm:0,clar:0};
  function raw(b){var k=Math.round(b*20);if(R[k]!=null)return R[k];var lag=60*fps/b,L=Math.floor(lag),f=lag-L,s=0;if(L+1>=n)return R[k]=0;for(var i=0;i+L+1<n;i++)s+=env[i]*(env[i+L]*(1-f)+env[i+L+1]*f);return R[k]=s/(n-L);}
  function sc(b){return (raw(b)+0.5*raw(2*b)+0.5*raw(b/2))*Math.exp(-0.5*Math.pow(Math.log(b/120)/Math.LN2/0.9,2));}
  function peak(a,z,st){var bb=a,bv=-1;for(var b=a;b<=z+1e-9;b+=st){var v=sc(b);if(v>bv){bv=v;bb=b;}}return [bb,bv];}
  var best=0,bv=-1,mean=0,cnt=0,b;for(b=80;b<=160;b+=0.5){var v=sc(b);mean+=v;cnt++;if(v>bv){bv=v;best=b;}}mean/=cnt;
  var pr=peak(best-0.5,best+0.5,0.05);best=pr[0];bv=pr[1];var alt=0;
  if(ref>=50){var q=best/ref;if([1.5,2/3,2,0.5].some(function(x){return Math.abs(q/x-1)<0.04;})){var rr=peak(ref*0.97,ref*1.03,0.05);if(rr[1]>0&&bv<rr[1]*1.15){alt=best;best=rr[0];bv=rr[1];}}}
  return {bpm:best,clar:mean>0?bv/mean:0,alt:alt};}
/* dynamic-programming beat tracker: best path of onset peaks with near-constant spacing */
function trxBeatTrack(env,fps,bpm){var n=env.length,P=60*fps/bpm,S=new Float32Array(n),bk=new Int32Array(n),lo=Math.max(1,Math.round(P/2)),hi=Math.round(P*2),al=100,i,j;
  for(i=0;i<n;i++){var best=-1e9,bj=-1;for(j=Math.max(0,i-hi);j<=i-lo;j++){var d=Math.log((i-j)/P),v=S[j]-al*d*d;if(v>best){best=v;bj=j;}}
    if(bj>=0&&best>0){S[i]=env[i]+best;bk[i]=bj;}else{S[i]=env[i];bk[i]=-1;}}
  var e=n-1,ev=-1e9;for(i=Math.max(0,n-hi);i<n;i++)if(S[i]>ev){ev=S[i];e=i;}
  var bt=[];for(i=e;i>=0;i=bk[i])bt.push(i);bt.reverse();
  function str(k){var m=0;for(var q=Math.max(0,k-3);q<=Math.min(n-1,k+3);q++)m=Math.max(m,env[q]);return m;}
  var ss=bt.map(str).slice().sort(function(a,b){return a-b;}),med=ss[ss.length>>1]||0;
  while(bt.length>4&&str(bt[0])<med*0.25)bt.shift();while(bt.length>4&&str(bt[bt.length-1])<med*0.25)bt.pop();
  return bt.map(function(k){return k/fps;});}
/* beat-synchronous chroma: src = [{b:AudioBuffer, w:weight, lo:Hz, hi:Hz}] */
function trxChroma(src,beats){var nb=beats.length,C=[],k;for(k=0;k<nb;k++)C.push(new Float64Array(12));if(nb<2)return C;
  src.forEach(function(S){if(!S.b)return;var b=S.b,sr=b.sampleRate,dec=Math.max(1,Math.round(sr/11025)),fs=sr/dec,ch=b.numberOfChannels,len=Math.floor(b.length/dec),x=new Float32Array(len),i,j,c;
    var a=1-Math.exp(-2*Math.PI*Math.min(S.hi*1.6,fs*0.4)/sr),z=[0,0,0,0];
    for(i=0;i<len;i++)for(j=0;j<dec;j++){var v=0,p=i*dec+j;for(c=0;c<ch;c++)v+=b.getChannelData(c)[p];v/=ch;for(var s=0;s<4;s++){z[s]+=a*(v-z[s]);v=z[s];}if(j===dec-1)x[i]=v;}
    var N=4096,hop=1024,F=fftInit(N),re=new Float64Array(N),im=new Float64Array(N),win=new Float64Array(N),pcOf=new Int8Array(N/2),wOf=new Float64Array(N/2);
    for(i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
    for(i=1;i<N/2;i++){var f=i*fs/N;pcOf[i]=-1;if(f<S.lo||f>S.hi)continue;var m=69+12*Math.log(f/440)/Math.LN2,r=Math.round(m);if(Math.abs(m-r)>0.4)continue;pcOf[i]=((r%12)+12)%12;wOf[i]=Math.cos((m-r)*Math.PI/0.8);}
    var bi=0;for(var st=0;st+N<=len;st+=hop){var tc=(st+N/2)/fs;while(bi<nb-1&&tc>=beats[bi+1])bi++;if(tc<beats[0]||(bi===nb-1&&tc>beats[nb-1]+(beats[nb-1]-beats[nb-2])))continue;
      for(i=0;i<N;i++){re[i]=x[st+i]*win[i];im[i]=0;}fft(F,re,im,false);var fr=new Float64Array(12),tot=0;
      for(i=1;i<N/2;i++){if(pcOf[i]<0)continue;var mg=Math.sqrt(re[i]*re[i]+im[i]*im[i]);fr[pcOf[i]]+=wOf[i]*Math.sqrt(mg);}
      for(i=0;i<12;i++)C[bi][i]+=fr[i]*S.w;}});
  return C;}
var TRXQ=[['maj',[0,4,7],[1,1,1],0],['min',[0,3,7],[1,1,1],0],['7',[0,4,7,10],[1,1,1,0.8],0.25],['sus4',[0,5,7],[1,1,1],0.45]];
var TRXSH=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],TRXFL=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
function trxCos(a,t){var d=0,na=0,nt=0;for(var i=0;i<12;i++){d+=a[i]*t[i];na+=a[i]*a[i];nt+=t[i]*t[i];}return na>0&&nt>0?d/Math.sqrt(na*nt):0;}
/* Pearson correlation (mean-centred cosine): sharper than cosine on the flat chroma of a full mix */
function trxCorr(a,t){var ma=0,mt=0,i;for(i=0;i<12;i++){ma+=a[i];mt+=t[i];}ma/=12;mt/=12;var d=0,na=0,nt=0;for(i=0;i<12;i++){var x=a[i]-ma,y=t[i]-mt;d+=x*y;na+=x*x;nt+=y*y;}return na>0&&nt>0?d/Math.sqrt(na*nt):0;}
function trxNorm(v){var m=0;for(var i=0;i<12;i++)m=Math.max(m,v[i]);if(m>0)for(i=0;i<12;i++)v[i]/=m;return v;}
/* note evidence per beat from the transcribed notes (duration overlap x confidence) */
function trxNoteChroma(parts,bt,w){var nb=bt.length,o=[],k;for(k=0;k<nb;k++)o.push(new Float64Array(12));var P=nb>1?bt[nb-1]-bt[nb-2]:0.5;
  parts.forEach(function(p){var pw=w(p);if(!pw)return;p.ev.forEach(function(e){var a=e.t,b=e.t+e.d,lo=0,hi=nb-1;while(hi-lo>1){var m=(lo+hi)>>1;if(bt[m]<=a)lo=m;else hi=m;}
    for(k=lo;k<nb&&bt[k]<b;k++){var e1=k<nb-1?bt[k+1]:bt[k]+P,ov=Math.min(b,e1)-Math.max(a,bt[k]);if(ov>0)o[k][((Math.round(e.m)%12)+12)%12]+=pw*ov*(e.a||0.5);}});});return o;}
/* key from summed chroma (Krumhansl profiles) -> [pc, minor?] */
function trxChKey(C){var h=new Array(12).fill(0);C.forEach(function(c){for(var i=0;i<12;i++)h[i]+=c[i];});var best=[0,false],bv=-2;
  for(var r=0;r<12;r++)[false,true].forEach(function(mi){var p=mi?KMIN:KMAJ,rot=[];for(var i=0;i<12;i++)rot.push(p[(i-r+12)%12]);var mh=0,mp=0;for(i=0;i<12;i++){mh+=h[i];mp+=rot[i];}mh/=12;mp/=12;var nu=0,dh=0,dp=0;for(i=0;i<12;i++){var a=h[i]-mh,b=rot[i]-mp;nu+=a*b;dh+=a*a;dp+=b*b;}var v=nu/Math.sqrt(dh*dp+1e-12);if(v>bv){bv=v;best=[r,mi];}});
  return best;}
/* Viterbi over chord labels on the beat grid. ph = beat index of the first downbeat. Returns segments {b,n,r,q,bs} */
function trxChordVit(C,Bs,ph,key){var nb=C.length,L=[],i,k;if(nb<2)return [];
  var sc=key[1]?[0,2,3,5,7,8,10,11]:[0,2,4,5,7,9,11],inK=function(r,iv){return iv.every(function(x){return sc.indexOf((x+r-key[0]+24)%12)>=0;});};
  L.push({r:-1,q:'N'});for(var r=0;r<12;r++)TRXQ.forEach(function(Q){var t=new Array(12).fill(0);Q[1].forEach(function(x,j){t[(r+x)%12]=Q[2][j]*(j===0?1.15:1);});L.push({r:r,q:Q[0],t:t,pen:Q[3],ink:inK(r,Q[1])});});
  var nL=L.length,K=8,en=C.map(function(c){var s=0;for(var q=0;q<12;q++)s+=c[q];return s;}),es=en.slice().sort(function(a,b){return a-b;}),emed=es[es.length>>1]||1;
  function emit(t,j){var lb=L[j];if(lb.q==='N')return K*(en[t]<emed*0.15?1:0.45);var c=C[t].slice();if(Bs){var bs=Bs[t],bm=0;for(var q=0;q<12;q++)bm=Math.max(bm,bs[q]);if(bm>0){var cm=Math.max.apply(null,c);for(q=0;q<12;q++)c[q]+=0.35*bs[q]/bm*cm;}}return K*trxCorr(c,lb.t)-lb.pen;}
  var V=new Float64Array(nL),bk=[],nv=new Float64Array(nL);for(k=0;k<nL;k++)V[k]=emit(0,k)-(L[k].ink===false?1.2:0);
  for(i=1;i<nb;i++){var pos=((i-ph)%4+4)%4,chg=pos===0?1.2:pos===2?2.4:4,bi=0;for(k=1;k<nL;k++)if(V[k]>V[bi])bi=k;var row=new Int16Array(nL);
    for(k=0;k<nL;k++){var stay=V[k],mv=V[bi]-chg-(L[k].ink===false?1:0);if(bi!==k&&mv>stay){nv[k]=mv;row[k]=bi;}else{nv[k]=stay;row[k]=k;}nv[k]+=emit(i,k);}
    bk.push(row);for(k=0;k<nL;k++)V[k]=nv[k];}
  var e=0;for(k=1;k<nL;k++)if(V[k]>V[e])e=k;var path=new Array(nb);path[nb-1]=e;for(i=nb-1;i>0;i--)path[i-1]=bk[i-1][path[i]];
  var seg=[];path.forEach(function(j,t){var l=seg[seg.length-1];if(l&&l.j===j)l.n++;else seg.push({b:t,n:1,j:j});});
  return seg.map(function(s){var lb=L[s.j],o={b:s.b,n:s.n,r:lb.r,q:lb.q,bs:-1};if(lb.r<0||!Bs)return o;var h=new Array(12).fill(0);
    for(var t=s.b;t<s.b+s.n;t++){var bm=0,ba=-1,tot=0;for(var q=0;q<12;q++){tot+=Bs[t][q];if(Bs[t][q]>bm){bm=Bs[t][q];ba=q;}}if(ba>=0&&bm>tot*0.2)h[ba]+=bm;}
    var hb=0;for(q=1;q<12;q++)if(h[q]>h[hb])hb=q;var iv=TRXQ.filter(function(Q){return Q[0]===lb.q;})[0][1];
    if(h[hb]>0&&hb!==lb.r&&iv.some(function(x){return (lb.r+x)%12===hb;}))o.bs=hb;
    if(o.q==='sus4'&&o.bs===(o.r+5)%12){o.r=o.bs;o.q='maj';o.bs=-1;}  /* Csus4 over F is an F chord (add9), not an inversion */
    return o;});}
function trxSpellRel(root,pc,iv){var L='CDEFGAB',NP=[0,2,4,5,7,9,11],li=L.indexOf(root[0]),st={3:2,4:2,5:3,7:4,10:6}[iv];if(st==null)return null;var l2=(li+st)%7,d=((pc-NP[l2])%12+12)%12;return L[l2]+(d===0?'':d===1?'#':d===11?'b':d===2?'##':'bb');}
function trxChName(c,flat){if(!c||c.r<0)return 'N.C.';var N=flat?TRXFL:TRXSH,rt=N[c.r],s=rt+({maj:'',min:'m','7':'7',sus4:'sus4'})[c.q];if(c.bs<0)return s;
  return s+'/'+(trxSpellRel(rt,c.bs,((c.bs-c.r)%12+12)%12)||N[c.bs]);}
/* the one key of the transcription, as an SKEYS entry (chords + notes when there are chords) */
function trxSKey(){var k=TRX.key;if(!k)return null;for(var i=0;i<SKEYS.length;i++){var e=SKEYS[i],mi=e[2]==='minor';if(mi===!!k[1]&&TONIC[mi?e[0].replace(/m$/,''):e[0]]===k[0])return e;}return null;}
function trxFlat(){var k=trxSKey();return k?k[1]<0:false;}
/* full analysis: beats, downbeat, key, chords. o = {mix, drums, other, bass, chords:bool} */
function trxAnalyse(o){TRX.gb=null;TRX.chords=null;TRX.beatsRaw=null;TRX.key=null;
  /* a lone melody (no drums, no chords to find) has no steady beat to track: keep the fixed tempo, which hurts free singing less */
  if(!o.drums&&!o.chords)return false;
  var src=o.drums&&trxRms(o.drums)>trxRms(o.mix||o.drums)*0.03?o.drums:o.mix,on=trxOnsetEnv(src),ref=o.mix?detectBpm(o.mix)||0:0,tp=trxTempo(on.all,on.fps,ref);
  /* cross-check: drums-stem tempo against the mix tempo; when they disagree, keep the one closer to the old estimate */
  var onM=src!==o.mix&&o.mix?trxOnsetEnv(o.mix):on,tm=onM===on?tp:trxTempo(onM.all,onM.fps,ref);TRX.tempoX={src:Math.round(tp.bpm*10)/10,mix:Math.round(tm.bpm*10)/10,old:ref};
  if(tm.bpm&&Math.abs(tp.bpm/tm.bpm-1)>0.03){var dS=ref?Math.abs(Math.log(tp.bpm/ref)):0,dM=ref?Math.abs(Math.log(tm.bpm/ref)):1;if(dM<dS||(!ref&&tm.clar>tp.clar)){tp=tm;on=onM;TRX.tempoX.used='mix';}}
  /* weak periodicity (no drums, rubato, choir): trust the old estimator's tempo rather than a weak peak */
  if(tp.clar<1.25&&ref>=50)tp={bpm:ref,clar:tp.clar,weak:true};
  TRX.gb=null;TRX.chords=null;TRX.bsrc=src===o.drums?'drums':'mix';TRX.clar=tp.clar;if(!tp.bpm||tp.clar<(o.force?1.05:1.25))return false;
  var bt=trxBeatTrack(on.all,on.fps,tp.bpm);if(bt.length<8)return false;
  /* phase: the tracker can lock onto the off-beat (keys/hi-hat on the "and"). The transcribed notes (bass and kick weighted up,
     trxOns) give a phase by coherence at the tracked tempo; if the beats sit half a beat away from it, move them to the half-beat points.
     (A kick/bass-energy test was tried first and picked the wrong side on the band renders: ch134 0.78 -> 0.) */
  var oo=trxOns();TRX.phase={shift:false};if(!TRX.phOff&&oo.length>=8){var Pp=60/tp.bpm,cph=trxCoh(oo,tp.bpm)[1],re=0,im=0;bt.forEach(function(t){var a=2*Math.PI*t/Pp-cph;re+=Math.cos(a);im+=Math.sin(a);});
    var dph=Math.atan2(im,re);TRX.phase.d=Math.round(dph*100)/100;if(Math.abs(dph)>Math.PI*0.6){var mids=[];for(var k0=0;k0<bt.length-1;k0++)mids.push((bt[k0]+bt[k0+1])/2);bt=mids;TRX.phase.shift=true;}}
  /* downbeat phase: kick/bass onsets on beat 1, plus harmonic change */
  var lowS=o.bass?trxOnsetEnv(o.bass).all:null,C=null,Bs=null;
  if(o.chords){C=trxChroma([{b:o.other||o.mix,w:1,lo:90,hi:2100}].concat(o.bass?[{b:o.bass,w:0.5,lo:38,hi:260}]:[]),bt);Bs=trxChroma([{b:o.bass||o.mix,w:1,lo:38,hi:220}],bt);
    var hp=(TRX.parts||[]).filter(function(p){return p.id==='other'||p.id==='bass'||(p.k==='poly'&&p.id==='main');});
    if(hp.length){var NC=trxNoteChroma(hp,bt,function(p){return p.id==='bass'?0.6:1;}),NB=trxNoteChroma(hp,bt,function(p){return p.id==='bass'?1:0;});
      C=C.map(function(c,k){var a=trxNorm(c),b=trxNorm(NC[k]);for(var q=0;q<12;q++)a[q]+=b[q];return a;});Bs=Bs.map(function(c,k){var a=trxNorm(c),b=trxNorm(NB[k]);for(var q=0;q<12;q++)a[q]+=b[q];return a;});}}
  var ps=[0,0,0,0],i;bt.forEach(function(t,k){var f=Math.round(t*on.fps),m=0,m2=0;for(var q=Math.max(0,f-3);q<=Math.min(on.n-1,f+3);q++){m=Math.max(m,on.low[q]);if(lowS&&q<lowS.length)m2=Math.max(m2,lowS[q]);}
    var hc=0;if(C&&k>0)hc=1-trxCos(C[k],C[k-1]);ps[k%4]+=m+0.5*m2+2*hc;});
  var ph=0;for(i=1;i<4;i++)if(ps[i]>ps[ph])ph=i;
  var key=null;if(C){var hc=new Array(12).fill(0),hn=new Array(12).fill(0);C.forEach(function(c){for(var q=0;q<12;q++)hc[q]+=c[q];});
    (TRX.parts||[]).forEach(function(p){if(p.k!=='drum'&&p.show!==false||p.id==='other')p.ev.forEach(function(e){hn[((Math.round(e.m)%12)+12)%12]+=e.d*(e.a||0.5);});});trxNorm(hc);trxNorm(hn);
    key=trxChKey([hc.map(function(x,q){return x+hn[q];})]);}var ch=C?trxChordVit(C,Bs,ph,key):null;
  /* grid index 0 = the downbeat at or before the first note (extrapolated backwards if needed) */
  var tf=1e9;(TRX.parts||[]).forEach(function(p){if(p.show!==false&&p.ev[0])tf=Math.min(tf,p.ev[0].t);});if(tf>1e8)tf=bt[0];
  var B=bt.slice(),d0=ph,P0=B[1]-B[0];while(B[d0]>tf+0.06){for(i=0;i<4;i++)B.unshift(B[0]-P0);}
  while(d0+4<B.length&&B[d0+4]<=tf+0.06)d0+=4;TRX.gb=B.slice(d0);TRX.key=key;
  var sh=d0-(B.length-bt.length);TRX.chords=ch?ch.map(function(c){return {b:c.b-sh,n:c.n,r:c.r,q:c.q,bs:c.bs};}).filter(function(c){return c.b+c.n>0;}):null;
  if(TRX.chords&&TRX.chords[0]&&TRX.chords[0].b<0){TRX.chords[0].n+=TRX.chords[0].b;TRX.chords[0].b=0;}
  TRX.bpm=trxGbBpm();TRX.beatsRaw=bt;return true;}
function trxGbBpm(){var B=TRX.gb,d=[];for(var i=1;i<B.length;i++)d.push(B[i]-B[i-1]);d.sort(function(a,b){return a-b;});return Math.round(600/(d[d.length>>1]||0.5))/10;}
/* time <-> step (1/16) on the beat grid, or on the fixed tempo when there is no grid */
function trxSt(t){var B=TRX.gb,n=B?B.length:0;if(n<2)return (t-TRX.t0)/(60/TRX.bpm/4);
  if(t<=B[0])return (t-B[0])/(B[1]-B[0])*4;if(t>=B[n-1])return (n-1+(t-B[n-1])/(B[n-1]-B[n-2]))*4;
  var a=0,b=n-1;while(b-a>1){var m=(a+b)>>1;if(B[m]<=t)a=m;else b=m;}return (a+(t-B[a])/(B[a+1]-B[a]))*4;}
function trxTm(s){var B=TRX.gb,n=B?B.length:0;if(n<2)return TRX.t0+s*60/TRX.bpm/4;var q=s/4,k=Math.floor(q);
  if(k<0)return B[0]+q*(B[1]-B[0]);if(k>=n-1)return B[n-1]+(q-n+1)*(B[n-1]-B[n-2]);return B[k]+(q-k)*(B[k+1]-B[k]);}
/* tempo buttons: ½ / 2x keep the grid, − / + switch to a fixed tempo from the first downbeat */
function trxGridHalf(){if(!TRX.gb)return false;TRX.gb=TRX.gb.filter(function(x,i){return i%2===0;});if(TRX.chords)TRX.chords=TRX.chords.map(function(c){var b=Math.floor(c.b/2);return {b:b,n:Math.max(1,Math.floor((c.b+c.n)/2)-b),r:c.r,q:c.q,bs:c.bs};}).filter(function(c){return c.n>0;});TRX.bpm=trxGbBpm();return true;}
function trxGridDbl(){if(!TRX.gb)return false;var o=[];TRX.gb.forEach(function(x,i,a){o.push(x);if(i<a.length-1)o.push((x+a[i+1])/2);});TRX.gb=o;if(TRX.chords)TRX.chords=TRX.chords.map(function(c){return {b:c.b*2,n:c.n*2,r:c.r,q:c.q,bs:c.bs};});TRX.bpm=trxGbBpm();return true;}
function trxGridOff(){if(TRX.gb){TRX.t0=TRX.gb[0];TRX.gb=null;}}
/* chord symbols per step for the score (one per chord change) */
function trxChSteps(flat){var o={};(TRX.chords||[]).forEach(function(c,i,a){var nm=trxChName(c,flat);if(i>0&&trxChName(a[i-1],flat)===nm)return;o[c.b*4]=nm;});return o;}
function trxSegSplit(seg,at){var out=[];seg.forEach(function(g){var cuts=Object.keys(at).map(Number).filter(function(s){return s>g.s&&s<g.s+g.d;}).sort(function(a,b){return a-b;});if(!cuts.length){out.push(g);return;}
  var s=g.s;cuts.concat([g.s+g.d]).forEach(function(c,k,a){out.push({s:s,d:c-s,notes:g.notes,tie:g.notes?(k<a.length-1||g.tie):false});s=c;});});return out;}
/* chords -> Song › Sections: one chord per bar (two when the chord changes on beat 3), 8 bars per section */
function trxChordsToSong(){var ch=TRX.chords;if(!ch||!ch.length){toast('No chords found in this recording.');return;}
  var nbeat=ch[ch.length-1].b+ch[ch.length-1].n,nbar=Math.max(1,Math.ceil(nbeat/4)),bars=[],last=null;
  function at(b){for(var i=0;i<ch.length;i++)if(b>=ch[i].b&&b<ch[i].b+ch[i].n)return ch[i].r>=0?[ch[i].r,ch[i].q]:null;return null;}
  for(var b=0;b<nbar;b++){var c1=at(b*4)||last,c2=at(b*4+2)||c1;if(!c1&&c2)c1=c2;if(!c1)c1=[TRX.key?TRX.key[0]:0,TRX.key&&TRX.key[1]?'min':'maj'];var e=c1.slice();if(c2&&(c2[0]!==c1[0]||c2[1]!==c1[1]))e.push(c2.slice());bars.push(e);last=c2||c1;}
  var made=0;for(var s0=0;s0<bars.length&&made<12;s0+=8){var part=bars.slice(s0,s0+8);while(part.length<8)part.push(part[part.length-1].slice(0,2));var s=secNew('Verse'+(made?' '+(made+1):''));s.name=(TRX.name||'Song').slice(0,18)+' '+(made+1);s.bars=part.length;s.chords=part;s.lyric='';
    if(TRX.key)s.key=TRX.key[0]===(GAR.key||0)?null:TRX.key[0];s.bpm=Math.round(TRX.bpm);SEC.list.push(s);made++;}
  secChanged(false);showTab('t-song');setTimeout(function(){var v=$('#secView');if(v&&v.scrollIntoView)v.scrollIntoView({block:'start'});},80);
  toast(made+' section'+(made>1?'s':'')+' with the transcribed chords added to Song › Sections. Edit any chord there.',4500);}
/* ---------- note check: piano roll, unsure notes in orange, tap to hear against the original, drag to fix ---------- */
var TRXF={x0:0,sel:null,drag:null,notes:[],span:64,focus:false,pc:null};
function trxConf(q){return q.e&&q.e.fix?1:clamp((q.e?q.e.a:0.5)*1.4,0,1)*(1-Math.min(0.6,(q.res||0)*1.2));}
function trxFixNotes(){var o=[];(TRX.parts||[]).forEach(function(p,pi){if(!p.show||p.k==='drum')return;trxQP(p).forEach(function(q){q.pi=pi;o.push(q);});});return o;}
var TRXPC=['#8FB8FF','#5CE1C6','#B69CFF','#D4FF3A'],TRXNN=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function trxFixSpan(){return TRXF.focus?32:TRXF.span;}
function trxFixDraw(){var cv=$('#trxFixCv');if(!cv||cv.offsetParent===null)return;var F=TRXF;cv.style.height=(F.focus?340:220)+'px';var W=cv.clientWidth,H=cv.clientHeight,dpr=window.devicePixelRatio||1;cv.width=W*dpr;cv.height=H*dpr;var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  trxT0();var ns=F.notes=trxFixNotes(),x0=F.x0,span=trxFixSpan(),vis=ns.filter(function(n){return n.s+n.l>x0&&n.s<x0+span;}),lo=127,hi=0,m;
  if(F.focus){var rows=Math.floor(H/26),c=F.pc;if(c==null){var ms=vis.map(function(n){return n.m;}).sort(function(a,b){return a-b;});c=ms.length?ms[ms.length>>1]:67;}F.pc=c;lo=Math.round(c-rows/2);hi=lo+rows-1;}
  else{vis.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);});if(lo>hi){lo=55;hi=79;}lo-=2;hi+=2;if(hi-lo<14){var cc=(hi+lo)/2;lo=Math.round(cc-7);hi=lo+14;}}
  var rh=H/(hi-lo+1),sw=W/span;F.geo={lo:lo,hi:hi,rh:rh,sw:sw};g.fillStyle='#15151c';g.fillRect(0,0,W,H);
  for(m=lo;m<=hi;m++){if([1,3,6,8,10].indexOf(((m%12)+12)%12)>=0){g.fillStyle='#1c1c26';g.fillRect(0,(hi-m)*rh,W,rh);}g.fillStyle='#666';g.font='10px sans-serif';
    if(F.focus)g.fillText(TRXNN[((m%12)+12)%12]+(Math.floor(m/12)-1),2,(hi-m+1)*rh-6);else if(m%12===0)g.fillText('C'+(Math.floor(m/12)-1),2,(hi-m+1)*rh-2);}
  var gs=span<=32?1:4;for(var s=0;s<=span;s+=gs){g.fillStyle=s%16===0?'#55556a':s%4===0?'#2a2a36':'#1e1e28';g.fillRect(s*sw,0,1,H);}
  g.fillStyle='#888';g.font='10px sans-serif';for(s=0;s<span;s+=16)g.fillText('bar '+(Math.floor((x0+s)/16)+1),s*sw+3,10);
  vis.forEach(function(n){var cf=trxConf(n),x=(n.s-x0)*sw,y=(hi-n.m)*rh,sel=F.sel===n.e;if(n.m<lo||n.m>hi)return;g.fillStyle=cf<0.4?'#FF8A3D':TRXPC[n.pi%4];g.globalAlpha=sel?1:0.85;g.fillRect(x+0.5,y+0.5,Math.max(3,n.l*sw-1),Math.max(3,rh-1));g.globalAlpha=1;if(sel){g.strokeStyle='#fff';g.lineWidth=2;g.strokeRect(x,y,Math.max(3,n.l*sw),rh);}});
  var lo2=ns.filter(function(n){return trxConf(n)<0.4;}).length;$('#trxFixN').textContent=ns.length?lo2+' of '+ns.length+' notes unsure (orange)':'';
  $('#trxFixPos').textContent=span>16?'Bars '+(Math.floor(x0/16)+1)+'–'+(Math.floor(x0/16)+span/16):'Bar '+(Math.floor(x0/16)+1);var fb=$('#trxFixFoc');if(fb){fb.setAttribute('aria-pressed',F.focus);fb.textContent=F.focus?'Overview':'Focus: 2 bars, big notes';}}
function trxFixHear(q,m){if(!ensureAudio())return;var T=ctx.currentTime+0.05,t=q.t!=null?q.t:trxTm(q.s),d=Math.max(0.15,Math.min(1.5,trxTm(q.s+q.l)-trxTm(q.s))),p=TRX.parts[q.pi],b=(p&&p.buf)||TRX.orig;
  if(TRXF.src){try{TRXF.src.stop();}catch(e){}}if(b){var s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;g.gain.value=0.8;s.connect(g);g.connect(ctx.destination);s.start(T,Math.max(0,t-0.05),d+0.1);TRXF.src=s;}
  playNote(KEYSI()[0]||1,m,0.8,T+0.05,d);}
function trxFixHit(px,py){var G=TRXF.geo;if(!G)return null;var best=null,bd=1e9;TRXF.notes.forEach(function(n){if(n.m<G.lo||n.m>G.hi)return;var x=(n.s-TRXF.x0)*G.sw,w=Math.max(3,n.l*G.sw),y=(G.hi-n.m)*G.rh+G.rh/2,dx=px<x?x-px:px>x+w?px-x-w:0,dy=Math.abs(py-y),d=dx+dy;if(dx<16&&dy<Math.max(16,G.rh/2+4)&&d<bd){bd=d;best=n;}});return best;}
function trxFixMove(d){var e=TRXF.sel;if(!e){toast('Tap a note first, then move it.',1400);return;}e.m=clamp(Math.round(e.m)+d,21,108);e.fix=1;var G=TRXF.geo;if(TRXF.focus&&G&&(e.m<G.lo||e.m>G.hi))TRXF.pc=e.m;trxFixDraw();
  var q=TRXF.notes.filter(function(n){return n.e===e;})[0];if(q)trxFixHear(q,e.m);trxSave();}
function trxFixBind(){var cv=$('#trxFixCv');if(!cv||cv._b)return;cv._b=1;
  function pt(e){var r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
  cv.addEventListener('pointerdown',function(e){var p=pt(e),n=trxFixHit(p[0],p[1]);if(!n)return;e.preventDefault();try{cv.setPointerCapture(e.pointerId);}catch(x){}TRXF.sel=n.e;TRXF.drag={n:n,y:p[1],m0:Math.round(n.e.m),off:0,rh:TRXF.geo.rh};trxFixHear(n,Math.round(n.e.m));trxFixDraw();});
  /* one semitone per row: the pitch follows the finger row by row */
  cv.addEventListener('pointermove',function(e){var D=TRXF.drag;if(!D)return;e.preventDefault();var off=Math.round((D.y-pt(e)[1])/D.rh);if(off!==D.off){D.off=off;D.n.e.m=clamp(D.m0+off,21,108);D.n.m=D.n.e.m;trxFixDraw();}});
  function up(){var D=TRXF.drag;TRXF.drag=null;if(!D)return;if(D.off){D.n.e.fix=1;trxFixHear(D.n,D.n.e.m);trxFixDraw();trxSave();}}
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  function endS(){var e=0;TRXF.notes.forEach(function(n){e=Math.max(e,n.s+n.l);});return e;}
  $('#trxFixL').addEventListener('click',function(){TRXF.x0=Math.max(0,TRXF.x0-trxFixSpan());trxFixDraw();});
  $('#trxFixR').addEventListener('click',function(){if(TRXF.x0+trxFixSpan()<endS())TRXF.x0+=trxFixSpan();trxFixDraw();});
  $('#trxFixZi').addEventListener('click',function(){if(TRXF.focus)return;if(TRXF.span>32)TRXF.span/=2;else{TRXF.focus=true;TRXF.pc=TRXF.sel?Math.round(TRXF.sel.m):null;}TRXF.x0=Math.floor(TRXF.x0/16)*16;trxFixDraw();});
  $('#trxFixZo').addEventListener('click',function(){if(TRXF.focus)TRXF.focus=false;else TRXF.span=Math.min(128,TRXF.span*2);TRXF.x0=Math.floor(TRXF.x0/16)*16;trxFixDraw();});
  $('#trxFixFoc').addEventListener('click',function(){TRXF.focus=!TRXF.focus;if(TRXF.focus){TRXF.pc=TRXF.sel?Math.round(TRXF.sel.m):null;var sn=TRXF.sel&&TRXF.notes.filter(function(n){return n.e===TRXF.sel;})[0];if(sn)TRXF.x0=Math.floor(sn.s/16)*16;}trxFixDraw();});
  $('#trxFixUp').addEventListener('click',function(){trxFixMove(1);});$('#trxFixDn').addEventListener('click',function(){trxFixMove(-1);});
  $('#trxAB').addEventListener('click',trxAB);$('#trxUseCh').addEventListener('click',trxChordsToSong);}
/* A/B: the written notes, synthesised, over the original recording */
function trxAB(){if(TRX.parts&&!TRX.orig){toast('The original audio is not kept after a reload. Choose the file again to compare.',3000);return;}if(!TRX.parts||!TRX.orig||!ensureAudio())return;var b=$('#trxAB');if(TRX.ab){try{TRX.ab.stop();}catch(e){}TRX.ab=null;transportStop();b.textContent='A/B: notes over the original';return;}
  var q=trxQuant(),T=ctx.currentTime+0.15,ti=KEYSI()[0]||1,s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=TRX.orig;g.gain.value=0.6;s.connect(g);g.connect(ctx.destination);s.start(T);TRX.ab=s;
  q.forEach(function(n){var t=n.t!=null?n.t:trxTm(n.s),te=n.te!=null?n.te:trxTm(n.s+n.l);if(t<0||t>TRX.orig.duration)return;playNote(ti,n.m,n.v*0.9,T+t,Math.max(0.08,te-t));});b.textContent='■ Stop A/B';
  s.onended=function(){if(TRX.ab===s){TRX.ab=null;b.textContent='A/B: notes over the original';}};}
/* MusicXML <harmony> for a chord symbol */
function trxHarmXml(c,flat){if(!c||c.r<0)return '';var N=flat?TRXFL:TRXSH;function stp(nm,tag){return '<'+tag+'-step>'+nm[0]+'</'+tag+'-step>'+(nm.length>1?'<'+tag+'-alter>'+(nm[1]==='#'?1:-1)*(nm.length-1)+'</'+tag+'-alter>':'');}
  var rt=N[c.r],kd={maj:['major',''],min:['minor','m'],'7':['dominant','7'],sus4:['suspended-fourth','sus4']}[c.q],x='<harmony><root>'+stp(rt,'root')+'</root><kind text="'+kd[1]+'">'+kd[0]+'</kind>';
  if(c.bs>=0){var bn=trxSpellRel(rt,c.bs,((c.bs-c.r)%12+12)%12)||N[c.bs];x+='<bass>'+stp(bn,'bass')+'</bass>';}return x+'</harmony>';}
function trxChObjs(){var o={};(TRX.chords||[]).forEach(function(c,i,a){if(i>0&&a[i-1].r===c.r&&a[i-1].q===c.q&&a[i-1].bs===c.bs)return;o[c.b*4]=c;});return o;}
/* last result survives a reload (notes, grid, chords; the audio itself is not kept) */
function trxSave(){try{if(!TRX.parts)return;localStorage.setItem('ecou.trxLast',JSON.stringify({v:1,name:TRX.name,mode:TRX.mode,bpm:TRX.bpm,t0:TRX.t0,gb:TRX.gb,chords:TRX.chords,key:TRX.key,bsrc:TRX.bsrc,dur:TRX.dur,
  parts:TRX.parts.map(function(p){return {id:p.id,name:p.name,k:p.k,clef:p.clef,show:p.show,ev:p.ev.map(function(e){var o={t:+e.t.toFixed(3),d:+e.d.toFixed(3),m:e.m,a:+(e.a||0).toFixed(2)};if(e.pad!=null)o.pad=e.pad;if(e.fix)o.fix=1;return o;})};})}));}catch(e){}}
function trxRestore(){try{var d=JSON.parse(localStorage.getItem('ecou.trxLast')||'null');if(!d||d.v!==1||!d.parts||!d.parts.length)return;
  TRX.name=d.name;TRX.bpm=d.bpm;TRX.t0=d.t0||0;TRX.gb=d.gb;TRX.chords=d.chords;TRX.key=d.key;TRX.bsrc=d.bsrc;TRX.dur=d.dur;TRX.parts=d.parts;TRX.orig=null;TRX.restored=true;trxShowRes();}catch(e){}}
