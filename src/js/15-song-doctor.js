function docWorker(){
  var FFTC={},CLO=self.CLO||50,CPW=self.CPW==null?1:self.CPW;
  function prog(f,m){self.postMessage({t:'prog',f:f,msg:m});}
  function fftPlan(n){if(FFTC[n])return FFTC[n];var rev=new Uint32Array(n),lg=Math.round(Math.log(n)/Math.LN2),i,j;for(i=0;i<n;i++){var r=0,x=i;for(j=0;j<lg;j++){r=(r<<1)|(x&1);x>>=1;}rev[i]=r;}
    var cs=new Float64Array(n/2),sn=new Float64Array(n/2);for(i=0;i<n/2;i++){cs[i]=Math.cos(-2*Math.PI*i/n);sn[i]=Math.sin(-2*Math.PI*i/n);}return (FFTC[n]={rev:rev,cs:cs,sn:sn,n:n});}
  function fft(P,re,im){var n=P.n,rev=P.rev,i,j,t;for(i=0;i<n;i++){j=rev[i];if(j>i){t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
    for(var size=2;size<=n;size<<=1){var h=size>>1,step=n/size;for(i=0;i<n;i+=size){for(j=0;j<h;j++){var k=j*step,wr=P.cs[k],wi=P.sn[k],a=i+j,b=a+h,xr=re[b]*wr-im[b]*wi,xi=re[b]*wi+im[b]*wr;re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;}}}}
  function bq(x,c,y){var b0=c[0],b1=c[1],b2=c[2],a1=c[3],a2=c[4],x1=0,x2=0,y1=0,y2=0,n=x.length;y=y||new Float32Array(n);for(var i=0;i<n;i++){var xi=x[i],v=b0*xi+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=xi;y2=y1;y1=v;y[i]=v;}return y;}
  function rbj(t,f,q,g,sr){var A=Math.pow(10,g/40),w=2*Math.PI*f/sr,cw=Math.cos(w),sw=Math.sin(w),al=sw/(2*q),sA=2*Math.sqrt(A)*al,b0,b1,b2,a0,a1,a2;
    if(t==='pk'){b0=1+al*A;b1=-2*cw;b2=1-al*A;a0=1+al/A;a1=-2*cw;a2=1-al/A;}
    else if(t==='ls'){b0=A*((A+1)-(A-1)*cw+sA);b1=2*A*((A-1)-(A+1)*cw);b2=A*((A+1)-(A-1)*cw-sA);a0=(A+1)+(A-1)*cw+sA;a1=-2*((A-1)+(A+1)*cw);a2=(A+1)+(A-1)*cw-sA;}
    else if(t==='hs'){b0=A*((A+1)+(A-1)*cw+sA);b1=-2*A*((A-1)+(A+1)*cw);b2=A*((A+1)+(A-1)*cw-sA);a0=(A+1)-(A-1)*cw+sA;a1=2*((A-1)-(A+1)*cw);a2=(A+1)-(A-1)*cw-sA;}
    else if(t==='hp'){b0=(1+cw)/2;b1=-(1+cw);b2=(1+cw)/2;a0=1+al;a1=-2*cw;a2=1-al;}
    else {b0=(1-cw)/2;b1=1-cw;b2=(1-cw)/2;a0=1+al;a1=-2*cw;a2=1-al;}
    return [b0/a0,b1/a0,b2/a0,a1/a0,a2/a0];}
  /* ITU-R BS.1770-4 K-weighting (same pre-filter + RLB constants as the app's loudness()) */
  function kco(sr){var f0=1681.974450955533,G0=3.999843853973347,Q=0.7071752369554196,K=Math.tan(Math.PI*f0/sr),Vh=Math.pow(10,G0/20),Vb=Math.pow(Vh,0.4996667741545416),a0=1+K/Q+K*K;
    var s1=[(Vh+Vb*K/Q+K*K)/a0,2*(K*K-Vh)/a0,(Vh-Vb*K/Q+K*K)/a0,2*(K*K-1)/a0,(1-K/Q+K*K)/a0];
    var f1=38.13547087602444,Q1=0.5003270373238773,K1=Math.tan(Math.PI*f1/sr),a1=1+K1/Q1+K1*K1;return [s1,[1,-2,1,2*(K1*K1-1)/a1,(1-K1/Q1+K1*K1)/a1]];}
  var KT=null;
  function segE(L,R,sr){var C=kco(sr),H=Math.round(0.1*sr),n=Math.floor(L.length/H),E=new Float64Array(n);if(!KT||KT.length!==L.length)KT=new Float32Array(L.length);var t=KT;
    [L,R].forEach(function(x){bq(x,C[0],t);bq(t,C[1],t);for(var j=0;j<n;j++){var s=0,o=j*H,e=o+H;for(var i=o;i<e;i++)s+=t[i]*t[i];E[j]+=s/H;}});return E;}
  function LU(e){return -0.691+10*Math.log10(e+1e-20);}
  function integ(E){var b=[],j;for(j=0;j+4<=E.length;j++)b.push((E[j]+E[j+1]+E[j+2]+E[j+3])/4);var g=b.filter(function(e){return LU(e)>-70;});if(!g.length)return -70;
    var m=0;g.forEach(function(e){m+=e;});m/=g.length;var th=LU(m)-10,s=0,c=0;g.forEach(function(e){if(LU(e)>th){s+=e;c++;}});return LU(s/Math.max(1,c));}
  function stCurve(E){var o=[],s=0;for(var j=0;j<E.length;j++){s+=E[j];if(j>=30)s-=E[j-30];if(j>=29)o.push(LU(Math.max(0,s)/30));}return o;}
  function lra(st){var g=st.filter(function(v){return v>-70;});if(g.length<2)return 0;var m=0;g.forEach(function(v){m+=Math.pow(10,(v+0.691)/10);});var th=LU(m/g.length)-20;
    g=g.filter(function(v){return v>th;}).sort(function(a,b){return a-b;});if(g.length<2)return 0;var q=function(p){return g[Math.min(g.length-1,Math.round(p*(g.length-1)))];};return q(0.95)-q(0.10);}
  /* 4x oversampled true peak: 24-tap Kaiser-windowed sinc per phase, evaluated wherever the signal is within 6 dB of its sample peak */
  var TPF=null;
  function tpTaps(){if(TPF)return TPF;TPF=[];var K=12,beta=7;function bes(x){var s=1,t=1;for(var k=1;k<30;k++){t*=(x/2)/k;s+=t*t;}return s;}var I0=bes(beta);
    for(var p=1;p<4;p++){var t=p/4,h=new Float64Array(2*K),sum=0,k;for(k=-K+1;k<=K;k++){var d=k-t,sc=Math.sin(Math.PI*d)/(Math.PI*d),r=d/(K+0.5),w=Math.abs(r)<1?bes(beta*Math.sqrt(1-r*r))/I0:0;h[k+K-1]=sc*w;sum+=sc*w;}for(k=0;k<2*K;k++)h[k]/=sum;TPF.push(h);}return TPF;}
  function tpeak(chs){var T=tpTaps(),K=12,pk=0;chs.forEach(function(x){var n=x.length,sp=0,i;for(i=0;i<n;i++){var a=x[i]<0?-x[i]:x[i];if(a>sp)sp=a;}if(sp>pk)pk=sp;var thr=sp*0.5;
      for(i=K;i<n-K-1;i++){var a0=x[i]<0?-x[i]:x[i],a1=x[i+1]<0?-x[i+1]:x[i+1];if(a0<thr&&a1<thr)continue;for(var p=0;p<3;p++){var h=T[p],s=0,o=i-K+1;for(var k=0;k<24;k++)s+=x[o+k]*h[k];if(s<0)s=-s;if(s>pk)pk=s;}}});return 20*Math.log10(pk+1e-12);}
  /* reference: pink-ish modern pop/rock long-term spectrum, level per octave (dB) at log2-spaced points */
  var REF=[[20,-9],[30,-3],[50,0],[100,0],[200,-2],[400,-5],[800,-8],[1600,-11],[3200,-14],[6400,-18],[12800,-24],[20000,-32]];
  function refDb(f){if(f<=REF[0][0])return REF[0][1];for(var i=1;i<REF.length;i++){if(f<=REF[i][0]){var a=REF[i-1],b=REF[i],u=Math.log(f/a[0])/Math.log(b[0]/a[0]);return a[1]+(b[1]-a[1])*u;}}return REF[REF.length-1][1];}
  var BANDS=[['sub',20,60],['bass',60,250],['lowmid',250,500],['mid',500,2000],['presence',2000,6000],['air',6000,20000]];
  var KMAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],KMIN=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  function pcorr(h,p,r){var mh=0,mp=0,i;for(i=0;i<12;i++){mh+=h[(i+r)%12];mp+=p[i];}mh/=12;mp/=12;var num=0,dh=0,dp=0;for(i=0;i<12;i++){var x=h[(i+r)%12]-mh,y=p[i]-mp;num+=x*y;dh+=x*x;dp+=y*y;}return num/Math.sqrt(dh*dp+1e-12);}
  function tempo(M,sr){
    /* rate-independent: 5 ms frames placed in seconds, fixed-Hz band filters (low <200 Hz, mid, high >2 kHz), log-energy flux per band = onset strength.
       Autocorrelation per lag, comb support at 2x and 1/2x, log-normal prior around 120 bpm (0.9 octave). A second number only for a near-equal half/double reading. */
    var s0=0,s1=M.length,lim=Math.round(sr*90);if(M.length>lim){s0=Math.floor((M.length-lim)/2);s1=s0+lim;}var fps=200,n=Math.floor((s1-s0)/sr*fps);if(n<400)return {bpm:0,alt:0};
    var aL=Math.exp(-2*Math.PI*200/sr),aH=Math.exp(-2*Math.PI*2000/sr),l1=0,h1=0,env=new Float32Array(n),pv=[0,0,0],i,j,c;
    for(i=0;i<n;i++){var o0=s0+Math.round(i*sr/fps),o1=s0+Math.round((i+1)*sr/fps),e=[0,0,0];for(j=o0;j<o1;j++){var x=M[j];l1=x+(l1-x)*aL;h1=x+(h1-x)*aH;var lo=l1,hi=x-h1,mi=h1-l1;e[0]+=lo*lo;e[1]+=mi*mi;e[2]+=hi*hi;}
      var v=0;for(c=0;c<3;c++){var le=Math.log(1e-10+e[c]/Math.max(1,o1-o0));if(i)v+=Math.max(0,le-pv[c]);pv[c]=le;}env[i]=v;}
    var m=0;for(i=0;i<n;i++)m+=env[i];m/=n;for(i=0;i<n;i++)env[i]=Math.max(0,env[i]-m);
    var R0={},raw=function(b){var key=Math.round(b*4);if(R0[key]!=null)return R0[key];var lag=60*fps/b,Lg=Math.floor(lag),f=lag-Lg,s=0;if(Lg+1>=n)return R0[key]=0;for(var k=0;k+Lg+1<n;k++)s+=env[k]*(env[k+Lg]*(1-f)+env[k+Lg+1]*f);return R0[key]=s/(n-Lg);};
    var sc=[];for(var b=50;b<=220;b+=0.5){var s=raw(b)+0.5*raw(2*b)+0.5*raw(b/2);sc.push([b,s*Math.exp(-0.5*Math.pow(Math.log2(b/120)/0.9,2))]);}
    var mean=0;sc.forEach(function(x){mean+=x[1];});mean/=sc.length;var pk=sc.filter(function(x,k){return (k===0||x[1]>=sc[k-1][1])&&(k===sc.length-1||x[1]>=sc[k+1][1]);}).sort(function(a,b){return b[1]-a[1];});
    if(!pk.length||pk[0][1]<mean*1.15)return {bpm:0,alt:0};var best=pk[0],alt=0;
    for(i=1;i<pk.length;i++){var q=pk[i][0]/best[0];if(pk[i][1]>best[1]*0.92&&(Math.abs(q/2-1)<0.03||Math.abs(q*2-1)<0.03)){alt=Math.round(pk[i][0]);break;}}
    return {bpm:Math.round(best[0]),alt:alt,conf:best[1]/mean};}
  /* beat grid over the WHOLE song around the coarse tempo: same 3-band onset flux, comb over tempo (0.01 bpm) x phase; a wrong tempo drifts off the
     onsets over 2-5 minutes, so this pins it to ~0.02 bpm. Snaps to a whole bpm only within 0.05, else 0.1 bpm. beats = onset peaks within 40 ms of the grid. */
  function beatTrack(M,sr,b0){var fps=200,n=Math.floor(M.length/sr*fps);if(!b0||n<2000)return null;var aL=Math.exp(-2*Math.PI*200/sr),aH=Math.exp(-2*Math.PI*2000/sr),l1=0,h1=0,env=new Float32Array(n),pv=[0,0,0],i,j,c,m=0;
    for(i=0;i<n;i++){var o0=Math.round(i*sr/fps),o1=Math.round((i+1)*sr/fps),e=[0,0,0];for(j=o0;j<o1;j++){var x=M[j];l1=x+(l1-x)*aL;h1=x+(h1-x)*aH;e[0]+=l1*l1;e[1]+=(h1-l1)*(h1-l1);e[2]+=(x-h1)*(x-h1);}
      var v=0;for(c=0;c<3;c++){var le=Math.log(1e-10+e[c]/Math.max(1,o1-o0));if(i)v+=Math.max(0,le-pv[c]);pv[c]=le;}env[i]=v;m+=v;}m/=n;for(i=0;i<n;i++)env[i]=Math.max(0,env[i]-m);
    var sm=new Float32Array(n);for(i=1;i<n-1;i++)sm[i]=0.25*env[i-1]+0.5*env[i]+0.25*env[i+1];
    var at=function(t){var k=Math.floor(t),f=t-k;return k<0||k+1>=n?0:sm[k]*(1-f)+sm[k+1]*f;};
    var score=function(b,ph){var P=60*fps/b,s=0;for(var t=ph;t<n-1;t+=P)s+=at(t);return s;};
    var best=[b0,0,-1],b,ph;for(b=b0-1.5;b<=b0+1.5001;b+=0.02){var P=60*fps/b;for(ph=0;ph<P;ph+=1){var sc=score(b,ph);if(sc>best[2])best=[b,ph,sc];}}
    for(b=best[0]-0.03;b<=best[0]+0.0301;b+=0.005)for(ph=best[1]-1;ph<=best[1]+1;ph+=0.125){var s2=score(b,ph);if(s2>best[2])best=[b,ph,s2];}
    var bt=best[0],P2=60*fps/bt,ph0=((best[1]%P2)+P2)%P2,beats=[],thr=0;for(i=0;i<n;i++)thr+=sm[i];thr=thr/n*1.5;
    for(var t=ph0;t<n-9;t+=P2){var k0=Math.max(1,Math.round(t-8)),k1=Math.min(n-2,Math.round(t+8)),bk=-1,bv=thr;for(j=k0;j<=k1;j++)if(sm[j]>bv&&sm[j]>=sm[j-1]&&sm[j]>=sm[j+1]){bv=sm[j];bk=j;}
      if(bk>0){var a=sm[bk-1],cc=sm[bk+1],dd=a-2*sm[bk]+cc,off=dd<0?0.5*(a-cc)/dd:0;beats.push(Math.round((bk+off)/fps*1e4)/1e4);}}
    /* grid phase from the onsets themselves: median residual of the detected beats against the comb grid */
    if(beats.length>8){var Pd=P2/fps,res=beats.map(function(t){var q=(t-ph0/fps)/Pd;return (q-Math.round(q))*Pd;}).sort(function(x,y){return x-y;}),md=res[res.length>>1];ph0=((ph0+md*fps)%P2+P2)%P2;}
    var bi=Math.round(bt);return {raw:Math.round(bt*1000)/1000,bpm:Math.abs(bt-bi)<=0.05?bi:Math.round(bt*10)/10,ph:ph0/fps,beats:beats};}
  function analyse(L,R,sr){
    var n=L.length,dur=n/sr,res={sr:sr,dur:dur},i,j,k;
    prog(0.03,'Measuring loudness');
    var E=segE(L,R,sr);res.lufs=integ(E);var st=stCurve(E);res.lra=lra(st);res.st=[];for(k=0;k<st.length;k+=5)res.st.push(Math.max(-60,st[k]));res.stHop=0.5;res.stOff=3;
    res.stMax=-70;st.forEach(function(v){if(v>res.stMax)res.stMax=v;});var mom=[];for(j=0;j+4<=E.length;j++)mom.push(LU((E[j]+E[j+1]+E[j+2]+E[j+3])/4));res.momMax=-70;mom.forEach(function(v){if(v>res.momMax)res.momMax=v;});
    prog(0.15,'Checking peaks (4x oversampled)');res.tp=tpeak([L,R]);var sp=0;for(i=0;i<n;i++){var a=Math.abs(L[i]),b=Math.abs(R[i]);if(a>sp)sp=a;if(b>sp)sp=b;}res.peak=20*Math.log10(sp+1e-12);
    var clip=0;for(i=1;i<n;i++){if((Math.abs(L[i])>0.9995&&Math.abs(L[i-1])>0.9995)||(Math.abs(R[i])>0.9995&&Math.abs(R[i-1])>0.9995))clip++;}res.clip=clip;
    prog(0.3,'Stereo image');
    var M=new Float32Array(n),S=new Float32Array(n),sLL=0,sRR=0,sLR=0,eM=0,eS=0,W=Math.round(sr),neg=0,win=0,wl=0,wr=0,wlr=0;
    for(i=0;i<n;i++){var l=L[i],r=R[i];sLL+=l*l;sRR+=r*r;sLR+=l*r;var mm=(l+r)*0.5,ss=(l-r)*0.5;M[i]=mm;S[i]=ss;eM+=mm*mm;eS+=ss*ss;wl+=l*l;wr+=r*r;wlr+=l*r;if((i+1)%W===0){if(wl>1e-6*W&&wr>1e-6*W){win++;if(wlr/Math.sqrt(wl*wr)<0)neg++;}wl=wr=wlr=0;}}
    res.corr=sLR/Math.sqrt(sLL*sRR+1e-20);res.widthDb=10*Math.log10((eS+1e-20)/(eM+1e-20));res.width=Math.sqrt((eS+1e-20)/(eM+1e-20));res.negFrac=win?neg/win:0;res.monoLoss=10*Math.log10((eM+1e-20)/((sLL+sRR)/2+1e-20));
    var lpc=rbj('lp',120,0.707,0,sr),Ml=bq(M,lpc),Sl=bq(S,lpc,S),eMl=0,eSl=0;for(i=0;i<n;i++){eMl+=Ml[i]*Ml[i];eSl+=Sl[i]*Sl[i];}res.lowSide=10*Math.log10((eSl+1e-20)/(eMl+1e-20));Ml=null;S=null;Sl=null;
    res.short=L.length/sr<30;prog(0.38,'Tempo');var T=tempo(M,sr);res.bpm=T.bpm;res.bpmAlt=T.alt;if(T.bpm&&!res.short){prog(0.4,'Beat grid');var BT=beatTrack(M,sr,T.bpm);if(BT){res.bpm=BT.bpm;res.bpmRaw=BT.raw;res.beat0=BT.ph;res.beats=BT.beats;}}
    /* spectrum frames: two real frames per complex FFT (N=8192, 50% overlap) */
    var N=8192,HOP=4096,half=N/2,P=fftPlan(N),re=new Float64Array(N),im=new Float64Array(N),hw=new Float64Array(N),avg=new Float64Array(half),nf=Math.max(0,Math.floor((n-N)/HOP)+1);
    for(i=0;i<N;i++)hw[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
    var NM=24,pc=new Int8Array(half),mb=new Int8Array(half),pw=new Float32Array(half),smc=new Float32Array(128),smi=new Int16Array(half);for(k=0;k<half;k++){var fq=k*sr/N,sm=fq>0?Math.round(12*Math.log2(fq/440)+69):-1;smi[k]=sm;pc[k]=fq>=CLO&&fq<=2500?((sm%12)+12)%12:-1;if(pc[k]>=0)smc[sm]++;mb[k]=fq>=50&&fq<16000?Math.floor(NM*Math.log(fq/50)/Math.log(16000/50)):-1;}for(k=0;k<half;k++)pw[k]=pc[k]>=0?1/smc[smi[k]]:0;
    var CH=new Float32Array(nf*12),MEL=new Float32Array(nf*NM),FT=new Float32Array(nf);
    function acc(f,k,p){avg[k]+=p;var c=pc[k];if(c>=0)CH[f*12+c]+=CPW?Math.sqrt(p)*pw[k]:Math.sqrt(p);var b=mb[k];if(b>=0)MEL[f*NM+b]+=p;}
    for(var f=0;f<nf;f+=2){var oa=f*HOP,ob=(f+1)*HOP,two=f+1<nf;for(i=0;i<N;i++){re[i]=M[oa+i]*hw[i];im[i]=two?M[ob+i]*hw[i]:0;}fft(P,re,im);
      for(k=0;k<half;k++){var nk=k?N-k:0,ar=re[k]+re[nk],ai=im[k]-im[nk],br=im[k]+im[nk],bi=re[k]-re[nk];acc(f,k,(ar*ar+ai*ai)/4);if(two)acc(f+1,k,(br*br+bi*bi)/4);}
      FT[f]=(oa+N/2)/sr;if(two)FT[f+1]=(ob+N/2)/sr;if(f%240===0)prog(0.4+0.4*f/nf,'Listening to the music');}
    M=null;
    /* frequency balance vs reference */
    var bands=BANDS.map(function(B){var s=0,r=0;for(k=1;k<half;k++){var fq=k*sr/N;if(fq<B[1]||fq>=B[2])continue;s+=avg[k];r+=Math.pow(10,refDb(fq)/10)/(fq*Math.LN2);}return {id:B[0],lo:B[1],hi:B[2],db:10*Math.log10(s+1e-30),ref:10*Math.log10(r+1e-30)};});
    var dv=bands.map(function(b){return b.db-b.ref;}).sort(function(a,b){return a-b;}),med=(dv[2]+dv[3])/2;bands.forEach(function(b){b.dev=Math.round((b.db-b.ref-med)*10)/10;});res.bands=bands;
    prog(0.82,'Key and chords');
    var tot=new Float64Array(12);for(f=0;f<nf;f++)for(k=0;k<12;k++)tot[k]+=CH[f*12+k];var keys=[];for(var rt=0;rt<12;rt++){keys.push([rt,'maj',pcorr(tot,KMAJ,rt)]);keys.push([rt,'min',pcorr(tot,KMIN,rt)]);}
    keys.sort(function(a,b){return b[2]-a[2];});res.key=keys[0];res.key2=keys[1];
    /* bars */
    var t0=0;for(j=0;j<mom.length;j++){if(mom[j]>res.lufs-20){t0=j*0.1;break;}}var bar=res.bpm?240/res.bpm:2;while(bar<1.6)bar*=2;res.bar=bar;res.t0=t0;
    var nb=Math.max(0,Math.floor((dur-t0)/bar)),bars=[],feat=[];
    for(var bi2=0;bi2<nb;bi2++){var ta=t0+bi2*bar,tb=ta+bar,ch=new Float64Array(12),ml=new Float64Array(NM),cnt=0;for(f=0;f<nf;f++){if(FT[f]<ta||FT[f]>=tb)continue;cnt++;for(k=0;k<12;k++)ch[k]+=CH[f*12+k];for(k=0;k<NM;k++)ml[k]+=MEL[f*NM+k];}
      var e0=Math.floor(ta*10),e1=Math.min(E.length,Math.ceil(tb*10)),es=0;for(j=e0;j<e1;j++)es+=E[j];var lu=LU(es/Math.max(1,e1-e0));
      var mf=[];for(var c=1;c<=12;c++){var s=0;for(k=0;k<NM;k++)s+=Math.log10(ml[k]/Math.max(1,cnt)+1e-10)*Math.cos(Math.PI*c*(k+0.5)/NM);mf.push(s);}
      var cs=0;for(k=0;k<12;k++)cs+=ch[k];var chn=[];for(k=0;k<12;k++)chn.push(cs>0?ch[k]/cs:0);
      var bc='',bs=-1,ks=res.key[0],kmin=res.key[1]==='min',dia=kmin?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];for(var r0=0;r0<12;r0++){[[0,4,7,'maj'],[0,3,7,'min']].forEach(function(tp){var v=chn[(r0+tp[0])%12]+chn[(r0+tp[1])%12]+chn[(r0+tp[2])%12],inK=dia.indexOf(((r0-ks)%12+12)%12)>=0;if(inK)v+=0.03;if(v>bs){bs=v;bc=r0+(tp[3]==='min'?'m':'');}});}
      bars.push({t:Math.round(ta*100)/100,lu:Math.round(lu*10)/10,ch:bs>0.36?bc:''});feat.push({c:chn,m:mf,e:lu});}
    res.bars=bars;
    prog(0.9,'Finding the sections');
    var secs=[];if(nb>=4&&!res.short){
      var D=12+12+1,mean=new Float64Array(D),sd=new Float64Array(D),V=feat.map(function(x){var cn=0,q;for(q=0;q<12;q++)cn+=x.c[q]*x.c[q];cn=Math.sqrt(cn)||1;return x.c.map(function(v){return v/cn;}).concat(x.m).concat([x.e]);});
      for(k=12;k<D;k++){var s1=0,s2=0;V.forEach(function(v){s1+=v[k];s2+=v[k]*v[k];});mean[k]=s1/nb;sd[k]=Math.sqrt(Math.max(1e-9,s2/nb-mean[k]*mean[k]));}
      V=V.map(function(v){var o=v.slice(),q;for(q=0;q<12;q++)o[q]=v[q]/Math.sqrt(12)*2.2;for(q=12;q<24;q++)o[q]=(v[q]-mean[q])/sd[q]/Math.sqrt(12);o[24]=(v[24]-mean[24])/sd[24]*0.6;var nn=0;for(q=0;q<D;q++)nn+=o[q]*o[q];nn=Math.sqrt(nn)||1;for(q=0;q<D;q++)o[q]/=nn;return o;});
      var Sm=[];for(i=0;i<nb;i++){Sm.push(new Float32Array(nb));for(j=0;j<nb;j++){var dd=0;for(k=0;k<D;k++)dd+=V[i][k]*V[j][k];Sm[i][j]=dd;}}
      var Kk=nb>=24?4:2,nov=new Float64Array(nb);for(i=1;i<nb;i++){var sv=0;for(var aa=-Kk;aa<Kk;aa++)for(var b2=-Kk;b2<Kk;b2++){var x1=i+aa,x2=i+b2;if(x1<0||x2<0||x1>=nb||x2>=nb)continue;var g=Math.exp(-((aa+0.5)*(aa+0.5)+(b2+0.5)*(b2+0.5))/(Kk*Kk));sv+=((aa<0)===(b2<0)?1:-1)*g*Sm[x1][x2];}nov[i]=sv;}
      var nm=0,ns=0;for(i=1;i<nb;i++){nm+=nov[i];ns+=nov[i]*nov[i];}nm/=Math.max(1,nb-1);ns=Math.sqrt(Math.max(0,ns/Math.max(1,nb-1)-nm*nm));
      var cand=[];for(i=2;i<nb-1;i++){var ok=nov[i]>nm+0.35*ns;for(j=Math.max(1,i-3);j<=Math.min(nb-1,i+3);j++)if(nov[j]>nov[i])ok=false;if(ok)cand.push(i);}
      cand.sort(function(a,b){return nov[b]-nov[a];});var bnd=[];cand.forEach(function(c){if(bnd.length>=11)return;if(bnd.every(function(x){return Math.abs(x-c)>=4;})&&c>=2&&nb-c>=2)bnd.push(c);});bnd.sort(function(a,b){return a-b;});
      var edges=[0].concat(bnd).concat([nb]);for(i=0;i+1<edges.length;i++){var s0=edges[i],s1b=edges[i+1],cen=new Float64Array(D),es2=0;for(j=s0;j<s1b;j++){for(k=0;k<D;k++)cen[k]+=V[j][k];es2+=Math.pow(10,feat[j].e/10);}var cn2=0;for(k=0;k<D;k++)cn2+=cen[k]*cen[k];cn2=Math.sqrt(cn2)||1;for(k=0;k<D;k++)cen[k]/=cn2;
        secs.push({b0:s0,b1:s1b,t0:t0+s0*bar,t1:t0+s1b*bar,lu:Math.round(10*Math.log10(es2/(s1b-s0)+1e-20)*10)/10,cen:cen});}
      var sims=[];for(i=0;i<secs.length;i++)for(j=i+1;j<secs.length;j++){var d3=0;for(k=0;k<D;k++)d3+=secs[i].cen[k]*secs[j].cen[k];sims.push(d3);}sims.sort(function(a,b){return a-b;});
      var thr=sims.length?Math.max(0.55,sims[Math.floor(sims.length*0.6)]):1,protos=[];
      secs.forEach(function(s){var best=-1,bv=-2;protos.forEach(function(p,pi){var d4=0;for(k=0;k<D;k++)d4+=p[k]*s.cen[k];if(d4>bv){bv=d4;best=pi;}});if(bv>=thr)s.lab=best;else{s.lab=protos.length;protos.push(s.cen);}});
      var mg=[];secs.forEach(function(s){delete s.cen;var p=mg[mg.length-1];if(p&&p.lab===s.lab){p.b1=s.b1;p.t1=s.t1;}else mg.push(s);});var lmap={};mg.forEach(function(s){if(lmap[s.lab]==null)lmap[s.lab]=Object.keys(lmap).length;s.lab=lmap[s.lab];s.L='ABCDEFGHIJ'.charAt(Math.min(9,s.lab));var e=0;for(var q=s.b0;q<s.b1;q++)e+=Math.pow(10,bars[q].lu/10);s.lu=Math.round(10*Math.log10(e/(s.b1-s.b0)+1e-20)*10)/10;});secs=mg;
      /* sections shorter than 12 s join the neighbour closest in level, then equal neighbours merge and letters are reassigned */
      var mrg=true;while(mrg&&secs.length>1){mrg=false;for(i=0;i<secs.length;i++){var sx=secs[i];if(sx.t1-sx.t0>=12)continue;var pv=secs[i-1],nx=secs[i+1],tg=!pv?nx:!nx?pv:(Math.abs(pv.lu-sx.lu)<=Math.abs(nx.lu-sx.lu)?pv:nx);
        if(tg===pv){pv.b1=sx.b1;pv.t1=sx.t1;}else{nx.b0=sx.b0;nx.t0=sx.t0;}secs.splice(i,1);mrg=true;break;}}
      var mg2=[];secs.forEach(function(s){var p=mg2[mg2.length-1];if(p&&p.lab===s.lab){p.b1=s.b1;p.t1=s.t1;}else mg2.push(s);});var lm2={};
      mg2.forEach(function(s){if(lm2[s.lab]==null)lm2[s.lab]=Object.keys(lm2).length;s.lab=lm2[s.lab];s.L='ABCDEFGHIJ'.charAt(Math.min(9,s.lab));var e=0;for(var q=s.b0;q<s.b1;q++)e+=Math.pow(10,bars[q].lu/10);s.lu=Math.round(10*Math.log10(e/(s.b1-s.b0)+1e-20)*10)/10;});secs=mg2;
    } else if(nb>0)secs.push({b0:0,b1:nb,t0:t0,t1:t0+nb*bar,lu:res.lufs,lab:0,L:'A'});
    res.secs=secs;bars.forEach(function(b,bi3){secs.forEach(function(s){if(bi3>=s.b0&&bi3<s.b1)b.L=s.L;});});
    prog(1,'Writing the report');return res;}
  /* ---- Spec 3: section balance. Short-term loudness (EBU R128, 3 s) per section on the master, against the median of the other sections,
     minus the same difference in the mix as it was before mastering ("the levels you set"). ---- */
  function secLv(E,a,b){var j0=Math.max(0,Math.round(a*10)),j1=Math.min(E.length,Math.round(b*10)),s=0,c=0,w=0,j;if(j1-j0<5)return -70;
    if(j1-j0>=30){for(j=j0;j<j1;j++){w+=E[j];if(j-j0>=30)w-=E[j-30];if(j-j0>=29){var v=w/30;if(LU(v)>-70){s+=v;c++;}}}}else{for(j=j0;j<j1;j++)s+=E[j];c=j1-j0;}return c?LU(s/c):-70;}
  function medX(a,i){var o=a.filter(function(v,k){return k!==i&&v>-70;}).sort(function(x,y){return x-y;}),n=o.length;return n?(n%2?o[n>>1]:(o[n/2-1]+o[n/2])/2):NaN;}
  function lowE(L,R,sr){var n=L.length,m=new Float32Array(n),i;for(i=0;i<n;i++)m[i]=(L[i]+R[i])*0.5;var lo=bq(m,rbj('lp',150,0.707,0,sr)),H=Math.round(0.1*sr),nb=Math.floor(n/H),a=new Float64Array(nb),t=new Float64Array(nb);
    for(var j=0;j<nb;j++){var x=0,y=0;for(i=j*H;i<(j+1)*H;i++){x+=lo[i]*lo[i];y+=m[i]*m[i];}a[j]=x;t[j]=y;}return [a,t];}
  function secCheck(oL,oR,rL,rR,sr,secs,pre){if(!secs||secs.length<2)return null;var Em=segE(oL,oR,sr).slice(),Er=segE(rL,rR,sr).slice(),Ep=pre?segE(pre[0],pre[1],sr):Er,lw=lowE(rL,rR,sr);
    var m=secs.map(function(s){return secLv(Em,s[0],s[1]);}),r=secs.map(function(s){return secLv(Er,s[0],s[1]);}),p=secs.map(function(s){return secLv(Ep,s[0],s[1]);}),
      ls=secs.map(function(s){var a=0,t=0,j0=Math.round(s[0]*10),j1=Math.min(lw[0].length,Math.round(s[1]*10));for(var j=j0;j<j1;j++){a+=lw[0][j];t+=lw[1][j];}return 10*Math.log10((a+1e-20)/(t+1e-20));});
    /* drift = this section's change (master minus before) against the median change of the other sections: one section that moved cannot drag the others' reference */
    var cr=m.map(function(v,i){return v-r[i];}),cp=m.map(function(v,i){return v-p[i];});
    return secs.map(function(s,i){var mm=medX(m,i),mr=medX(r,i),ml=medX(ls,i);return {t0:s[0],t1:s[1],n:s[2]||'',lu:Math.round(m[i]*10)/10,ref:Math.round(r[i]*10)/10,abs:Math.round((m[i]-mm)*10)/10,rel:Math.round((r[i]-mr)*10)/10,
      d:Math.round((cr[i]-medX(cr,i))*10)/10,dp:Math.round((cp[i]-medX(cp,i))*10)/10,low:Math.round((ls[i]-ml)*10)/10};});}
  /* compensating gain per section BEFORE the master chain (50 ms ramps) */
  function secGain(L,R,sr,list){if(!list||!list.length)return;var n=L.length,g=new Float32Array(n),i,F=Math.round(0.05*sr);for(i=0;i<n;i++)g[i]=1;
    list.forEach(function(x){var a=Math.max(0,Math.round(x[0]*sr)),b=Math.min(n,Math.round(x[1]*sr)),v=Math.pow(10,(x[2]||0)/20);for(i=a;i<b;i++){var r=Math.min(1,(i-a+1)/F,(b-i)/F);g[i]*=1+(v-1)*r;}});
    for(i=0;i<n;i++){L[i]*=g[i];R[i]*=g[i];}}
  /* ---- Spec 5: tonal balance, octave bands (power, dB) of the master; also the share of energy below 1.6 kHz ---- */
  var OCT=[31.25,62.5,125,250,500,1000,2000,4000,8000,16000];
  function octRef(){return OCT.slice(0,-1).map(function(lo,i){var hi=OCT[i+1],r=0;for(var f=lo;f<hi;f*=1.01)r+=Math.pow(10,refDb(f)/10)*Math.log(1.01)/Math.LN2;return 10*Math.log10(r);});}
  function octProf(L,R,sr){var N=8192,P=fftPlan(N),re=new Float64Array(N),im=new Float64Array(N),hw=new Float64Array(N),pw=new Float64Array(N/2),n=L.length,i,k,nf=Math.max(1,Math.floor((n-N)/N)),st=Math.max(1,Math.floor(nf/300)),c=0;
    for(i=0;i<N;i++)hw[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
    for(var f=0;f+1<nf;f+=2*st){var a=f*N,b=(f+st)*N;if(b+N>n)break;for(i=0;i<N;i++){re[i]=(L[a+i]+R[a+i])*0.5*hw[i];im[i]=(L[b+i]+R[b+i])*0.5*hw[i];}fft(P,re,im);
      for(k=1;k<N/2;k++){var nk=N-k,ar=re[k]+re[nk],ai=im[k]-im[nk],br=im[k]+im[nk],bi=re[k]-re[nk];pw[k]+=(ar*ar+ai*ai+br*br+bi*bi)/4;}c+=2;}
    var db=OCT.slice(0,-1).map(function(lo,j){var hi=OCT[j+1],s=0;for(k=Math.ceil(lo*N/sr);k<Math.min(N/2,Math.ceil(hi*N/sr));k++)s+=pw[k];return 10*Math.log10(s/Math.max(1,c)+1e-30);}),tot=0,lo16=0;
    /* share below 1.6 kHz as a loudness meter hears it (BS.1770 K-weighting), not raw power, which bass dominates in every mix */
    var KC=kco(sr),m2=function(c,w){var cr=Math.cos(w),ci=-Math.sin(w),c2=Math.cos(2*w),s2=-Math.sin(2*w),nr=c[0]+c[1]*cr+c[2]*c2,ni=c[1]*ci+c[2]*s2,dr=1+c[3]*cr+c[4]*c2,di=c[3]*ci+c[4]*s2;return (nr*nr+ni*ni)/(dr*dr+di*di);};
    for(k=1;k<N/2;k++){var fq=k*sr/N;if(fq<20)continue;var w=2*Math.PI*k/N,v=pw[k]*m2(KC[0],w)*m2(KC[1],w);tot+=v;if(fq<1600)lo16+=v;}return {db:db,lo16:tot?lo16/tot:1};}
  function tonal(L,R,sr,tref){var p=octProf(L,R,sr),ref=tref&&tref.length===9?tref:octRef(),dv=p.db.map(function(v,i){return v-ref[i];}),s=dv.slice().sort(function(a,b){return a-b;}),med=s[4];
    return {db:p.db.map(function(v){return Math.round(v*10)/10;}),dev:dv.map(function(v){return Math.round((v-med)*10)/10;}),lo16:p.lo16,own:!!(tref&&tref.length===9)};}
  /* reference = the song before any effect (the original = the stems as split), placed at its offset in the Studio render; pre = the Studio mix before the master chain */
  var REF0=null;function refAt(n){var L=new Float32Array(n),R=new Float32Array(n),off=REF0.off|0,i;for(i=Math.max(0,off);i<n;i++){var j=i-off;if(j>=REF0.L.length)break;L[i]=REF0.L[j];R[i]=REF0.R[j];}return [L,R];}
  function post(r,o,pre){if(o.secs){if(o.useRef&&REF0){var q=refAt(SRC.L.length);r.secb=secCheck(r.L,r.R,q[0],q[1],SRC.sr,o.secs,[SRC.L,SRC.R]);r.refUsed=1;}else r.secb=secCheck(r.L,r.R,SRC.L,SRC.R,SRC.sr,o.secs,pre);}r.ton=tonal(r.L,r.R,SRC.sr,o.tref);return r;}
  /* ---- auto-master ---- */
  var LB={};
  function limit(L,R,pre,ceil,sr,oL,oR){var n=L.length,LA=Math.max(1,Math.round(0.003*sr)),rel=1-Math.exp(-1/(0.08*sr));if(!LB.n||LB.n!==n){LB={n:n,q:new Float32Array(n),m:new Float32Array(n),dq:new Int32Array(n)};}
    var q=LB.q,m=LB.m,dq=LB.dq,i,h=0,t=0;for(i=0;i<n;i++){var a=Math.abs(L[i]),b=Math.abs(R[i]),p=(a>b?a:b)*pre;q[i]=p>ceil?ceil/p:1;}
    for(i=n-1;i>=0;i--){while(t>h&&q[dq[t-1]]>=q[i])t--;dq[t++]=i;while(dq[h]>i+LA)h++;m[i]=q[dq[h]];}
    var s=0,g=1,grs=0,grm=1;for(i=0;i<n;i++){s+=m[i];if(i>LA)s-=m[i-LA-1];var av=s/Math.min(i+1,LA+1);if(av<g)g=av;else g+=(av-g)*rel;if(g>av)g=av;oL[i]=L[i]*pre*g;oR[i]=R[i]*pre*g;grs+=g;if(g<grm)grm=g;}
    return {avg:-20*Math.log10(grs/n),max:-20*Math.log10(grm)};}
  function master(L,R,sr,o){var n=L.length,i;secGain(L,R,sr,o.sgain);prog(0.05,'Shaping the tone');
    /* the A/B plays the loudest section: measure that same stretch (BS.1770 gated) before and after, so the level match is exact there */
    var abR=o.ab?[Math.max(0,Math.round(o.ab[0]*sr)),Math.min(n,Math.round(o.ab[1]*sr))]:null;if(abR&&abR[1]-abR[0]<sr)abR=null;var luA=abR?integ(segE(L.subarray(abR[0],abR[1]),R.subarray(abR[0],abR[1]),sr)):null;
    var GF=o.gf||[60,130,380,1100,3500,9000],F=[['ls',GF[0],0.707,o.g[0]],['pk',GF[1],0.9,o.g[1]],['pk',GF[2],1.0,o.g[2]],['pk',GF[3],0.7,o.g[3]],['pk',GF[4],0.9,o.g[4]],['hs',GF[5],0.707,o.g[5]]];
    F.forEach(function(f){if(Math.abs(f[3])<0.05)return;var c=rbj(f[0],f[1],f[2],f[3],sr);bq(L,c,L);bq(R,c,R);});
    if(o.width){prog(0.15,'Widening');var lp=rbj('lp',300,0.707,0,sr),Sd=new Float32Array(n);for(i=0;i<n;i++)Sd[i]=(L[i]-R[i])*0.5;var Sl=bq(Sd,lp);for(i=0;i<n;i++){var add=(Sd[i]-Sl[i])*0.2;L[i]+=add;R[i]-=add;}}
    if(o.monoBass){var lp2=rbj('lp',110,0.707,0,sr),Sd2=new Float32Array(n);for(i=0;i<n;i++)Sd2[i]=(L[i]-R[i])*0.5;var Sl2=bq(Sd2,lp2);for(i=0;i<n;i++){L[i]-=Sl2[i];R[i]+=Sl2[i];}}
    prog(0.25,'Glue compression');var ms=0;for(i=0;i<n;i++)ms+=(L[i]*L[i]+R[i]*R[i])*0.5;var thr=10*Math.log10(ms/n+1e-20)+3,ratio=1.6,knee=6,ea=Math.exp(-1/(0.03*sr)),ga=1-Math.exp(-1/(0.015*sr)),gr2=1-Math.exp(-1/(0.25*sr)),env=ms/n,gdb=0,gsum=0;
    for(i=0;i<n;i++){var x=(L[i]*L[i]+R[i]*R[i])*0.5;env=ea*env+(1-ea)*x;var lv=10*Math.log10(env+1e-20),ov=lv-thr,tg=0;if(ov>knee/2)tg=ov*(1-1/ratio);else if(ov>-knee/2){var u=ov+knee/2;tg=(1-1/ratio)*u*u/(2*knee);}if(tg>4)tg=4;gdb+=(tg-gdb)*(tg>gdb?ga:gr2);var gg=Math.pow(10,-gdb/20);L[i]*=gg;R[i]*=gg;gsum+=gdb;}
    var glue=gsum/n,oL=new Float32Array(n),oR=new Float32Array(n),ceil=Math.pow(10,-1.4/20),tgt=o.target,lu0=integ(segE(L,R,sr)),best=null,tp=0,gr=null;
    for(var pass=0;pass<4;pass++){var pdb=tgt-lu0,pts=[];for(var it=0;it<8;it++){prog(0.3+0.6*(pass*8+it)/24,'Matching '+tgt+' LUFS');gr=limit(L,R,Math.pow(10,pdb/20),ceil,sr,oL,oR);var lu=integ(segE(oL,oR,sr));pts.push([pdb,lu]);if(Math.abs(lu-tgt)<0.08)break;
        if(pts.length>1){var a=pts[pts.length-2],b=pts[pts.length-1],sl=(b[1]-a[1])/((b[0]-a[0])||1e-6);sl=Math.max(0.15,Math.min(1.2,sl));pdb=b[0]+(tgt-b[1])/sl;}else pdb+=tgt-lu;pdb=Math.max(-30,Math.min(30,pdb));}
      tp=tpeak([oL,oR]);best={lu:pts[pts.length-1][1],pdb:pdb};if(tp<=-1.1)break;ceil*=Math.pow(10,-(tp+1.15)/20);}
    var st=stCurve(segE(oL,oR,sr));prog(1,'Done');return {L:oL,R:oR,lu:best.lu,tp:tp,lra:lra(st),gr:gr,glue:glue,pre:best.pdb,luA:luA,luB:abR?integ(segE(oL.subarray(abR[0],abR[1]),oR.subarray(abR[0],abR[1]),sr)):null};}
  /* ---- stem master: 4 stems (other = mix minus the rest, so they add back exactly), level + one character move each, then the master chain or a bypass ---- */
  var ST=null,SMK=['vocals','drums','bass','other'];
  function charStem(k,L,R,c,sr){var i,n=L.length,f;
    if(k==='vocals'){[rbj('pk',3500,0.9,c*4,sr),rbj('hs',10000,0.707,c*3,sr)].forEach(function(f){bq(L,f,L);bq(R,f,R);});}
    else if(k==='bass'){f=rbj('ls',80,0.707,c*4,sr);bq(L,f,L);bq(R,f,R);if(c<0){f=rbj('pk',800,1,-c*2,sr);bq(L,f,L);bq(R,f,R);}}
    else if(k==='drums'){/* punch: transient shaper (fast minus slow envelope), at most ±6 dB on the attacks */
      var af=1-Math.exp(-1/(0.001*sr)),rf=1-Math.exp(-1/(0.02*sr)),as=1-Math.exp(-1/(0.03*sr)),rs=1-Math.exp(-1/(0.15*sr)),ef=0,es=0;
      for(i=0;i<n;i++){var x=Math.max(Math.abs(L[i]),Math.abs(R[i]));ef+=(x-ef)*(x>ef?af:rf);es+=(x-es)*(x>es?as:rs);var t=ef>es&&es>1e-6?Math.min(1,(ef-es)/es):0;if(t>0){var g=Math.pow(10,c*6*t/20);L[i]*=g;R[i]*=g;}}}
    else{var w=1+c*0.4;for(i=0;i<n;i++){var m=(L[i]+R[i])*0.5,sd=(L[i]-R[i])*0.5*w;L[i]=m+sd;R[i]=m-sd;}f=rbj('pk',300,0.8,c*2,sr);bq(L,f,L);bq(R,f,R);}}
  function kband(k,sr){var n=k[0].length,m=new Float32Array(n),i;for(i=0;i<n;i++)m[i]=(k[0][i]+k[1][i])*0.5;bq(m,rbj('hp',40,0.7,0,sr),m);bq(m,rbj('lp',120,0.7,0,sr),m);return m;}
  /* kick hits: 5 ms frames of the 40-120 Hz band; onset strength = level now minus the level of the previous 300 ms (dB);
     hit = local maximum above the local median (+-1 s) + 3 dB, kick-band level within 12 dB of the loud kicks, 100 ms apart */
  /* per 5 ms frame: level (dB) and onset strength = level minus the mean level of the previous 300 ms */
  function kOn(x,H,nf){var e=new Float64Array(nf),d=new Float64Array(nf),i,j,S=60,acc=0,lin=new Float64Array(nf);
    for(j=0;j<nf;j++){var s=0,o=j*H;for(i=o;i<o+H;i++)s+=x[i]*x[i];e[j]=10*Math.log10(s/H+1e-12);lin[j]=Math.pow(10,e[j]/10);}
    for(j=0;j<nf;j++){var prev=j>0?acc/Math.min(j,S):lin[0];d[j]=e[j]-10*Math.log10(prev+1e-12);acc+=lin[j];if(j>=S)acc-=lin[j-S];}return [e,d];}
  function kMed(d,nf,B){var med=[];for(var b=0;b*B<nf;b++){var w=Array.prototype.slice.call(d,Math.max(0,b*B-150),Math.min(nf,b*B+250)).sort(function(a,c){return a-c;});med.push(w[w.length>>1]||0);}return med;}
  function kHits(k,sr,bs,mx){var kb=bs?[new Float32Array(k[0]),new Float32Array(k[1])]:k;if(bs)for(var q=0;q<kb[0].length;q++){kb[0][q]+=bs[0][q];kb[1][q]+=bs[1][q];}var x=kband(kb,sr),xd=bs?kband(k,sr):null,H=Math.max(1,Math.round(0.005*sr)),nf=Math.floor(x.length/H),i,j,ed=kOn(x,H,nf),e=ed[0],d=ed[1];
    /* the separation can leave part of a kick in the bass stem, so the kick band is read from drums + bass; each hit must also have
       a broadband attack (above 1 kHz) in the drums stem, which a bass note does not have */
    var A=k,n=A[0].length,hx=new Float32Array(n);for(i=0;i<n;i++)hx[i]=(A[0][i]+A[1][i])*0.5;bq(hx,rbj('hp',1000,0.7,0,sr),hx);var d2=kOn(hx,H,nf)[1],med2=kMed(d2,nf,100),ed0=xd?kOn(xd,H,nf):null,dd=ed0?ed0[1]:null,medd=dd?kMed(dd,nf,100):null;
    var eg=e,srt=Array.prototype.slice.call(eg).sort(function(a,b){return a-b;}),gate=srt[Math.floor(srt.length*0.98)]-12,B=100,med=kMed(d,nf,B);
    var hits=[],last=-1e9;for(j=1;j<nf-1;j++){if(d[j]<med[Math.floor(j/B)]+3||j-last<20)continue;var eh=-999;for(i=Math.max(0,j-3);i<=Math.min(nf-1,j+4);i++)if(eg[i]>eh)eh=eg[i];if(eh<gate)continue;var at=-99;for(i=Math.max(0,j-3);i<=Math.min(nf-1,j+2);i++)if(d2[i]>at)at=d2[i];if(at<med2[Math.floor(j/B)]+3)continue;if(dd){/* the drums stem's own kick band must rise too (a bass note alone does not) */var ad=-99;for(i=Math.max(0,j-3);i<=Math.min(nf-1,j+2);i++)if(dd[i]>ad)ad=dd[i];if(ad<medd[Math.floor(j/B)]+1.5)continue;}var mx=true;for(i=Math.max(0,j-4);i<=Math.min(nf-1,j+4);i++)if(d[i]>d[j]||(i<j&&d[i]===d[j]))mx=false;if(mx){hits.push(j*H);last=j;}}
    return hits;}
  /* gain-reduction pulses only at the hits: 2 ms attack, 50 ms hold, 80 ms release, depth amt dB */
  function kGain(hits,n,sr,amt){var g=new Float32Array(n),i;for(i=0;i<n;i++)g[i]=1;var a=Math.round(0.002*sr),h=Math.round(0.05*sr),rl=0.08*sr,L=Math.round(0.6*sr);
    hits.forEach(function(t){var s=Math.max(0,t-a),e2=Math.min(n,t+h+L);for(i=s;i<e2;i++){var db=i<t?-amt*(i-s+1)/(t-s+1):i<t+h?-amt:-amt*Math.exp(-(i-t-h)/rl);var v=Math.pow(10,db/20);if(v<g[i])g[i]=v;}});return g;}
  /* the Studio sidechain in onset mode: kick band -> |x| -> fast (30 Hz) minus slow (3 Hz) -> sens; key gain so loud kicks reach full depth */
  function kKin(k,sr){var m=kband(k,sr),n=m.length,i;for(i=0;i<n;i++)m[i]=Math.abs(m[i]);var a=bq(m,rbj('lp',30,0.5,0,sr)),b=bq(m,rbj('lp',3,0.5,0,sr));for(i=0;i<n;i++)m[i]=Math.max(0,a[i]-1.6*b[i]);return scKin(m);}
  function scSum(k,sr,krel){var n=k[0].length,m=new Float32Array(n),i;for(i=0;i<n;i++)m[i]=(k[0][i]+k[1][i])*0.5;bq(m,rbj('lp',140,0.7,0,sr),m);for(i=0;i<n;i++)m[i]=Math.abs(m[i]);
    var a=bq(m,rbj('lp',30,0.5,0,sr)),b=bq(m,rbj('lp',Math.min(sr/4,0.35/(krel||0.15)),0.5,0,sr));for(i=0;i<n;i++)m[i]=0.8*a[i]+0.45*b[i];return m;}
  /* key gain so the loud drum hits (90th percentile of the envelope) drive the follower to full depth; the Studio insert gets the same value */
  function scKin(e){var n=e.length,st=Math.max(1,Math.floor(n/20000)),v=[];for(var i=0;i<n;i+=st)v.push(e[i]);v.sort(function(x,y){return x-y;});var p=v[Math.floor(v.length*0.9)]||0;return p>1e-6?clamp1(1/(3*p),0.25,40):1;}
  function clamp1(x,a,b){return x<a?a:x>b?b:x;}
  function scGain(e,kin,amt){var d=1-Math.pow(10,-amt/20),s3=3*kin,t3=Math.tanh(3),n=e.length,g=new Float32Array(n);for(var i=0;i<n;i++){var x=Math.min(1,e[i]*s3);g[i]=1-d*(x>0?Math.tanh(3*x)/t3:0);}return g;}
  function smix(o){var n=SRC.L.length,L=new Float64Array(n),R=new Float64Array(n),i,j,dk=null;
    if(o.duck){prog(0.02,'Finding the kick drum hits');var hs=kHits(ST.drums,SRC.sr,ST.bass,[SRC.L,SRC.R]);dk=kGain(hs,n,SRC.sr,o.amt||5);self.__hits=hs.length;self.__hitT=hs.slice(0,400);}
    for(j=0;j<4;j++){var s=ST[SMK[j]],g=Math.pow(10,(o.sg[j]||0)/20),a=s[0],b=s[1],c=o.sc[j]||0;prog(0.02+j*0.01,'Mixing the stems');
      if(Math.abs(c)>=0.01){a=new Float32Array(a);b=new Float32Array(b);charStem(SMK[j],a,b,c,SRC.sr);}
      if(dk&&SMK[j]==='bass')for(i=0;i<n;i++){var gg=g*dk[i];L[i]+=a[i]*gg;R[i]+=b[i]*gg;}
      else if(g===1)for(i=0;i<n;i++){L[i]+=a[i];R[i]+=b[i];}else for(i=0;i<n;i++){L[i]+=a[i]*g;R[i]+=b[i]*g;}}
    return [new Float32Array(L),new Float32Array(R)];}
  function abLu(L,R,sr,ab){if(!ab)return null;var a=Math.max(0,Math.round(ab[0]*sr)),b=Math.min(L.length,Math.round(ab[1]*sr));if(b-a<sr)return null;return integ(segE(L.subarray(a,b),R.subarray(a,b),sr));}
  function stload(st){var n=SRC.L.length,o0=new Float32Array(n),o1=new Float32Array(n),v=st.vocals,d=st.drums,b=st.bass,i,lu={};
    for(i=0;i<n;i++){o0[i]=SRC.L[i]-(v[0][i]+d[0][i]+b[0][i]);o1[i]=SRC.R[i]-(v[1][i]+d[1][i]+b[1][i]);}ST={vocals:v,drums:d,bass:b,other:[o0,o1]};
    SMK.forEach(function(k,j){prog(0.2+j*0.2,'Measuring '+k);lu[k]=integ(segE(ST[k][0],ST[k][1],SRC.sr));});
    return {lu:lu,mix:integ(segE(SRC.L,SRC.R,SRC.sr)),kin:kKin(ST.drums,SRC.sr),other:[o0.slice(),o1.slice()]};}
  function smaster(o){if(!ST)throw new Error('no stems');var mx=smix(o),sr=SRC.sr,r;self.__pre=o.secs?[new Float32Array(mx[0]),new Float32Array(mx[1])]:null;if(o.bypass)secGain(mx[0],mx[1],sr,o.sgain);
    if(o.bypass){prog(0.6,'Measuring');r={L:mx[0],R:mx[1],lu:integ(segE(mx[0],mx[1],sr)),tp:tpeak([mx[0],mx[1]]),lra:lra(stCurve(segE(mx[0],mx[1],sr))),gr:{avg:0,max:0},glue:0,pre:0,luB:abLu(mx[0],mx[1],sr,o.ab)};prog(1,'Done');}
    else r=master(mx[0],mx[1],sr,o);
    r.luA=abLu(SRC.L,SRC.R,sr,o.ab);r.hits=o.duck?self.__hits:0;r.hitT=o.duck?self.__hitT:null;return r;}
  var SRC=null;self.onmessage=function(e){var d=e.data;try{if(d.cmd==='ref'){REF0={L:d.L,R:d.R,off:d.off};self.postMessage({t:'done',r:1});}else if(d.cmd==='stset'){if(!ST)throw new Error('no stems');ST[d.k]=d.st;self.postMessage({t:'done',r:1});}else if(d.cmd==='stload'){if(!SRC)throw new Error('no source');var q=stload(d.st);self.postMessage({t:'done',r:q},[q.other[0].buffer,q.other[1].buffer]);}else if(d.cmd==='sbass'){/* Studio: the bass stem with the same onset-driven duck printed in */if(!ST)throw new Error('no stems');var hs2=kHits(ST.drums,SRC.sr,ST.bass,[SRC.L,SRC.R]),g2=kGain(hs2,SRC.L.length,SRC.sr,d.amt||6),bL=new Float32Array(ST.bass[0]),bR=new Float32Array(ST.bass[1]);for(var z=0;z<bL.length;z++){bL[z]*=g2[z];bR[z]*=g2[z];}self.postMessage({t:'done',r:{L:bL,R:bR,hits:hs2.length}},[bL.buffer,bR.buffer]);}else if(d.cmd==='smaster'){var r2=post(smaster(d.o),d.o,self.__pre);self.__pre=null;self.postMessage({t:'done',r:r2},[r2.L.buffer,r2.R.buffer]);}else if(d.cmd==='load'){SRC={L:d.L,R:d.R,sr:d.sr};ST=null;self.postMessage({t:'done',r:1});}else if(d.cmd==='analyse'){SRC={L:d.L,R:d.R,sr:d.sr};ST=null;self.postMessage({t:'done',r:analyse(d.L,d.R,d.sr)});}else if(d.cmd==='master'){if(!SRC)throw new Error('no source');var r=post(master(new Float32Array(SRC.L),new Float32Array(SRC.R),SRC.sr,d.o),d.o);self.postMessage({t:'done',r:r},[r.L.buffer,r.R.buffer]);}}
    catch(err){self.postMessage({t:'err',msg:String((err&&err.message)||err)});}};
}
var DOCTG=[[-16,'Gentle −16 LUFS'],[-14,'Streaming −14 LUFS'],[-11,'Loud −11 LUFS'],[-9,'Very loud −9 LUFS']];
function docTgtTxt(){return 'Master lands at '+tgtNote(DOC.tgt)+'. True-peak ceiling −1.0 dBTP.';}
function docTgtNote(id){return '<p class="note docTgtN" id="'+(id||'docTgtN')+'">'+docTgtTxt()+'</p>';}
/* one setter for every target button (Song Doctor card, stem card): pressed state AND the "lands at" note follow the choice */
function docTgtSet(v){DOC.tgt=v;$$('#smTgt button,#docTgt button').forEach(function(x){x.setAttribute('aria-pressed',String(+x.getAttribute('data-tg')===DOC.tgt));});$$('.docTgtN').forEach(function(e){e.textContent=docTgtTxt();});}
var DOC={view:false,w:null,res:null,L:null,R:null,sr:0,name:'',mast:null,ab:null,tgt:-14,width:false,match:true,side:'B',busy:false,rej:null};
function docCall(msg,tr,onP){return new Promise(function(res,rej){if(!DOC.w){var u=URL.createObjectURL(new Blob(['('+docWorker.toString()+')();'],{type:'application/javascript'}));DOC.w=new Worker(u);}
  var w=DOC.w;DOC.rej=rej;w.onmessage=function(e){var d=e.data;if(d.t==='prog'){if(onP)onP(d.f,d.msg);}else{DOC.rej=null;if(d.t==='err')rej(new Error(d.msg));else res(d.r);}};
  w.onerror=function(e){DOC.rej=null;rej(new Error(e.message||'worker error'));};w.postMessage(msg,tr||[]);});}
function docCancel(){DOC.tok=(DOC.tok||0)+1;if(DOC.w){DOC.w.terminate();DOC.w=null;}if(DOC.rej){var r=DOC.rej;DOC.rej=null;r(new Error('cancel'));}}
function docBusy(on,msg){DOC.busy=on;$('#docProg').hidden=!on;$('#docSrc').classList.toggle('dis',on);if(msg!=null)$('#docProgT').textContent=msg;if(!on)$('#docProgB').style.width='0%';}
function docP(f,m){$('#docProgB').style.width=Math.round(f*100)+'%';if(m)$('#docProgT').textContent=m+'… '+Math.round(f*100)+'%';}
function docT(t){t=Math.max(0,Math.round(t));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');}
function docCopy(L,R){return new Promise(function(ok){var n=L.length,a=new Float32Array(n),b=new Float32Array(n),i=0;(function step(){var e=Math.min(n,i+524288);a.set(L.subarray(i,e),i);b.set(R.subarray(i,e),i);i=e;if(i<n)setTimeout(step,0);else ok([a,b]);})();});}
function docStart(L,R,sr,name){docStop();if(DOC.w){DOC.w.terminate();DOC.w=null;}DOC.L=L;DOC.R=R;DOC.sr=sr;DOC.name=name;DOC.mast=null;DOC.ref=null;DOC.keep={};DOC.fix=null;DOC.res=null;DOC.bA=DOC.bB=null;var t0=performance.now();docBusy(true,'Preparing…');
  var tok=DOC.tok;/* a Cancel during the copy must stop here too */
  return docCopy(L,R).then(function(c){if(tok!==DOC.tok)throw new Error('cancel');return docCall({cmd:'analyse',L:c[0],R:c[1],sr:sr},[c[0].buffer,c[1].buffer],docP);}).then(function(r){r.ms=Math.round(performance.now()-t0);r.name=name;DOC.res=r;docBusy(false);docRender();})
    .catch(function(e){docBusy(false);if(e.message!=='cancel'){console.error(e);toast('Song Doctor could not analyse this audio.');}else toast('Analysis cancelled.');});}
/* the file's own sample rate (WAV/FLAC/Ogg/MP3/M4A headers), so decoding, analysis and the mastered WAV stay at 44.1/48 kHz instead of the device rate; 0 = unknown */
function docSrcRate(ab){try{var b=new Uint8Array(ab),n=b.length,i,s=function(o,t){for(var k=0;k<t.length;k++)if(b[o+k]!==t.charCodeAt(k))return false;return true;},ok=function(r){return r>=8000&&r<=192000?r:0;},u32=function(o){return (b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;};
  if(s(0,'RIFF')&&s(8,'WAVE')){for(i=12;i+8<n&&i<4e6;){var sz=u32(i+4);if(s(i,'fmt '))return ok(u32(i+12));i+=8+sz+(sz&1);}return 0;}
  if(s(0,'fLaC'))return ok(b[18]<<12|b[19]<<4|b[20]>>4);
  if(s(0,'OggS')){for(i=0;i<Math.min(n-16,8192);i++){if(s(i,'OpusHead'))return 48000;if(b[i]===1&&s(i+1,'vorbis'))return ok(u32(i+12));}return 0;}
  if(s(4,'ftyp')){for(i=0;i+40<n;i++)if(b[i]===109&&s(i,'mp4a'))return ok(b[i+28]<<8|b[i+29]);return 0;}
  var p=s(0,'ID3')?10+((b[6]&127)<<21|(b[7]&127)<<14|(b[8]&127)<<7|(b[9]&127))+(b[5]&16?10:0):0;
  for(i=p;i<Math.min(n-4,p+65536);i++){if(b[i]===255&&(b[i+1]&224)===224){var v=b[i+1]>>3&3,l=b[i+1]>>1&3,si=b[i+2]>>2&3,bi=b[i+2]>>4;if(v!==1&&l!==0&&si!==3&&bi!==0&&bi!==15){var base=[44100,48000,32000][si];return v===3?base:v===2?base/2:base/4;}}}}catch(e){}return 0;}
function docImport(file){if(!file||DOC.busy)return Promise.resolve();DOC.proj=false;docBusy(true,'Opening '+file.name+'…');DOC.t0=performance.now();var tok=DOC.tok=(DOC.tok||0)+1;
  var OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  return file.arrayBuffer().then(function(ab){var sr0=docSrcRate(ab),oc=new OAC(2,1,sr0||(ctx?ctx.sampleRate:48000));DOC.srcSr=sr0;return new Promise(function(ok,no){oc.decodeAudioData(ab,ok,no);});}).then(function(buf){if(tok!==DOC.tok)return;/* cancelled while decoding */
    if(buf.duration<4){docBusy(false);toast('That file is very short: Song Doctor needs at least a few seconds of music.');return;}
    if(buf.duration>900){docBusy(false);toast('Songs up to 15 minutes, please.');return;}
    var L=buf.getChannelData(0),R=buf.numberOfChannels>1?buf.getChannelData(1):L;DOC.decMs=Math.round(performance.now()-DOC.t0);docBusy(false);return docStart(L,R,buf.sampleRate,file.name.replace(/\.[a-z0-9]+$/i,''));})
  .catch(function(e){console.error(e);docBusy(false);toast('This file could not be decoded here (try WAV, MP3, M4A or OGG).');});}
/* the pre-effect reference for "Master the Studio mix": the imported song (= its 4 stems as split, summed) if the Studio still holds those stem clips; off = where they start in the render (s) */
function docRefFind(){var o=SM.orig;if(!o||!o.L)return null;var pre=(o.name||'Song').slice(0,28)+' · ',cs=daw.clips.filter(function(c){return c.type==='aud'&&c.name&&c.name.indexOf(pre)===0;});if(!cs.length)return null;
  var c=cs.reduce(function(a,b){return b.s<a.s?b:a;});return {L:o.L,R:o.R,sr:o.sr,name:o.name,off:c.s*stepDur()-(c.off||0)};}
/* the reference at the render's rate, sent once per worker */
function docRefSend(){var f=DOC.ref;if(!f||!DOC.w)return Promise.resolve(false);if(DOC.w._ref===f)return Promise.resolve(true);
  var p=f.sr===DOC.sr?docCopy(f.L,f.R):abufFrom([f.L,f.R],f.sr).then(function(b){var oc=new OfflineAudioContext(2,Math.max(1,Math.round(b.length*DOC.sr/f.sr)),DOC.sr),s=oc.createBufferSource();s.buffer=b;s.connect(oc.destination);s.start();return oc.startRendering();}).then(function(r){return [r.getChannelData(0),r.getChannelData(1)];});
  return p.then(function(c){return docCall({cmd:'ref',L:c[0],R:c[1],off:Math.round(f.off*DOC.sr)},[c[0].buffer,c[1].buffer]);}).then(function(){DOC.w._ref=f;return true;});}
/* parts of the Studio mix that carry an effect only there: wet lanes (insert Mix) that rise from 0 and fall back to 0; seconds in the render */
function docFxParts(){var out=[],sd=stepDur();if(!DOC.proj)return out;tracks.forEach(function(t,ti){var A=t.auto||{};Object.keys(A).forEach(function(k){var D=aDef(t,k),a=A[k];if(!D||!D.wet||!a||a.length<2)return;var st=null,mx=0;
    a.forEach(function(p,i){if(p.v>0.001){if(st==null)st=i>0?a[i-1].s:p.s;mx=Math.max(mx,p.v);}else if(st!=null){out.push({a:st*sd,b:p.s*sd,n:String(D.label||'Effect').split(' › ')[0]+' on '+t.name,lev:mx});st=null;mx=0;}});});});return out;}
function docProject(){if(DOC.busy||!ensureAudio())return;if(seq.bounce||stemsRunning){toast('An export is already running.');return;}
  transportStop();seq.bounce=true;docBusy(true,calPending()?'Measuring compressors…':'Rendering your project…');var src=daw.clips.length?'arrange':'song';
  waitCal().then(function(){return renderOffline({mode:'mix',spatial:false,src:src,onProgress:function(f){docP(f*0.98,'Rendering your project');}});}).then(function(r){
    seq.bounce=false;var len=tailLength(r.buf,r.end),chs=cutBuffer(r.buf,len,false,r.js?Math.round(TRACKLAT*r.buf.sampleRate):masterLatency(r.buf.sampleRate));docBusy(false);
    if(peakDb(chs)<-60){toast('Your project is silent: play, record or add notes first.');return;}if(chs[0].length<r.buf.sampleRate*4){toast('Your project is shorter than 4 s: add patterns to the song or clips to the timeline first.');return;}
    var rf=docRefFind();DOC.proj=true;return docStart(chs[0],chs[1],r.buf.sampleRate,project.name||'project').then(function(){DOC.ref=rf;if(rf)DOC.refName=rf.name;});})
  .catch(function(e){console.error(e);toast('Rendering failed in this browser.');}).then(function(){seq.bounce=false;if(DOC.busy&&!DOC.rej)docBusy(false);});}
var BANDNM={sub:['Deep sub','20–60 Hz'],bass:['Bass','60–250 Hz'],lowmid:['Low mids','250–500 Hz'],mid:['Mids','500 Hz–2 kHz'],presence:['Presence','2–6 kHz'],air:['Air / highs','6–20 kHz']};
var BANDTIP={sub:['Too much deep rumble: high-pass everything except kick and bass at 30–40 Hz.','Little deep sub: for modern pop/hip-hop, boost the bass or kick a little around 50 Hz (check on headphones).'],
  bass:['The low end is heavy: cut 2–3 dB around 100–200 Hz on the bass or kick, or high-pass guitars, keys and pads at 100–150 Hz.','The low end is thin: turn the bass/kick up a little or boost 80–120 Hz.'],
  lowmid:['Muddy low mids: cut 2–3 dB around 300 Hz on guitars, keys and pads.','Hollow low mids: add a little warmth at 250–400 Hz on guitars or keys.'],
  mid:['Boxy, honky mids: cut the busiest instrument around 800 Hz–1 kHz.','Scooped mids: the vocal and leads may sound far away; boost 1–2 kHz on the lead.'],
  presence:['Harsh presence: tame 3–4 kHz on vocals or guitars, or use a de-esser.','Dull presence: vocals and guitars lack bite. Boost 2–4 kHz on the lead vocal, or cut what competes with it.'],
  air:['A bright, sizzly top: soften cymbals and hi-hats or de-ess the vocal.','Not much air: a +2 dB high shelf at 10 kHz on the vocal or the master opens it up.']};
var NOTEN=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
function docChord(c){if(!c)return '·';var m=/m$/.test(c),r=parseInt(c,10);return NOTEN[r]+(m?'m':'');}
function docNames(r){var S=r.secs,labs={};S.forEach(function(s){var o=labs[s.L]||(labs[s.L]={n:0,e:0,first:s});o.n++;o.e+=Math.pow(10,s.lu/10);});
  Object.keys(labs).forEach(function(k){labs[k].lu=10*Math.log10(labs[k].e/labs[k].n);});
  var rep=Object.keys(labs).filter(function(k){return labs[k].n>=2;}),ch=null,vs=null;rep.sort(function(a,b){return labs[b].lu-labs[a].lu;});
  if(rep.length)ch=rep[0];if(rep.length>1){vs=rep.slice(1).sort(function(a,b){return labs[a].first.t0-labs[b].first.t0;})[0];}
  S.forEach(function(s,i){var o=labs[s.L];s.name=s.L===ch?'chorus?':s.L===vs?'verse?':(i===0&&o.n===1&&s.lu<r.lufs-2)?'intro?':(i===S.length-1&&o.n===1&&s.lu<r.lufs-1.5)?'outro?':o.n===1&&i>0&&i<S.length-1?'bridge?':'';});
  r.chorus=ch?labs[ch].lu:null;r.verse=vs?labs[vs].lu:null;r.labs=labs;}
function docAdvice(r){var A=[],B=r.bars;if(r.short)A.push(['Short clip','Under 30 seconds, so there is no section or arrangement advice and the loudness reading is approximate (it needs about half a minute to settle). Import the whole song for the full check.','length '+dec(r.dur,0)+' s']);
  if(r.chorus!=null&&r.verse!=null){var d=r.chorus-r.verse;r.cvd=d;if(d<2)A.push(['Arrangement','Your chorus is only '+(d>=0?'+':'')+dec(d,1)+' dB louder than the verse. Thin the verses (drop a layer, the pad or half the drums for the first bars) so the chorus can lift.','chorus '+dec(r.chorus,1)+' vs verse '+dec(r.verse,1)+' LUFS (K-weighted, per section)']);}
  else if(r.secs.length<=1&&!r.short)A.push(['Arrangement','The song sounds like one long section. Change something every 8–16 bars: a new layer, a drum fill, a breakdown.','no clear section boundaries found']);
  var run=0,best=[0,0],i,j;for(i=0;i<B.length;i++){var lo=B[i].lu,hi=B[i].lu;for(j=i;j<B.length;j++){lo=Math.min(lo,B[j].lu);hi=Math.max(hi,B[j].lu);if(hi-lo>2)break;}if(j-i>best[1]-best[0])best=[i,j];}
  var fl=(best[1]-best[0])*r.bar;r.flat={t0:r.t0+best[0]*r.bar,t1:r.t0+best[1]*r.bar,s:fl};
  if(fl>=45)A.push(['Arrangement','No real change in energy for '+Math.round(fl)+' s ('+docT(r.flat.t0)+'–'+docT(r.flat.t1)+'). Add a breakdown, a drop or a new layer to keep the ear interested.','per-bar loudness stays within 2 dB for '+(best[1]-best[0])+' bars']);
  var s0=r.secs[0];if(s0&&s0.name==='intro?'&&s0.t1>25)A.push(['Arrangement','The intro takes '+docT(s0.t1)+' before the song really starts. Many listeners skip in the first 30 s: try a shorter intro.','intro '+dec(s0.t1-s0.t0,1)+' s']);
  r.bands.slice().filter(function(b){return Math.abs(b.dev)>=2.5;}).sort(function(a,b){return Math.abs(b.dev)-Math.abs(a.dev);}).slice(0,2).forEach(function(b){A.push(['Mix',BANDTIP[b.id][b.dev>0?0:1],BANDNM[b.id][0]+' '+BANDNM[b.id][1]+' '+(b.dev>0?'+':'')+dec(b.dev,1)+' dB vs reference']);});
  if(r.lowSide>-12)A.push(['Mix','Bass is spread wide in stereo. Keep everything below ~120 Hz in the centre (mono): it sounds tighter and survives phone speakers and clubs.','side/mid below 120 Hz '+dec(r.lowSide,1)+' dB']);
  if(r.corr<0.2||r.monoLoss<-2.5||r.negFrac>0.1)A.push(['Mix','Parts of the mix may disappear in mono (phone speakers, Bluetooth boxes). Check wide effects and stereo wideners; reduce them.','L/R correlation '+dec(r.corr,2)+', mono loss '+dec(r.monoLoss,1)+' dB, '+Math.round(r.negFrac*100)+'% of seconds out of phase']);
  else if(r.widthDb<-18)A.push(['Mix','The mix is almost mono. Pan some parts (guitars, keys, backing vocals) left and right for a wider picture.','side/mid '+dec(r.widthDb,1)+' dB']);
  if(r.lufs<-16)A.push(['Master','Quieter than streaming level ('+dec(r.lufs,1)+' vs −14 LUFS). Auto-master below brings it up safely.','integrated '+dec(r.lufs,1)+' LUFS']);
  else if(r.lufs>-8)A.push(['Master','Very loud ('+dec(r.lufs,1)+' LUFS): streaming apps will turn it down and the punch is squashed. A −11 or −14 master keeps the drums alive.','integrated '+dec(r.lufs,1)+' LUFS, PLR '+dec(r.tp-r.lufs,1)+' dB']);
  if(r.tp>-1)A.push(['Master','The peaks are too hot ('+dec(r.tp,1)+' dBTP): it may crackle after MP3/AAC conversion. Keep true peak at −1 dBTP (Auto-master does).','true peak '+dec(r.tp,1)+' dBTP'+(r.clip?', '+r.clip+' clipped samples':'')]);
  return A.slice(0,6);}
function docCol(L){var v=['--f-keys','--f-gtr','--f-bass','--f-drums','--f-vox','--f-smp','--fn-t','--fn-s'],cs=getComputedStyle(document.body);return (cs.getPropertyValue(v[Math.max(0,'ABCDEFGHIJ'.indexOf(L))%v.length])||'#5CE1E6').trim();}
function docCanvas(cv,h){var dpr=window.devicePixelRatio||1,w=cv.clientWidth||340;cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);return {g:g,w:w,h:h};}
function docDrawArc(){var r=DOC.res,cv=$('#docArc');if(!cv||!r)return;var C=docCanvas(cv,170),g=C.g,w=C.w,h=C.h,cs=getComputedStyle(document.body),tx=cs.getPropertyValue('--tx2').trim(),ln=cs.getPropertyValue('--line').trim(),sg=cs.getPropertyValue('--signal').trim();
  var top=-70,bot=0;r.bars.forEach(function(b){top=Math.max(top,b.lu);bot=Math.min(bot,b.lu);});top=Math.ceil(Math.max(top,r.stMax)+1.5);bot=Math.max(bot,r.lufs-24);bot=Math.floor(Math.min(bot-3,top-12));var y=function(v){return 14+(h-34)*(top-Math.max(bot,Math.min(top,v)))/(top-bot);},x=function(t){return w*t/r.dur;};
  r.bars.forEach(function(b){g.fillStyle=docCol(b.L);g.globalAlpha=0.75;var x0=x(b.t),x1=x(b.t+r.bar);g.fillRect(x0+0.5,y(b.lu),Math.max(1,x1-x0-1),h-20-y(b.lu));});g.globalAlpha=1;
  g.font='11px system-ui';g.fillStyle=tx;g.strokeStyle=ln;g.lineWidth=1;[r.lufs].concat([-6,-12,-18,-24,-30,-36].filter(function(v){return v>bot&&v<top;})).forEach(function(v,k){g.globalAlpha=k?0.5:0.9;g.setLineDash(k?[]:[4,3]);g.beginPath();g.moveTo(0,y(v));g.lineTo(w,y(v));g.stroke();g.fillText(k?v+'':'avg '+dec(v,1),w-(k?22:54),y(v)-3);});g.setLineDash([]);g.globalAlpha=1;
  g.strokeStyle=sg;g.lineWidth=1.6;g.beginPath();r.st.forEach(function(v,k){var t=r.stOff+k*r.stHop-1.5,X=x(t),Y=y(v);if(k)g.lineTo(X,Y);else g.moveTo(X,Y);});g.stroke();
  g.fillStyle=tx;var lx=-99;r.secs.forEach(function(s){var X=x(s.t0);g.fillRect(X,h-18,1,6);if(X-lx>=13){g.fillText(s.L,X+3,h-6);lx=X;}});}
function docDrawBal(){var r=DOC.res,cv=$('#docBal');if(!cv||!r)return;var C=docCanvas(cv,150),g=C.g,w=C.w,h=C.h,cs=getComputedStyle(document.body),tx=cs.getPropertyValue('--tx2').trim(),ln=cs.getPropertyValue('--line').trim(),ok=cs.getPropertyValue('--ok').trim(),wn=cs.getPropertyValue('--warn').trim(),rc=cs.getPropertyValue('--rec').trim();
  var bw=w/6,mid=(h-22)/2+4,sc=(h-30)/2/8;g.strokeStyle=ln;g.beginPath();g.moveTo(0,mid);g.lineTo(w,mid);g.stroke();g.font='11px system-ui';g.textAlign='center';
  r.bands.forEach(function(b,i){var d=Math.max(-8,Math.min(8,b.dev)),a=Math.abs(b.dev);g.fillStyle=a<1.5?ok:a<3?wn:rc;var X=i*bw+bw*0.2,H=d*sc;g.fillRect(X,H>0?mid-H:mid,bw*0.6,Math.max(2,Math.abs(H)));
    g.fillStyle=tx;g.fillText((b.dev>0?'+':'')+dec(b.dev,1),i*bw+bw/2,H>0?mid-H-4:mid-H+12);g.fillText(BANDNM[b.id][0].split(' ')[0],i*bw+bw/2,h-4);});g.textAlign='left';}
function docWord(r){var l=r.lufs;return l<-18?'quiet':l<-15?'a bit quiet for streaming':l<-12.5?'streaming-ready':l<-9?'loud':'very loud';}
function docRender(){var r=DOC.res,o=$('#docOut');if(!r){o.innerHTML='';return;}docNames(r);var adv=docAdvice(r);r.advice=adv;
  var kn=NOTEN[r.key[0]]+(r.key[1]==='min'?' minor':' major'),kconf=r.key[2]-r.key2[2]<0.03?' (or '+NOTEN[r.key2[0]]+(r.key2[1]==='min'?' minor':' major')+')':'';
  var chords=[],cnt={};r.bars.forEach(function(b){if(b.ch){cnt[b.ch]=(cnt[b.ch]||0)+1;}});var top=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a];}).slice(0,4);
  var prog8=[];r.bars.slice(0,24).forEach(function(b){if(!b.ch)return;var c=docChord(b.ch);if(prog8[prog8.length-1]!==c)prog8.push(c);});
  var wd=r.widthDb<-18?'narrow':r.widthDb<-9?'natural':r.widthDb<-4?'wide':'very wide',tile=function(k,v,s){return '<div class="dtile"><span class="mu">'+k+'</span><b>'+v+'</b><small>'+s+'</small></div>';};
  var tempo=r.bpm?'about '+r.bpm+' bpm'+(r.bpmAlt?' (could also be counted at '+r.bpmAlt+')':''):'tempo unclear';
  var h=(r.short?'<div class="card"><p class="note">Short clip ('+dec(r.dur,0)+' s): no section analysis, and loudness is approximate.</p></div>':'')+'<div class="card"><div class="row"><span class="kicker">Report · '+docEsc(r.name)+'</span><span class="mu">'+docT(r.dur)+'</span></div>'+
    '<div class="dtiles">'+tile('Loudness',dec(r.lufs,1)+' LUFS',docWord(r))+tile('Peaks',dec(r.tp,1)+' dBTP',r.tp>-1?'too hot':'safe')+tile('Stereo',wd,'correlation '+dec(r.corr,2))+tile('Key · tempo',kn,tempo)+'</div>'+
    '<p class="mu" style="margin:0">Analysed on this device in '+dec((r.ms+(DOC.decMs||0))/1000,1)+' s.</p></div>';
  h+='<div class="card"><span class="kicker">What to fix first</span>'+(adv.length?'<ol class="dadv">'+adv.map(function(a){return '<li><span class="dtag dt-'+a[0].toLowerCase()+'">'+a[0]+'</span> '+docEsc(a[1])+'<details class="dpro"><summary>Pro numbers</summary>'+docEsc(a[2])+'</details></li>';}).join('')+'</ol>':'<p class="note">Nothing major: this already sounds balanced and well levelled. Trust your ears for the rest.</p>')+'</div>';
  h+='<div class="card"><span class="kicker">Song shape · energy per bar</span><canvas id="docArc" class="dcv" aria-label="Energy per bar, coloured by section, with the short-term loudness line"></canvas>'+
    '<div class="dsecs">'+r.secs.map(function(s){return '<span class="dsec" style="border-color:'+docCol(s.L)+'"><b>'+s.L+'</b> '+docT(s.t0)+(s.name?' · '+s.name:'')+'</span>';}).join('')+'</div>'+
    '<p class="note">Same letter = similar music. Names with “?” are only guesses.'+(r.cvd!=null?' Chorus vs verse: '+(r.cvd>=0?'+':'')+dec(r.cvd,1)+' dB.':'')+(r.flat&&r.flat.s>=30?' Longest stretch without a change in energy: '+Math.round(r.flat.s)+' s.':'')+'</p>'+
    '<details class="dpro"><summary>Pro numbers</summary>'+r.secs.map(function(s){return s.L+' '+docT(s.t0)+'–'+docT(s.t1)+' '+dec(s.lu,1)+' LUFS ('+(s.b1-s.b0)+' bars)';}).join('<br>')+'<br>Bar grid '+dec(r.bar,2)+' s from '+dec(r.t0,1)+' s.</details></div>';
  h+='<div class="card"><span class="kicker">Tone balance vs a modern pop/rock reference</span><canvas id="docBal" class="dcv" aria-label="Deviation per frequency band from the reference curve"></canvas>'+
    '<p class="note">Bars above the line: more than the reference. Green is close, amber noticeable, red strong.</p><details class="dpro"><summary>Pro numbers</summary>'+r.bands.map(function(b){return BANDNM[b.id][0]+' '+BANDNM[b.id][1]+': '+(b.dev>0?'+':'')+dec(b.dev,1)+' dB';}).join('<br>')+'<br>Reference: pink-ish long-term spectrum, deviations relative to the median band.</details></div>';
  var wpct=Math.round(Math.min(100,r.width*100));
  h+='<div class="card"><span class="kicker">Stereo</span><div class="dmeter"><span>Width</span><i><em style="width:'+wpct+'%"></em></i><b>'+wd+'</b></div><div class="dmeter"><span>Mono-safe</span><i><em style="width:'+Math.round(Math.max(0,r.corr)*100)+'%"></em></i><b>'+(r.corr<0.2?'risky':r.corr<0.5?'ok':'good')+'</b></div>'+
    (r.lowSide>-12?'<p class="note dwarn">Bass is wide in the sides: keep below 120 Hz in mono.</p>':'')+(r.corr<0.2||r.negFrac>0.1?'<p class="note dwarn">Mono warning: parts may cancel on a phone speaker.</p>':'')+
    '<details class="dpro"><summary>Pro numbers</summary>L/R correlation '+dec(r.corr,2)+' · side/mid '+dec(r.widthDb,1)+' dB · side/mid &lt;120 Hz '+dec(r.lowSide,1)+' dB · mono fold-down '+dec(r.monoLoss,1)+' dB · out-of-phase seconds '+Math.round(r.negFrac*100)+'%</details></div>';
  h+='<div class="card"><span class="kicker">Loudness</span><p class="note">Streaming apps play songs at about −14 LUFS. Yours is '+dec(r.lufs,1)+' LUFS: '+docWord(r)+'. Dynamic range (LRA) '+dec(r.lra,1)+' LU: '+(r.lra<4?'the whole song sits at one level.':r.lra<9?'normal for pop/rock.':'big changes between loud and quiet parts.')+'</p>'+
    '<details class="dpro"><summary>Pro numbers</summary>Integrated '+dec(r.lufs,1)+' LUFS (BS.1770-4, gated) · true peak '+dec(r.tp,1)+' dBTP (4x) · sample peak '+dec(r.peak,1)+' dBFS · LRA '+dec(r.lra,1)+' LU · max short-term '+dec(r.stMax,1)+' · max momentary '+dec(r.momMax,1)+' · PLR '+dec(r.tp-r.lufs,1)+' dB'+(r.clip?' · '+r.clip+' clipped samples':'')+'</details></div>';
  h+='<div class="card"><span class="kicker">Key, tempo, chords (approximate)</span><p class="note">Key: <b>'+kn+'</b>'+kconf+' · Tempo: <b>'+tempo+'</b></p><p class="note">Opening chords: '+prog8.slice(0,8).join(' → ')+'<br>Most used: '+(top.map(docChord).join(', ')||'unclear')+'</p></div>';
  h+='<div class="card" id="docMaster"><span class="kicker">Auto-master</span><p class="note">Gentle tone shaping toward the reference (max ±3 dB), glue compression and a true-peak limiter at −1 dBTP. The A/B is loudness-matched, so you judge the tone, not the volume.</p>'+
    '<div class="seg" id="docTgt" role="group" aria-label="Loudness target">'+DOCTG.map(function(t){return '<button data-tg="'+t[0]+'" aria-pressed="'+(DOC.tgt===t[0])+'">'+t[1]+'</button>';}).join('')+'</div>'+docTgtNote()+
    '<label class="chk"><span>Wider stereo (+20% sides above 300 Hz)</span><input type="checkbox" id="docWide"'+(DOC.width?' checked':'')+'></label>'+
    '<button class="btn primary" id="docMas">Master it</button><div id="docAB"></div></div>';
  o.innerHTML=h;docDrawArc();docDrawBal();
  $$('#docTgt button').forEach(function(b){b.addEventListener('click',function(){docTgtSet(+b.getAttribute('data-tg'));});});
  $('#docWide').addEventListener('change',function(e){DOC.width=e.target.checked;});$('#docMas').addEventListener('click',docMaster);if(DOC.mast)docABui();smRender();}
