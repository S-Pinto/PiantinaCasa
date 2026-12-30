import * as THREE from 'three';

/* ------------------------- Texture dei pavimenti ------------------------- */
function rng(seed){ let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function toTex(cv){
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/* Rilievo ricavato da una trama disegnata: chiaro = più alto, scuro = più basso (le fughe scure fra i listelli
   diventano solchi, le venature un leggero rilievo). Restituisce una normal map (convenzione GL) allineata
   alla trama, così fughe e listelli combaciano esattamente. k = pendenza (più grande, più rilievo). */
function normalFromCanvas(cv, k){
  const w = cv.width, h = cv.height, src = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (src[4*i] * .2126 + src[4*i+1] * .7152 + src[4*i+2] * .0722) / 255;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const og = out.getContext('2d'), img = og.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const i = y * w + x;
    const dx = (L[y * w + (x + 1) % w] - L[y * w + (x - 1 + w) % w]) * k;
    const dy = (L[((y + 1) % h) * w + x] - L[((y - 1 + h) % h) * w + x]) * k;
    const il = 1 / Math.hypot(dx, dy, 1);           /* la tela ha y in basso, la texture v in alto: dy cambia segno due volte */
    d[4*i] = (-dx * il * .5 + .5) * 255; d[4*i+1] = (dy * il * .5 + .5) * 255; d[4*i+2] = (il * .5 + .5) * 255; d[4*i+3] = 255;
  }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
  return t;
}
function drawPlank(g, x, y, w, h, color, r, grain){
  g.fillStyle = color; g.fillRect(x, y, w, h);
  for (let i=0; i<grain; i++){
    const yy = y + r()*h, dark = r() < .6;
    g.strokeStyle = dark ? 'rgba(40,12,6,' + (.05+r()*.12) + ')' : 'rgba(255,200,170,' + (.03+r()*.06) + ')';
    g.lineWidth = .6 + r()*1.4;
    g.beginPath(); g.moveTo(x, yy);
    g.bezierCurveTo(x+w*.3, yy+(r()-.5)*4, x+w*.7, yy+(r()-.5)*4, x+w, yy+(r()-.5)*2);
    g.stroke();
  }
  g.fillStyle = 'rgba(25,10,6,.55)'; g.fillRect(x, y, 1.6, h); g.fillRect(x, y, w, 1.4);
}
/* Ciliegio verniciato, come il parquet vero di casa: rossastro, ma ogni listello ha il suo tono,
   dal miele chiaro al rosso bruno, con venature fini e qualche fiamma più scura */
function cherryCol(r){
  const t = r(), u = r();
  if (u > .86) return [18 + t * 6, 46 + r() * 10, 38 + r() * 6];      /* listello color miele */
  if (u < .18) return [10 + t * 5, 52 + r() * 10, 22 + r() * 3];      /* listello rosso scuro */
  return [11 + t * 8, 50 + r() * 12, 26 + r() * 8];
}
const hsl = (c, dl) => 'hsl(' + c[0].toFixed(1) + ',' + c[1].toFixed(1) + '%,' + Math.max(4, c[2] + (dl || 0)).toFixed(1) + '%)';
/* un listello: tono di base, leggera sfumatura da un capo all'altro, venature lunghe e sottili, fiamme e bordi */
function woodStrip(g, x, y, w, h, c, r){
  const long = w >= h, L = long ? w : h, S = long ? h : w;
  const gr = long ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
  const d = (r() - .5) * 4;
  gr.addColorStop(0, hsl(c, d)); gr.addColorStop(.5 + (r() - .5) * .4, hsl(c)); gr.addColorStop(1, hsl(c, -d));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const line = (a, wd, col, wav) => {
    g.strokeStyle = col; g.lineWidth = wd; g.beginPath();
    const ph = r() * 6.28, amp = wav * S, f = (1 + r() * 2) * 6.28 / L;
    for (let k = 0; k <= 24; k++){
      const s = k / 24 * L, o = a + Math.sin(ph + s * f) * amp;
      if (long) (k ? g.lineTo(x + s, y + o) : g.moveTo(x + s, y + o)); else (k ? g.lineTo(x + o, y + s) : g.moveTo(x + o, y + s));
    }
    g.stroke();
  };
  const n = Math.round(S / 2.2);
  for (let k = 0; k < n; k++) line(r() * S, .5 + r() * 1.1, r() < .7 ? 'rgba(45,10,4,' + (.06 + r() * .12) + ')' : 'rgba(255,205,160,' + (.04 + r() * .07) + ')', .04);
  if (r() < .45) for (let k = 0; k < 3; k++) line(S * (.3 + r() * .4), 1.5 + r() * 2.5, 'rgba(60,14,6,' + (.08 + r() * .1) + ')', .18);
  g.restore();
  /* bordi: luce sul lato alto-sinistro, fuga scura sottile */
  g.fillStyle = 'rgba(255,215,180,.10)'; long ? g.fillRect(x, y, w, 1.5) : g.fillRect(x, y, 1.5, h);
  g.fillStyle = 'rgba(20,6,3,.55)'; long ? g.fillRect(x + w - 1.2, y, 1.2, h) : g.fillRect(x, y + h - 1.2, w, 1.2);
}
function makeCherry(){
  const W = 512, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), r = rng(11);
  const rows = 8, rh = W/rows, pl = 256;
  for (let i=0; i<rows; i++){
    const off = Math.floor(r()*4) * 64;
    for (let k=0; k<2; k++){
      const col = cherryCol(r), st0 = r() * 1e6;
      for (const dx of [0, -W]){ const rr = rng(Math.floor(st0) + 1); woodStrip(g, off + k*pl + dx, i*rh, pl, rh, col, rr); }
    }
  }
  return cv;
}
/* Il gres effetto legno della cucina com'è nelle foto della casa: listelli 15 × 60 cm lungo il mobile (nord-sud), sfalsati,
   grigio-marrone, ognuno col suo tono, qualche nodo, fughe sottili. La tela vale 1,8 m; la posa (SFALSO_GRES) è la stessa
   della foto preparata da tools/texture.py, così quando la foto arriva le fughe restano dove sono. */