/* ---------- Spec 3: section balance after mastering ---------- */
/* sections to check: Song Doctor's sections, split at the parts that carry a stem effect (Edit vocal…), plus Studio markers and Song sections when the
   audio is the Studio project. Edges closer than 3 s merge (user edges win). Each piece: [t0, t1, name]. */
function docSecList(){var r=DOC.res;if(!r||r.short||!DOC.L)return null;var S=[];try{S=cfxStemSecs();}catch(e){}var dur=DOC.L.length/DOC.sr,E=[],i;
  if(!S.length)S=[{a:0,b:dur,n:'Song'}];var t0=S[0].a,t1=S[S.length-1].b;S.forEach(function(s){E.push({t:s.a,k:0});});
  var rg=(SM.set&&SM.set.rg&&SM.sig&&SM.sig===smSig())?SM.set.rg:{};Object.keys(rg).forEach(function(k){(rg[k]||[]).forEach(function(x){E.push({t:x.a,k:2});E.push({t:x.b,k:2});});});
  if(DOC.proj){try{var sd=stepDur();(daw.markers||[]).forEach(function(m){E.push({t:m.s*sd,k:1});});(SEC.reg||[]).forEach(function(g){E.push({t:g.s*sd,k:1});});docFxParts().forEach(function(x){E.push({t:x.a,k:2});E.push({t:x.b,k:2});});}catch(e){}}
  E=E.filter(function(e){return e.t>t0+0.01&&e.t<t1-0.01;}).sort(function(a,b){return a.t-b.t;});var ed=[{t:t0,k:9}];
  E.forEach(function(e){var p=ed[ed.length-1];if(e.t-p.t<3){if(e.k>p.k&&p.k!==9)ed[ed.length-1]=e;}else ed.push(e);});
  if(t1-ed[ed.length-1].t<3&&ed.length>1){if(ed[ed.length-1].k>0&&ed.length>2)ed.splice(ed.length-2,1);else ed.pop();}ed.push({t:t1,k:9});
  var out=[];for(i=0;i+1<ed.length;i++){var a=ed[i].t,b=ed[i+1].t,mid=(a+b)/2,own=S.filter(function(s){return mid>=s.a&&mid<s.b;})[0];out.push([Math.round(a*100)/100,Math.round(b*100)/100,own?own.n:'Part']);}
  return out.length>=2?out:null;}
function docSecWhy(s){var fx=s.d-s.dp;if(Math.abs(s.dp)<0.7&&Math.abs(fx)>=1)return 'The effect on this part changed its level, not just its tone: it filters away much of the sound, so the part came out '+dec(Math.abs(fx),1)+' dB '+(fx>0?'louder':'quieter')+' than you set it. Gain on this part before the limiter puts it back.';
  if(s.d>0)return s.low<-2?'This part has much less bass than the rest of the song ('+dec(-s.low,1)+' dB less below 150 Hz), often because of an effect such as Telephone or a filter that removes low frequencies. The bass is what made the limiter work, so on this part the limiter works less and the part floats up.':'The limiter works less on this part than on the rest of the song, so it comes out louder than you set it.';
  return s.low>2?'This part has more bass than the rest of the song. Bass drives the limiter harder, so this part gets pushed down.':'The limiter works harder on this part (louder peaks), so it comes out quieter than you set it.';}
/* ---------- Spec 5: tonal balance per octave against the reference (Match EQ’s loaded reference track if there is one) ---------- */
var OCTN=['around 40 Hz','around 90 Hz','around 200 Hz','around 350 Hz','around 700 Hz','around 1.5 kHz','around 3 kHz','around 6 kHz','around 12 kHz'],OCTLO=['30 Hz','60 Hz','125 Hz','250 Hz','500 Hz','1 kHz','2 kHz','4 kHz','8 kHz'],OCTHI=['60 Hz','125 Hz','250 Hz','500 Hz','1 kHz','2 kHz','4 kHz','8 kHz','16 kHz'];
/* about 6 dB per octave; the two bottom octaves and the top one vary most between genres (sub/kick weight, air), so they get 8 dB */
var OCTB=[[31.25,62.5],[62.5,125],[125,250],[250,500],[500,1000],[1000,2000],[2000,4000],[4000,8000],[8000,16000]],TON_LIM=6,TONL=[8,8,6,6,6,6,6,6,8],TON_LO16=0.99;
function docTonFlags(t){var d=t.dev,F=[],i=0;while(i<d.length){var sg=d[i]>TONL[i]?1:d[i]<-TONL[i]?-1:0;if(!sg){i++;continue;}var j=i;while(j+1<d.length&&(sg>0?d[j+1]>TONL[j+1]:d[j+1]<-TONL[j+1]))j++;
    var pk=i;for(var k=i;k<=j;k++)if(Math.abs(d[k])>Math.abs(d[pk]))pk=k;var txt;
    if(sg<0&&j===d.length-1&&j>i)txt='Very little energy above '+OCTLO[i];else if(sg>0&&j===d.length-1&&j>i)txt='Too much energy above '+OCTLO[i]+': harsh, sizzly top';
    else if(sg<0&&i===0&&j>i)txt='Very little energy below '+OCTHI[j];else if(sg>0)txt='Heavy build-up '+OCTN[pk];else txt='Very little energy '+OCTN[pk];
    F.push({t:txt,a:i,b:j,dev:d[pk],sg:sg});i=j+1;}
  if(t.lo16>TON_LO16)F.push({t:'Almost all the energy ('+Math.round(t.lo16*100)+'%) is below 1.6 kHz: the master sounds boxy and the vocal sits behind everything',a:-1,b:-1,dev:0,sg:0,lo:1});return F;}