const SFALSO_GRES = [0, .42, .78, .2, .6, .95, .33, .7, .1, .5, .85, .27];
function makeGres(){
  const W = 768, w = W / 12, h = W / 3, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), r = rng(23);
  SFALSO_GRES.forEach((sf, c) => { for (let k = 0; k < 3; k++){
    const seme = Math.floor(r() * 1e6) + 1, col = 'hsl(' + (23 + r()*8) + ',' + (11 + r()*5) + '%,' + (45 + r()*10) + '%)';
    /* il listello a cavallo del bordo si ridisegna uguale dall'altra parte */
    for (const dy of [0, -W]){
      const q = rng(seme), x = c * w, y = (k + sf) * h + dy;
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.fillStyle = col; g.fillRect(x, y, w, h);
      for (let n = 0; n < 5; n++){ const a = x + q()*w, b = y + q()*h; g.fillStyle = 'rgba(40,28,22,' + (.03 + q()*.05) + ')';
        g.beginPath(); g.ellipse(a, b, 5 + q()*9, 30 + q()*50, 0, 0, 6.3); g.fill(); }
      for (let n = 0; n < 30; n++){
        const a = x + q()*w, s = (q() - .5) * 7;
        g.strokeStyle = q() < .65 ? 'rgba(45,32,25,' + (.07 + q()*.13) + ')' : 'rgba(235,220,205,' + (.05 + q()*.08) + ')'; g.lineWidth = .5 + q()*1.2;
        g.beginPath(); g.moveTo(a, y); g.bezierCurveTo(a + s, y + h*.3, a - s, y + h*.65, a + s*.4, y + h); g.stroke();
      }
      if (q() < .45){ const a = x + w*(.25 + q()*.5), b = y + h*(.15 + q()*.7);
        for (const e of [7, 4.5, 2.2]){ g.fillStyle = 'rgba(48,32,24,.2)'; g.beginPath(); g.ellipse(a, b, e*.6, e*1.3, .2, 0, 6.3); g.fill(); } }
      g.restore();
      g.fillStyle = 'rgba(70,58,50,.9)'; g.fillRect(x, y, 1, h); g.fillRect(x, y, w, 1);
    }
  } });
  return cv;
}
function makeLiftX(){
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 192;
  const cx = cv.getContext('2d'); cx.fillStyle = '#3a424b'; cx.fillRect(0,0,256,192);
  cx.strokeStyle = 'rgba(235,240,245,.85)'; cx.lineWidth = 6;
  cx.beginPath(); cx.moveTo(10,10); cx.lineTo(246,182); cx.moveTo(246,10); cx.lineTo(10,182); cx.stroke();
  return cv;
}
const cherryBase = toTex(makeCherry()), gresBase = toTex(makeGres()), liftBase = toTex(makeLiftX());