/* Match EQ's move (reference minus mix, ±6 dB per band at Match EQ's own six frequencies) added to the tone shaping already in the master */
var TONMAP=[[0,1],[2],[3],[4,5],[6],[7,8]];
function docTonEq(t,g0){var cl=false,f=MQB.map(function(b){return b.f;}),g=TONMAP.map(function(ix,b){var v=0;ix.forEach(function(i){v+=t.dev[i];});v=-v/ix.length;if(Math.abs(v)>6)cl=true;return Math.round((((g0&&g0[b])||0)+clamp(v,-6,6))*2)/2;});return {g:g,f:f,clamp:cl};}
function docBalHtml(m){var h='',b=m.secb,t=m.ton;
  var rw=m.refUsed?'compared with the original song before effects (the stems as split)':'compared with your mix before mastering';
  if(isFinite(m.lra)&&m.lra<3)h+='<p class="note dwarn" id="docSecMask">Section check masked in absolute levels (advice only): the limiter flattened the whole song (loudness range '+dec(m.lra,1)+' LU), so every section of the master measures nearly the same. The check below still works: it compares how much the processing moved each section against the others, '+rw+'.</p>';
  if(b){var fl=[],fx=[],fxp=docFxParts(),kp=DOC.keep||(DOC.keep={});b.forEach(function(s,i){s.fx=null;fxp.forEach(function(x){var ov=Math.min(s.t1,x.b)-Math.max(s.t0,x.a);if(ov>=0.5*(s.t1-s.t0))s.fx=x;});if(s.fx)fx.push(i);else if(Math.abs(s.d)>1)fl.push(i);});
    /* a part that carries an effect only there: always report how far it moved, it may be intended */
    var fxh=fx.map(function(i){var s=b[i],k=dec(s.t0,2)+'|'+dec(s.t1,2),mv=Math.abs(s.d)<0.05?'did not move':'moved '+dec(Math.abs(s.d),1)+' dB '+(s.d>0?'louder':'quieter');
      return '<p class="note '+(Math.abs(s.d)>1&&!kp[k]?'dwarn':'dok')+'" data-secfx="'+i+'"><b>'+docEsc(s.n)+' ('+docT(s.t0)+'–'+docT(s.t1)+') with '+docEsc(s.fx.n)+' at '+Math.round(s.fx.lev*100)+' %</b> '+mv+' against the rest of the song, '+rw+' (the master chain alone: '+(s.dp>=0?'+':'')+dec(s.dp,1)+' dB). That may be what you want.'+(kp[k]?' Kept as you set it.':'')+'</p>'+
        (kp[k]?'':'<div class="btns"><button class="btn" data-seckeep="'+i+'">Keep</button>'+(Math.abs(s.d)>=0.3?'<button class="btn" data-secfix="'+i+'">Even out: '+(s.d>0?'−':'+')+dec(Math.abs(s.d),1)+' dB on this part before the limiter</button>':'')+'</div>');}).join('');
    h+='<div id="docSecB" style="margin-top:8px"><span class="kicker">Section balance</span>'+fxh+(fl.length?fl.map(function(i){var s=b[i],up=s.d>0;return '<p class="note dwarn" data-secflag="'+i+'"><b>'+docEsc(s.n)+' ('+docT(s.t0)+'–'+docT(s.t1)+')</b> is '+dec(Math.abs(s.d),1)+' dB '+(up?'louder':'quieter')+' than the rest of the song, '+rw+'. '+docSecWhy(s)+'</p><button class="btn" data-secfix="'+i+'">Fix: '+(up?'−':'+')+dec(Math.abs(s.d),1)+' dB on this part before the limiter, then master again</button>';}).join('')
      :(fx.length?'':'<p class="note dok" id="docSecOk">Every section is within 1 dB of where it sat '+(m.refUsed?'in the original song':'before mastering')+'.</p>'))+(DOC.secMsg?'<p class="note dok" id="docSecMsg">'+docEsc(DOC.secMsg)+'</p>':'')+
      '<details class="dpro"><summary>Pro numbers</summary>Short-term loudness (EBU R128, 3 s) per section on the master, against the median of the other sections; drift = that difference minus the same difference before mastering.<br>'+b.map(function(s){return docEsc(s.n)+' '+docT(s.t0)+'–'+docT(s.t1)+': '+dec(s.lu,1)+' LUFS, '+(s.abs>=0?'+':'')+dec(s.abs,1)+' vs others (before: '+(s.rel>=0?'+':'')+dec(s.rel,1)+'), drift '+(s.d>=0?'+':'')+dec(s.d,1)+' dB, of which the master chain '+(s.dp>=0?'+':'')+dec(s.dp,1)+' dB';}).join('<br>')+((m.o.sgain||[]).length?'<br>Section gain before the limiter: '+m.o.sgain.map(function(x){return docT(x[0])+'–'+docT(x[1])+' '+(x[2]>0?'+':'')+dec(x[2],1)+' dB';}).join(', '):'')+'</details></div>';}
  if(t){var tf=docTonFlags(t),fx=docTonEq(t,m.o.g);t.flags=tf;
    h+='<div id="docTon" style="margin-top:8px"><span class="kicker">Tonal balance vs '+(t.own?'your Match EQ reference track':'a modern pop/rock reference')+'</span>'+(tf.length?'<ul class="dadv">'+tf.map(function(f){return '<li data-tonflag="'+f.a+'">'+docEsc(f.t)+(f.lo?'':' ('+(f.dev>0?'+':'')+dec(f.dev,1)+' dB)')+'.</li>';}).join('')+'</ul>'+
      (fx.g.some(function(v,i){return Math.abs(v-((m.o.g&&m.o.g[i])||0))>=1;})?'<button class="btn" id="docTonFix">Fix with Match EQ'+(fx.clamp?' (part of the way: ±6 dB per band)':'')+'</button>':'<p class="note">Match EQ cannot fix this with the master EQ: change the mix itself.</p>')
      :'<p class="note dok" id="docTonOk">No octave band is more than about '+TON_LIM+' dB away from the reference.</p>')+(DOC.tonMsg?'<p class="note dok" id="docTonMsg">'+docEsc(DOC.tonMsg)+'</p>':'')+
      '<details class="dpro"><summary>Pro numbers</summary>Octave bands vs reference (median-aligned): '+t.dev.map(function(v,i){return OCTLO[i]+'–'+OCTHI[i]+' '+(v>0?'+':'')+dec(v,1);}).join(' · ')+' · energy below 1.6 kHz '+dec(t.lo16*100,1)+'%</details></div>';}
  return h;}
function docBalWire(el){$$('[data-seckeep]',el).forEach(function(b){b.addEventListener('click',function(){var s=DOC.mast&&DOC.mast.secb[+b.getAttribute('data-seckeep')];if(!s)return;(DOC.keep=DOC.keep||{})[dec(s.t0,2)+'|'+dec(s.t1,2)]=1;docABui();});});$$('[data-secfix]',el).forEach(function(b){b.addEventListener('click',function(){docSecFix(+b.getAttribute('data-secfix'));});});var tb=$('#docTonFix');if(tb)tb.addEventListener('click',docTonFix);}
function docRemaster(){var p=DOC.mast&&DOC.mast.o.stems?smMaster():docMaster();return Promise.resolve(p);}
/* one tap: gain on that section before the master chain, master again, measure; up to 3 rounds until it is within 1 dB */
function docSecFix(i){var m=DOC.mast;if(!m||!m.secb||!m.secb[i]||DOC.busy)return Promise.resolve(null);var s0=m.secb[i],F=DOC.fix=DOC.fix||{},sg=F.sgain=(F.sgain||[]).map(function(x){return x.slice();}),n=0,tot=0;
  var same=function(x){return Math.abs(x.t0-s0.t0)<0.02&&Math.abs(x.t1-s0.t1)<0.02;};DOC.secMsg='';
  function round(s){var e=sg.filter(function(x){return Math.abs(x[0]-s.t0)<0.02&&Math.abs(x[1]-s.t1)<0.02;})[0];if(!e){e=[s0.t0,s0.t1,0];sg.push(e);}e[2]=clamp(Math.round((e[2]-s.d*1.1)*10)/10,-12,12);tot=e[2];n++;
    return docRemaster().then(function(){var m2=DOC.mast,s2=m2&&m2.secb&&m2.secb.filter(same)[0];if(!s2)return null;if(Math.abs(s2.d)>0.5&&n<3&&DOC.mast.o.sgain)return round(s2);return s2;});}
  return round(s0).then(function(s2){if(!s2)return null;DOC.secMsg=Math.abs(s2.d)<=1?'Fixed: '+s0.n+' ('+docT(s0.t0)+'–'+docT(s0.t1)+') is now within '+dec(Math.max(0.1,Math.abs(s2.d)),1)+' dB of the rest ('+(tot>0?'+':'')+dec(tot,1)+' dB on that part before the limiter).':s0.n+' is still '+dec(Math.abs(s2.d),1)+' dB off after '+n+' tries: lower the effect’s Mix instead.';
    docABui();return s2;});}