/* ---- Texture per muri e pavimenti (generate al volo, solo quando servono) ---- */
function wrapDraw(g, N, fn){ for (const dx of [-N,0,N]) for (const dy of [-N,0,N]) fn(dx,dy); }
function makeStucco(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(5);
  g.fillStyle = '#f3f0ea'; g.fillRect(0,0,N,N);
  for (let i=0; i<70; i++){
    const x = r()*N, y = r()*N, rad = 30 + r()*100, a = .03 + r()*.05;
    wrapDraw(g, N, (dx,dy) => {
      const gr = g.createRadialGradient(x+dx,y+dy,0,x+dx,y+dy,rad);
      gr.addColorStop(0,'rgba(110,100,88,' + a + ')'); gr.addColorStop(1,'rgba(110,100,88,0)');
      g.fillStyle = gr; g.fillRect(x+dx-rad, y+dy-rad, rad*2, rad*2);
    });
  }
  for (let i=0; i<5000; i++){
    g.fillStyle = r() < .55 ? 'rgba(70,60,50,' + (.03 + r()*.07) + ')' : 'rgba(255,255,255,' + (.25 + r()*.3) + ')';
    g.fillRect(r()*N, r()*N, 1 + r()*2.2, 1 + r()*2.2);
  }
  return cv;
}
function makeSlats(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(31);
  g.fillStyle = '#251a12'; g.fillRect(0,0,N,N);
  const sw = 32;
  for (let i=0; i<N/sw; i++){
    const x = i*sw + 1.5, w = sw - 3;
    g.fillStyle = 'hsl(' + (27 + r()*8) + ',' + (38 + r()*12) + '%,' + (44 + r()*14) + '%)'; g.fillRect(x, 0, w, N);
    for (let k=0; k<14; k++){
      const xx = x + r()*w;
      g.strokeStyle = r() < .6 ? 'rgba(50,28,12,' + (.06 + r()*.12) + ')' : 'rgba(255,225,185,' + (.05 + r()*.08) + ')';
      g.lineWidth = .6 + r()*1.2;
      g.beginPath(); g.moveTo(xx, 0); g.bezierCurveTo(xx + (r()-.5)*4, N*.3, xx + (r()-.5)*4, N*.7, xx + (r()-.5)*2, N); g.stroke();
    }
  }
  return cv;
}
/* pietra a blocchi squadrati del bagno (al posto della foto, finché non arriva): corsi di altezze diverse, grigio e rosato */
function makeBlocks(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(61);
  g.fillStyle = '#968c84'; g.fillRect(0,0,N,N);
  let y = 0;
  for (const h of [72, 44, 88, 52, 68, 40, 84, 64]){
    let x = 0;
    while (x < N){
      let w = 50 + Math.floor(r()*70); if (N - x < w + 45) w = N - x;
      g.fillStyle = 'hsl(' + (16 + r()*16) + ',' + (4 + r()*14) + '%,' + (50 + r()*14) + '%)'; g.fillRect(x + 2, y + 2, w - 4, h - 4);
      for (let k=0; k<70; k++){ g.fillStyle = r() < .5 ? 'rgba(45,38,34,' + (.04 + r()*.09) + ')' : 'rgba(255,246,236,' + (.04 + r()*.1) + ')';
        g.fillRect(x + 3 + r()*(w-14), y + 3 + r()*(h-12), 2 + r()*8, 1 + r()*6); }
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 2, y + h - 5, w - 4, 3);
      x += w;
    }
    y += h;
  }
  return cv;
}
function makeStoneTiles(){
  const N = 512, T = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(47);
  for (let a=0; a<2; a++) for (let b=0; b<2; b++){
    g.fillStyle = 'hsl(' + (32 + r()*8) + ',' + (7 + r()*6) + '%,' + (60 + r()*12) + '%)'; g.fillRect(a*T, b*T, T, T);
    for (let n=0; n<500; n++){
      g.fillStyle = r() < .5 ? 'rgba(60,55,48,' + (.04 + r()*.08) + ')' : 'rgba(255,252,245,' + (.05 + r()*.1) + ')';
      g.fillRect(a*T + r()*T, b*T + r()*T, 1 + r()*3, 1 + r()*3);
    }
    for (let n=0; n<3; n++){
      g.strokeStyle = 'rgba(70,64,56,' + (.05 + r()*.08) + ')'; g.lineWidth = 1 + r()*2;
      g.beginPath(); g.moveTo(a*T + r()*T, b*T + r()*T); g.bezierCurveTo(a*T + r()*T, b*T + r()*T, a*T + r()*T, b*T + r()*T, a*T + r()*T, b*T + r()*T); g.stroke();
    }
  }
  g.fillStyle = '#8d877e';
  for (let k=0; k<2; k++){ g.fillRect(k*T - 2, 0, 4, N); g.fillRect(0, k*T - 2, N, 4); }
  g.fillRect(N-2, 0, 2, N); g.fillRect(0, N-2, N, 2);
  return cv;
}
function makeMarble(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(73);
  g.fillStyle = '#f2f2ef'; g.fillRect(0,0,N,N);
  for (let i=0; i<30; i++){
    const x = r()*N, y = r()*N, rad = 40 + r()*110;
    wrapDraw(g, N, (dx,dy) => {
      const gr = g.createRadialGradient(x+dx,y+dy,0,x+dx,y+dy,rad);
      gr.addColorStop(0,'rgba(150,155,165,' + (.05 + r()*.06) + ')'); gr.addColorStop(1,'rgba(150,155,165,0)');
      g.fillStyle = gr; g.fillRect(x+dx-rad, y+dy-rad, rad*2, rad*2);
    });
  }
  const vein = (w, alpha, steps) => {
    let x = r()*N, y = r()*N, ang = r()*Math.PI*2;
    const pts = [[x,y]];
    for (let k=0; k<steps; k++){ ang += (r()-.5)*1.1; x += Math.cos(ang)*N/steps*1.6; y += Math.sin(ang)*N/steps*1.6; pts.push([x,y]); }
    wrapDraw(g, N, (dx,dy) => {
      g.strokeStyle = 'rgba(72,80,94,' + alpha + ')'; g.lineWidth = w; g.lineJoin = 'round';
      g.beginPath(); pts.forEach((p,i) => { if (i === 0) g.moveTo(p[0]+dx, p[1]+dy); else g.lineTo(p[0]+dx, p[1]+dy); }); g.stroke();
    });
  };
  for (let i=0; i<6; i++) vein(1.2 + r()*2.4, .28 + r()*.3, 16);
  for (let i=0; i<12; i++) vein(.5 + r()*.8, .15 + r()*.2, 12);
  return cv;
}
function makeBricks(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(89);
  g.fillStyle = '#cdc7ba'; g.fillRect(0,0,N,N);
  const rh = 32, bw = 128;
  for (let row=0; row<N/rh; row++){
    const off = (row % 2) * (bw/2);
    for (let k=-1; k<N/bw + 1; k++){
      const x = k*bw + off, y = row*rh;
      g.fillStyle = 'hsl(' + (10 + r()*9) + ',' + (42 + r()*14) + '%,' + (36 + r()*11) + '%)';
      g.fillRect(x + 2, y + 2, bw - 4, rh - 4);
      for (let n=0; n<30; n++){
        g.fillStyle = r() < .5 ? 'rgba(40,15,8,' + (.06 + r()*.1) + ')' : 'rgba(255,200,170,' + (.04 + r()*.08) + ')';
        g.fillRect(x + 2 + r()*(bw-6), y + 2 + r()*(rh-6), 1 + r()*3, 1 + r()*2);
      }
    }
  }
  return cv;
}
function makeMosaicTiles(){
  const N = 512, T = 64, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(191);
  g.fillStyle = '#a69e91'; g.fillRect(0,0,N,N);
  for (let a=0; a<N/T; a++) for (let b=0; b<N/T; b++){
    g.fillStyle = 'hsl(' + (32 + r()*8) + ',' + (10 + r()*10) + '%,' + (68 + r()*10) + '%)';
    g.fillRect(a*T + 2, b*T + 2, T - 4, T - 4);
    for (let k=0; k<14; k++){
      g.fillStyle = r() < .5 ? 'rgba(70,60,50,' + (.05 + r()*.08) + ')' : 'rgba(255,250,240,' + (.06 + r()*.1) + ')';
      g.fillRect(a*T + 3 + r()*(T-8), b*T + 3 + r()*(T-8), 1 + r()*4, 1 + r()*3);
    }
  }
  return cv;
}
function makeTerracotta(){
  const N = 512, T = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(171);
  g.fillStyle = '#6a5546'; g.fillRect(0,0,N,N);
  for (let a=0; a<N/T; a++) for (let b=0; b<N/T; b++){
    const x = a*T, y = b*T;
    g.fillStyle = 'hsl(' + (24 + r()*8) + ',' + (30 + r()*10) + '%,' + (64 + r()*8) + '%)';
    g.fillRect(x + 2, y + 2, T - 4, T - 4);
    for (let k=0; k<70; k++){
      g.fillStyle = r() < .5 ? 'rgba(110,80,60,' + (.04 + r()*.07) + ')' : 'rgba(255,240,220,' + (.05 + r()*.09) + ')';
      g.fillRect(x + 3 + r()*(T-8), y + 3 + r()*(T-8), 1 + r()*4, 1 + r()*3);
    }
    g.fillStyle = 'rgba(255,220,190,.14)'; g.fillRect(x + 2, y + 2, T - 4, 2);
  }
  return cv;
}
/* Parquet a spina di pesce come quello di casa: listelli larghi e corti (8 × 24 cm, lunghi tre volte la larghezza), quasi tutti
   dello stesso rosso mogano, qualcuno arancio o più scuro, giunti appena visibili. La tela vale 96 cm (12 celle): il disegno
   si ripete ogni 6 celle, ma i toni ogni 12, così non si nota la ripetizione. */