function docTonFix(){var m=DOC.mast;if(!m||!m.ton||DOC.busy)return Promise.resolve(null);var before=docTonFlags(m.ton).length,fx=docTonEq(m.ton,m.o.g);DOC.fix=DOC.fix||{};DOC.fix.gx=fx.g;DOC.fix.gf=fx.f;DOC.tonMsg='';
  return docRemaster().then(function(){var t=DOC.mast&&DOC.mast.ton;if(!t)return null;var left=docTonFlags(t).length;DOC.tonMsg='Match EQ applied to the master ('+fx.g.map(function(v,i){return fLbl(fx.f[i])+' '+(v>0?'+':'')+dec(v,1);}).join(', ')+' dB). '+(left?left+' of '+before+' problems left: the rest needs changes in the mix.':'Tone is now within '+TON_LIM+' dB of the reference.');docABui();return left;});}
function docEsc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
/* master-chain settings from the analysis (shared by the quick master and the stem master) */
function docOpts(){var r=DOC.res,g=r.bands.map(function(b){return Math.round(clamp(-b.dev*0.6,-3,b.id==='sub'||b.id==='lowmid'?1.5:3)*10)/10;});
  var o={target:DOC.tgt,width:DOC.width,monoBass:r.lowSide>-12,g:g},ldS=r.secs.slice().sort(function(x,y){return y.lu-x.lu;})[0];if(ldS)o.ab=[ldS.t0,ldS.t1];o.secs=docSecList();DOC.secMsg=DOC.tonMsg='';var F=DOC.fix||{};if(F.sgain&&F.sgain.length)o.sgain=F.sgain.map(function(x){return x.slice();});if(F.gx){o.g=F.gx.slice();o.gf=F.gf.slice();}if(typeof REF!=='undefined'&&REF&&REF.oct)o.tref=REF.oct.slice();return o;}
function docMaster(){var r=DOC.res;if(!r||DOC.busy)return Promise.resolve();docStop();var btn=$('#docMas'),t0=performance.now(),o=docOpts();docBusy(true,'Mastering…');btn.disabled=true;
  return (DOC.w?Promise.resolve():docCopy(DOC.L,DOC.R).then(function(c){return docCall({cmd:'load',L:c[0],R:c[1],sr:DOC.sr},[c[0].buffer,c[1].buffer]);})).then(function(){return DOC.proj&&DOC.ref?docRefSend().then(function(ok){o.useRef=!!ok;}):null;}).then(function(){return docCall({cmd:'master',o:o},[],function(f,m){docP(f,m);btn.textContent=m+'… '+Math.round(f*100)+'%';});}).then(function(m){m.o=o;m.ms=Math.round(performance.now()-t0);DOC.mast=m;DOC.bB=null;docABui();})
  .catch(function(e){if(e.message!=='cancel'){console.error(e);toast('Mastering failed.');}}).then(function(){docBusy(false);btn.disabled=false;btn.textContent=SM.sig&&SM.sig===smSig()?'Quick master again (no split)':'Master again';});}
function docABui(){var m=DOC.mast,el=$(m&&m.o.stems?'#smAB':'#docAB'),other=$(m&&m.o.stems?'#docAB':'#smAB');if(!m||!el)return;if(other)other.innerHTML='';var g=m.o.g,nm=['sub','bass','low mids','mids','presence','air'],eq=g.map(function(v,i){return Math.abs(v)>=0.3?nm[i]+' '+(v>0?'+':'')+dec(v,1):'';}).filter(Boolean).join(', ')||'none needed';
  el.innerHTML='<p class="note dok">'+(m.o.bypass?'Stems summed, master chain bypassed: ':'Mastered: ')+'<b>'+dec(m.lu,1)+' LUFS</b> · true peak <b>'+dec(m.tp,1)+' dBTP</b> · LRA '+dec(m.lra,1)+' LU</p>'+(lraWarn(m.lra)?'<p class="note dwarn" id="docLraW">'+lraWarn(m.lra)+'</p>':'')+(m.tp>TP_MAX?'<p class="note dwarn">True peak is above 0.0 dBTP: export will ask to lower the ceiling to −1.0 dBTP.</p>':'')+docBalHtml(m)+
    '<details class="dpro"><summary>Pro numbers</summary>EQ: '+eq+' dB · glue −'+dec(m.glue,1)+' dB avg · limiter −'+dec(m.gr.avg,1)+' dB avg / −'+dec(m.gr.max,1)+' max · gain '+(m.pre>0?'+':'')+dec(m.pre,1)+' dB'+(m.o.monoBass?' · bass below 110 Hz made mono':'')+(m.o.width?' · sides +20%':'')+' · '+dec(m.ms/1000,1)+' s</details>'+
    '<div class="row" style="gap:8px"><button class="btn" id="docPlay" style="flex:1">'+(DOC.ab?'■ Stop':'▶ Play the loudest part')+'</button></div>'+
    '<div class="seg" id="docSide" role="group" aria-label="A/B"><button data-ab="A" aria-pressed="'+(DOC.side==='A')+'">A · Original</button><button data-ab="B" aria-pressed="'+(DOC.side==='B')+'">B · Mastered</button></div>'+
    '<label class="chk"><span>Loudness-matched (hear tone, not volume)</span><input type="checkbox" id="docMatch"'+(DOC.match?' checked':'')+'></label>'+
    '<button class="btn primary" id="docExp">Export mastered WAV (24-bit)</button>';
  $('#docPlay').addEventListener('click',docPlay);$$('#docSide button').forEach(function(b){b.addEventListener('click',function(){DOC.side=b.getAttribute('data-ab');$$('#docSide button').forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});docGain();});});
  $('#docMatch').addEventListener('change',function(e){DOC.match=e.target.checked;docGain();});
  $('#docExp').addEventListener('click',docExport);docBalWire(el);}