function spinaCol(r){
  const t = r(), u = r();
  if (u > .87) return [17 + t * 4, 56 + r() * 8, 37 + r() * 5];      /* arancio */
  if (u < .16) return [7 + t * 4, 54 + r() * 8, 22 + r() * 3];       /* scuro */
  return [10 + t * 5, 55 + r() * 8, 28 + r() * 6];
}
function makeHerringbone(){
  const N = 1152, C = N / 12, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(211);
  g.fillStyle = '#35120a'; g.fillRect(0,0,N,N);
  const strip = (cx, cy, w, h) => {
    const col = spinaCol(r), seed = Math.floor(r() * 1e6) + 1;
    for (const dx of [-12, 0, 12]) for (const dy of [-12, 0, 12]){
      const x = (cx + dx) * C, y = (cy + dy) * C;
      if (x > N || y > N || x + w*C < 0 || y + h*C < 0) continue;
      woodStrip(g, x + .5, y + .5, w*C - 1, h*C - 1, col, rng(seed));      /* stesso seme: le copie ai bordi combaciano */
    }
  };
  for (const a of [0, 6]) for (const b of [0, 6]) for (let n=0; n<6; n++){ strip(a + n, b + n, 3, 1); strip(a + n + 3, b + n - 2, 1, 3); }
  return cv;
}
function makeStackedStone(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(131);
  g.fillStyle = '#6f675d'; g.fillRect(0,0,N,N);
  let y = 0;
  while (y < N){
    let h = 20 + Math.floor(r()*10); if (N - y < h + 16) h = N - y;
    let x = 0;
    while (x < N){
      let w = 40 + Math.floor(r()*80); if (N - x < w + 30) w = N - x;
      g.fillStyle = 'hsl(' + (20 + r()*16) + ',' + (5 + r()*9) + '%,' + (43 + r()*20) + '%)';
      g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
      for (let k=0; k<26; k++){
        g.fillStyle = r() < .5 ? 'rgba(40,32,24,' + (.05 + r()*.09) + ')' : 'rgba(255,250,240,' + (.05 + r()*.1) + ')';
        g.fillRect(x + 2 + r()*(w-6), y + 2 + r()*(h-6), 1 + r()*5, 1 + r()*2);
      }
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 1.5, y + 1.5, w - 3, 2);
      g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 1.5, y + h - 3.5, w - 3, 2);
      x += w;
    }
    y += h;
  }
  return cv;
}
function makeMosaicParquet(){
  const N = 512, B = 128, SW = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(151);
  g.fillStyle = '#2a120a'; g.fillRect(0,0,N,N);
  for (let bx=0; bx<N/B; bx++) for (let by=0; by<N/B; by++){
    const vertical = (bx + by) % 2 === 0;
    for (let k=0; k<4; k++){
      const x = bx*B + (vertical ? k*SW : 0), y = by*B + (vertical ? 0 : k*SW);
      woodStrip(g, x + .5, y + .5, (vertical ? SW : B) - 1, (vertical ? B : SW) - 1, cherryCol(r), r);
    }
  }
  return cv;
}
/* venatura di legno in verticale, chiara: il colore dell'essenza lo dà il materiale (LEGNI in materials.js). Si ripete senza giunte */
function makeVena(){
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), r = rng(977), P = Math.PI * 2; g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 230; i++){
    const x = r() * N, a = 2 + r() * 7, f = 1 + Math.floor(r() * 2), s = r() * P, l = .5 + r() * 2;
    g.strokeStyle = `rgba(70,44,24,${(.03 + r() * .08).toFixed(3)})`; g.lineWidth = l;
    [-N, 0, N].forEach(d => { g.beginPath(); for (let y = -8; y <= N + 8; y += 8){ const q = x + d + Math.sin(y / N * P * f + s) * a; if (y < 0) g.moveTo(q, y); else g.lineTo(q, y); } g.stroke(); });
  }
  return cv;
}
const TEXDEF = {
  stucco:  { name:'Stucco',               tile:1.0, rough:.95, mk:makeStucco },
  listelli:{ name:'Listelli di legno',    tile:0.8, rough:.6,  mk:makeSlats },
  pietra:  { name:'Pietra a blocchi',     tile:1.0, rough:.85, mk:makeBlocks },
  marmo:   { name:'Marmo',                tile:1.6, rough:.22, mk:makeMarble },
  mattoni: { name:'Mattoni',              tile:1.0, rough:.9,  mk:makeBricks },
  spacco:  { name:'Pietra a spacco',      tile:0.8, rough:.85, mk:makeStackedStone },
  mosaico: { name:'Mosaico',              tile:0.8, rough:.8,  mk:makeMosaicTiles }
};
const texCv = {}, texBaseCache = {};
function texCanvas(k){ return texCv[k] || (texCv[k] = TEXDEF[k].mk()); }
/* piastrelle di pietra da pavimento */
let pavPietra = null;
const pietraPav = () => pavPietra || (pavPietra = toTex(makeStoneTiles()));
function baseTex(k){ return texBaseCache[k] || (texBaseCache[k] = toTex(texCanvas(k))); }

export { TEXDEF, baseTex, cherryBase, gresBase, liftBase, makeHerringbone, makeMosaicParquet, makeTerracotta, makeVena, normalFromCanvas, pietraPav, texCanvas, toTex };