function docExport(){var m=DOC.mast;if(!m)return Promise.resolve(false);return tpGate(m.tp).then(function(ok){if(!ok){toast('Export cancelled: true peak above 0.0 dBTP.');return false;}var c=[m.L,m.R];if(m.tp>TP_MAX){c=[new Float32Array(m.L),new Float32Array(m.R)];tpTrim(c,m.tp,TP_DEF);}
    DOC.lastExp={tp:truePeak(c),lu:loudness(c,DOC.sr)};saveWav(encodeWav(c,DOC.sr),docFileName(m.o.target));return true;});}
/* "New Beginnings - master -14": the imported song's name (or the project's), the target in LUFS */
function docFileName(tg){var n=String((DOC.proj&&DOC.refName)||DOC.name||project.name||'Song').replace(/[\\/:*?"<>|\x00-\x1f]+/g,' ').replace(/\s+/g,' ').trim()||'Song';if(/^untitled beat$/i.test(n)&&DOC.refName)n=DOC.refName;return n+' - master '+String(tg).replace('−','-');}
function docGain(){var a=DOC.ab;if(!a)return;var M_=DOC.mast,lo=M_.luA!=null?M_.luA:DOC.res.lufs,lm=M_.luB!=null?M_.luB:M_.lu,gA=1,gB=1;if(DOC.match){gA=Math.min(1,dbg(lm-lo));gB=Math.min(1,dbg(lo-lm));}var t=ctx.currentTime;
  a.gA.gain.setTargetAtTime(DOC.side==='A'?gA:0,t,0.015);a.gB.gain.setTargetAtTime(DOC.side==='B'?gB:0,t,0.015);}
function docPlay(){if(DOC.ab){docStop();return;}if(!DOC.mast||!ensureAudio()||DOC.abPrep)return;transportStop();var M_=DOC.mast;
  if(DOC.bA&&DOC.bB){docPlayGo();return;}DOC.abPrep=true;var p=$('#docPlay');if(p)p.textContent='Preparing…';
  /* 5-minute songs: the A/B buffers are filled in slices so no UI task is long */
  (DOC.bA?Promise.resolve(DOC.bA):abufFrom([DOC.L,DOC.R],DOC.sr)).then(function(a){DOC.bA=a;return DOC.bB||abufFrom([M_.L,M_.R],DOC.sr);}).then(function(b){DOC.abPrep=false;if(DOC.mast!==M_)return;DOC.bB=b;docPlayGo();},function(){DOC.abPrep=false;});}
function docPlayGo(){var c=ctx;var r=DOC.res,ld=r.secs.slice().sort(function(x,y){return y.lu-x.lu;})[0],from=ld?ld.t0:0;
  var sA=c.createBufferSource(),sB=c.createBufferSource(),gA=c.createGain(),gB=c.createGain();gA.gain.value=0;gB.gain.value=0;sA.buffer=DOC.bA;sB.buffer=DOC.bB;sA.connect(gA);sB.connect(gB);gA.connect(c.destination);gB.connect(c.destination);
  var t=c.currentTime+0.05;sA.start(t,from);sB.start(t,from);DOC.ab={sA:sA,sB:sB,gA:gA,gB:gB};sA.onended=function(){if(DOC.ab&&DOC.ab.sA===sA)docStop();};docGain();var p=$('#docPlay');if(p)p.textContent='■ Stop';}
function docStop(){var a=DOC.ab;DOC.ab=null;if(a){try{a.sA.stop();a.sB.stop();}catch(e){}try{a.gA.disconnect();a.gB.disconnect();}catch(e){}}var p=$('#docPlay');if(p)p.textContent='▶ Play the loudest part';}
function docShow(on){DOC.view=!!on;document.body.classList.toggle('doc-on',DOC.view);if(!on)docStop();if(on&&DOC.res)setTimeout(function(){docDrawArc();docDrawBal();},30);}
function initDoctor(){$('#docFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];e.target.value='';smOpen(f);});
  $('#docProj').addEventListener('click',docProject);$('#docCancel').addEventListener('click',function(){docCancel();docBusy(false);if(seq.bounce&&!stemsRunning){}});
  $('#docOpen').addEventListener('click',function(){subGo('doctor');});var tk=$('#takeDoc');if(tk)tk.addEventListener('click',function(){if(!lastTake)return;var bytes=lastTake.bytes,nm=lastTake.name;closeOverlay('take');subGo('doctor');docImport(new File([bytes],nm+'.wav',{type:'audio/wav'}));});
  window.addEventListener('resize',function(){if(DOC.view&&DOC.res){docDrawArc();docDrawBal();}});}
initDoctor();try{initMix();}catch(e){errLog.push('mix: '+e.message);}

/* ---------- UNDO / REDO ---------- */
