import * as THREE from 'three';
import { H, HEAD, S, SILL, WELL, X, Z, clamp, pointInPoly, st } from './core.js';
import { CMPG, MAING, labelsG, staticG } from './scene.js';
import { TEXDEF, toTex } from './textures.js';
import { FLOORS, doorColorMat, doorMat, finishMat, finishMatD, flatMat, floorMatFor, frameMatFor, glassMat, mat, parSide, parTop, stairMat, tileOf, wallMatsFor, wallTop } from './materials.js';
import { FURN, furnOptions, separateFaces } from './furniture.js';
import { isH, variantPlan, wallRenderEnds, wallT } from './model.js';
import { nomeScritta, railThick } from './stanze.js';
import { syncVariants } from './variants.js';
import { mergeDeep, mergeStatic } from './prestazioni.js';
import { rebuildSys } from './impianti.js';
import { raggioArredo } from './cammino.js';

/* ------------------------- Utilità di costruzione ------------------------- */
const colliders = [], staticColliders = [];
/* Gruppi in cui costruisco: quelli principali, o quelli del confronto durante buildCmp */
let floorsG = MAING.f, wallsG = MAING.w, furnG = MAING.u;

/* tile: un numero (tutte le facce) oppure 6 numeri, uno per faccia (+x,-x,+y,-y,+z,-z); 0 = lascia com'è */
function worldUV(mesh, tile){
  const tiles = Array.isArray(tile) ? tile : [tile,tile,tile,tile,tile,tile];
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  const ox = mesh.position.x, oy = mesh.position.y, oz = mesh.position.z;
  for (let f=0; f<6; f++){
    const t = tiles[f]; if (!t) continue;
    for (let i=f*4; i<f*4+4; i++){
      const x = pos.getX(i) + ox, y = pos.getY(i) + oy, z = pos.getZ(i) + oz;
      let u, v;
      if (Math.abs(nor.getY(i)) > .5){ u = x; v = z; }
      else if (Math.abs(nor.getX(i)) > .5){ u = z; v = y; }
      else { u = x; v = y; }
      uv.setXY(i, u/t, v/t);
    }
  }
  uv.needsUpdate = true;
}
function box(x0,x1,y0,y1,h0,h1,m,parent,cast,recv,uvTile){
  const g = new THREE.BoxGeometry((x1-x0)*S, h1-h0, (y1-y0)*S);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(X((x0+x1)/2), (h0+h1)/2, Z((y0+y1)/2));
  mesh.castShadow = cast !== false; mesh.receiveShadow = recv !== false;
  if (uvTile) worldUV(mesh, uvTile);
  parent.add(mesh);
  return mesh;
}
/* r: quanto ci si può avvicinare in passeggiata (0 = non ferma), h: altezza; vedi cammino.js */
function collide(x0,x1,y0,y1,arr,r,h){ (arr || colliders).push({ x0:X(x0), x1:X(x1), z0:Z(y0), z1:Z(y1), r, h }); }
function clearGroup(g, disposeMats){
  for (let i = g.children.length - 1; i >= 0; i--){
    const c = g.children[i];
    c.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (disposeMats && o.material) o.material.dispose();
    });
    g.remove(c);
  }
}

const liftMat = mat('#d6dadf', { roughness:.32, metalness:.35 }), liftFrame = mat('#8e959c', { roughness:.4, metalness:.35 });

/* ------------------------- Costruzione della scena dal modello ------------------------- */
function buildFloor(f){
  const m = FLOORS[f.m] || FLOORS.parquet;
  const top = f.top !== undefined ? f.top : (m.top !== undefined ? m.top : .06), bottom = -0.02;
  const sh = new THREE.Shape();
  f.pts.forEach((p,i) => { const x = X(p[0]), y = -Z(p[1]); if (i === 0) sh.moveTo(x,y); else sh.lineTo(x,y); });
  const g = new THREE.ExtrudeGeometry(sh, { depth: top - bottom, bevelEnabled:false });
  g.rotateX(-Math.PI/2);
  const mesh = new THREE.Mesh(g, floorMatFor(f));
  mesh.position.y = bottom; mesh.receiveShadow = true;
  floorsG.add(mesh);
}

/* Spessore leggermente diverso per muro, così dove due muri si incrociano le facce non coincidono (sfarfallio).
   I tratti sulla stessa linea hanno invece lo stesso: con spessori diversi fra l'uno e l'altro restava un gradino di
   un millimetro, che da lontano diventava una riga chiara che lampeggiava sulla parete. */
function wallEps(ws){
  const linee = new Map();
  return ws.map(w => { const k = (isH(w) ? 'h' + w.y1 : 'v' + w.x1) + '|' + wallT(w);
    if (!linee.has(k)) linee.set(k, (linee.size % 6 + 1) * 0.06 + 0.1); return linee.get(k); });
}
function buildWalls(){ const ws = mergedWalls(st.plan.walls), eps = wallEps(ws); ws.forEach((w, i) => buildWall(w, eps[i])); }
function buildWall(w, eps){
  const t = wallT(w), horiz = isH(w);
  const c = horiz ? w.y1 : w.x1;
  const a = horiz ? w.x1 : w.y1, b = horiz ? w.x2 : w.y2;
  if (b - a < 0.5) return;
  /* lato a = nord (muro orizzontale) o ovest (verticale); lato b = sud o est */
  const sa = w.sa || { col:w.col, tx:w.tx }, sb = w.sb || { col:w.col, tx:w.tx };
  const mE = finishMat(w.col, w.tx), mA = finishMat(sa.col, sa.tx), mB = finishMat(sb.col, sb.tx);
  const tE = tileOf(w.tx), tA = tileOf(sa.tx), tB = tileOf(sb.tx);
  const wm  = horiz ? [mE,mE,wallTop,mE,mB,mA] : [mB,mA,wallTop,mE,mE,mE];
  const uvT = horiz ? [tE,tE,0,0,tB,tA]       : [tB,tA,0,0,tE,tE];
  /* rivestimento solo in basso (fascia): sopra l'altezza scelta resta il colore del muro o il colore "sopra" */
  const hA = sa.h || 0, hB = sb.h || 0;
  const upA = hA ? (sa.tcol ? finishMat(sa.tcol) : mE) : mA, upB = hB ? (sb.tcol ? finishMat(sb.tcol) : mE) : mB;
  const tUpA = hA ? (sa.tcol ? 0 : tE) : tA, tUpB = hB ? (sb.tcol ? 0 : tE) : tB;
  const bandM = b1 => { const x = (hA && b1 > hA + 1e-6) ? upA : mA, y = (hB && b1 > hB + 1e-6) ? upB : mB; return horiz ? [mE,mE,wallTop,mE,y,x] : [y,x,wallTop,mE,mE,mE]; };
  const bandU = b1 => { const x = (hA && b1 > hA + 1e-6) ? tUpA : tA, y = (hB && b1 > hB + 1e-6) ? tUpB : tB; return horiz ? [tE,tE,0,0,y,x] : [y,x,0,0,tE,tE]; };

  const ops = (w.ops || []).map(o => Object.assign({}, o, { lo:o.p - o.w/2, hi:o.p + o.w/2 }))
    .filter(o => o.lo >= a - 0.01 && o.hi <= b + 0.01).sort((p,q) => p.lo - q.lo);
  const iv = []; let last = -Infinity;
  ops.forEach(o => { if (o.lo >= last - 0.01){ iv.push(o); last = o.hi; } });

  /* teste: quali estremità disegnare (inizio, fine) e se solo quelle. Le teste nascoste dentro il muro vanno tolte: il loro bordo
     sta esattamente sul filo della parete, e lì spuntava una riga tratteggiata che lampeggiava muovendosi */
  const teste = (mesh, cfg) => { if (!cfg) return; const [i0, i1] = horiz ? [1, 0] : [5, 4];
    mesh.geometry.groups = mesh.geometry.groups.filter(g => g.materialIndex === i0 ? cfg.a : g.materialIndex === i1 ? cfg.b : !cfg.sole && !(g.materialIndex === 2 && cfg.sopra) && !(g.materialIndex === 3 && cfg.sotto)); };
  const part = (lo,hi,h0,h1,th,m,solid,cfg) => {
    const tt = (th === t) ? th + eps : th;
    const emit = (a0,a1,mm,uv,giunta) => teste(horiz
      ? box(lo,hi,c-tt/2,c+tt/2,a0,a1,mm,wallsG, solid !== false, true, uv)
      : box(c-tt/2,c+tt/2,lo,hi,a0,a1,mm,wallsG, solid !== false, true, uv), giunta ? { a:true, b:true, ...cfg, ...giunta } : cfg);
    if (m === wm && (hA || hB)){
      const cuts = [h0, h1];
      [hA, hB].forEach(x => { if (x > h0 + 0.001 && x < h1 - 0.001 && cuts.indexOf(x) < 0) cuts.push(x); });
      cuts.sort((p,q) => p - q);
      for (let i=0; i<cuts.length-1; i++) emit(cuts[i], cuts[i+1], bandM(cuts[i+1]), bandU(cuts[i+1]), { sopra:i < cuts.length - 2, sotto:i > 0 });      /* fra una fascia e l'altra niente facce nascoste */
    } else emit(h0, h1, m, m === wm ? uvT : 0);
    if (solid === true && h0 === 0){ if (horiz) collide(lo,hi,c-th/2,c+th/2); else collide(c-th/2,c+th/2,lo,hi); }
  };
  /* le estremità chiudono sempre l'incrocio con il muro a cui si agganciano (vedi wallRenderEnds) */
  const intere = wallRenderEnds(st.plan.walls, w), ends = intere.slice(), libera = [true, true];
  /* Dove prosegue un altro muro sulla stessa linea (con altri colori) i due si dividono a metà il tratto in comune, senza testa:
     sovrapposti si contendevano la parete. Nessuno dei due sporge nel vano di una porta dell'altro. */
  st.plan.walls.forEach(v => {
    if (v.id === w.id || isH(v) !== horiz || Math.abs((horiz ? v.y1 : v.x1) - c) > .01 || Math.abs(wallT(v) - t) > .01) return;
    const va = horiz ? v.x1 : v.y1, vb = horiz ? v.x2 : v.y2;
    if (va >= a - .01 && vb <= b + .01) return;      /* è un pezzo di questo stesso muro (vedi mergedWalls) */
    const [p, q] = wallRenderEnds(st.plan.walls, v);
    [0, 1].forEach(i => {
      if (intere[i] < p - .01 || intere[i] > q + .01) return;
      if (i ? p > intere[0] : q < intere[1]) ends[i] = (intere[i] + (i ? p : q)) / 2;
      const o = (v.ops || []).find(o => ends[i] > o.p - o.w/2 - .3 && ends[i] < o.p + o.w/2 + .3);
      if (o){ const bordo = i ? o.p - o.w/2 - .3 : o.p + o.w/2 + .3; if (i ? bordo > b - 4 : bordo < a + 4) ends[i] = bordo; else return; }
      libera[i] = false;
    });
  });
  const solidPiece = (lo,hi,h0,h1,cfg) => { if (hi - lo > 0.01) part(lo,hi,h0,h1,t,wm,true,cfg); };
  const NESSUNA = { a:false, b:false };
  /* sopra (e sotto) le aperture il muro entra di 1 cm nei tratti pieni accanto, così non resta una fessura */
  const dentro = (lo,hi) => [Math.max(ends[0], lo - .25), Math.min(ends[1], hi + .25)];
  const lintel = (lo,hi,h0,h1) => { const [p,q] = dentro(lo,hi); part(p,q,h0,h1,t,wm,'nocol',NESSUNA); };

  /* telaio con n ante: un montante fra un’anta e l’altra */
  const frame = (lo,hi,h0,h1,n,frameMat) => {
    /* montanti 2 mm dentro la faccia dei traversi: alla pari, negli angoli in alto e in basso si contendevano gli stessi pixel */
    const ft = 3, fm = 2.9, fw = 1.6;
    part(lo,lo+fw,h0,h1,fm,frameMat,false);
    part(hi-fw,hi,h0,h1,fm,frameMat,false);
    part(lo,hi,h1-0.05,h1,ft,frameMat,false);
    if (h0 > 0) part(lo,hi,h0,h0+0.05,ft,frameMat,false);
    for (let k=1; k<n; k++){ const q = lo + k*(hi-lo)/n; part(q-fw/2,q+fw/2,h0,h1,fm,frameMat,false); }
    if (horiz) box(lo+fw,hi-fw,c-0.35,c+0.35,h0,h1,glassMat,wallsG,false,false);
    else box(c-0.35,c+0.35,lo+fw,hi-fw,h0,h1,glassMat,wallsG,false,false);
  };
  const leaf = o => {
    const lw = (o.hi - o.lo) * S - 0.03;
    const grp = new THREE.Group();
    let geo, off;
    if (horiz){ geo = new THREE.BoxGeometry(lw, 2.05, 0.04); off = [lw/2, 1.025, 0]; grp.position.set(X(o.lo), 0, Z(c)); }
    else      { geo = new THREE.BoxGeometry(0.04, 2.05, lw); off = [0, 1.025, lw/2]; grp.position.set(X(c), 0, Z(o.lo)); }
    const m = new THREE.Mesh(geo, o.col ? doorColorMat(o.col) : doorMat);
    m.position.set(off[0], off[1], off[2]); m.castShadow = true; m.receiveShadow = true;
    grp.add(m); grp.rotation.y = 1.25 * (o.s || 1);
    wallsG.add(grp);
  };

  /* tratto pieno fra due aperture (o le estremità): la testa verso un'apertura si vede solo dove c'è il vano */
  const vano = o => o.t === 'win' ? [SILL, HEAD] : [0, HEAD];
  const pieno = (lo,hi,prima,dopo) => {
    solidPiece(lo, hi, 0, H, { a:!prima && (lo > ends[0] || libera[0]), b:!dopo && (hi < ends[1] || libera[1]) });
    if (hi - lo > 0.01) [prima, dopo].forEach((o, i) => { if (o) part(lo, hi, ...vano(o), t, wm, 'nocol', { a:!i, b:!!i, sole:true }); });
  };
  let cur = ends[0], prima = null;
  iv.forEach(o => {
    pieno(cur, o.lo, prima, o);
    cur = o.hi; prima = o;
    if (o.t === 'win'){ const [p,q] = dentro(o.lo, o.hi); solidPiece(p, q, 0, SILL, NESSUNA); lintel(o.lo, o.hi, HEAD, H); frame(o.lo, o.hi, SILL, HEAD, paneCount(o), frameMatFor(o.fc)); }
    else if (o.t === 'pf'){ lintel(o.lo, o.hi, HEAD, H); frame(o.lo, o.hi, 0, HEAD, paneCount(o), frameMatFor(o.fc)); }
    else if (o.t === 'door'){ lintel(o.lo, o.hi, HEAD, H); leaf(o); }
    else if (o.t === 'lift'){
      /* porta dell'ascensore: due ante d'acciaio scorrevoli, chiuse, con cornice e pulsantiera */
      const lh = 2.1, fw = 1.6;
      lintel(o.lo, o.hi, lh, H);
      part(o.lo, o.hi, 0, lh, 2.4, liftMat, true);
      part(o.lo, o.lo + fw, 0, lh + 0.06, t + 1.2, liftFrame, false);
      part(o.hi - fw, o.hi, 0, lh + 0.06, t + 1.2, liftFrame, false);
      part(o.lo, o.hi, lh, lh + 0.06, t + 1.2, liftFrame, false);
      const m = (o.lo + o.hi) / 2; part(m - 0.12, m + 0.12, 0.02, lh, 2.6, liftFrame, false);
      const bx = o.hi + 2.2; if (bx + 1.5 < b) part(bx, bx + 1.5, 1.0, 1.3, t + 0.8, liftFrame, false);
    }
    else { lintel(o.lo, o.hi, HEAD, H); }
  });
  pieno(cur, ends[1], prima, null);
}

/* Numero di ante di una finestra o porta-finestra: o.n se scelto, altrimenti 2 (come prima) */
const paneCount = o => clamp(Math.round(o.n || 2), 1, 24);

function buildColumn(c){
  box(c.x0,c.x1,c.y0,c.y1,0,H,wallMatsFor(c.col,c.tx),wallsG,true,true,c.tx ? TEXDEF[c.tx].tile : 0);
  collide(c.x0,c.x1,c.y0,c.y1);
}

/* Incroci fra parapetti e vetrate: dove due tratti si toccano ad angolo, quello orizzontale arriva
   fino alla faccia esterna dell’altro e quello verticale si ferma sulla sua faccia interna.
   Così l’angolo è pieno, senza fessure né facce sovrapposte. */
function railJoinAt(r, p){
  for (const o of st.plan.rails){
    if (o === r || o.pts.length < 2 || o.kind === 'fence') continue;
    const ends = [[o.pts[0], o.pts[1]], [o.pts[o.pts.length - 1], o.pts[o.pts.length - 2]]];
    for (const [q, q2] of ends){
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 10) continue;
      const oh = Math.abs(q2[1] - q[1]) <= Math.abs(q2[0] - q[0]);
      return { horiz:oh, th:railThick(o), q, glazed:o.kind === 'glazed' };
    }
  }
  return null;
}
function railSpan(r, i, horiz){
  const a = r.pts[i], b = r.pts[i + 1], ax = horiz ? 0 : 1, half = railThick(r) / 2;
  const mn = Math.min(a[ax], b[ax]), mx = Math.max(a[ax], b[ax]);
  let lo = mn - half, hi = mx + half;
  const ends = [];
  if (i === 0) ends.push(a);
  if (i === r.pts.length - 2) ends.push(b);
  ends.forEach(p => {
    const j = railJoinAt(r, p);
    if (!j || j.horiz === horiz) return;
    const line = j.q[ax], atLo = p[ax] === mn;
    if (horiz){ if (atLo) lo = line - j.th / 2; else hi = line + j.th / 2; }
    else      { if (atLo) lo = line + j.th / 2; else hi = line - j.th / 2; }
  });
  return [lo, hi];
}
/* Parte alta di una vetrata (vetro, telai, montanti). Dove due vetrate fanno angolo c’è un solo
   montante d’angolo quadrato sul punto d’incontro: vetri e telai di entrambe si fermano sulle sue facce,
   così niente sporge fuori e nulla si sovrappone. Ritorna lo span e per ogni estremo se è un angolo. */
const GLAZE_POST = 3;
function glazedUpperSpan(r, i, horiz){
  const [lo0, hi0] = railSpan(r, i, horiz);
  const a = r.pts[i], b = r.pts[i + 1], ax = horiz ? 0 : 1;
  const mn = Math.min(a[ax], b[ax]);
  let lo = lo0, hi = hi0, cLo = null, cHi = null;
  const ends = [];
  if (i === 0) ends.push(a);
  if (i === r.pts.length - 2) ends.push(b);
  ends.forEach(p => {
    const j = railJoinAt(r, p);
    if (!j || j.horiz === horiz || !j.glazed) return;
    const line = j.q[ax];
    if (p[ax] === mn){ lo = line + GLAZE_POST / 2; cLo = line; } else { hi = line - GLAZE_POST / 2; cHi = line; }
  });
  return { lo, hi, cLo, cHi };
}
/* Muri uguali (stesso tipo, colori e rivestimenti) che stanno sulla stessa linea e si toccano
   diventano un muro solo: niente giunte visibili né facce che sfarfallano */
function mergedWalls(ws){
  const key = w => [w.k, w.col || '', w.tx || '', JSON.stringify(w.sa || null), JSON.stringify(w.sb || null), isH(w) ? 'h' : 'v', isH(w) ? w.y1 : w.x1].join('|');
  const groups = new Map(), out = [];
  ws.forEach(w => { const k = key(w); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); });
  groups.forEach(g => {
    const h = isH(g[0]), s = w => h ? w.x1 : w.y1, e = w => h ? w.x2 : w.y2;
    g.sort((p, q) => s(p) - s(q));
    let cur = null;
    g.forEach(w => {
      if (cur && s(w) <= e(cur) + 0.5){
        if (h) cur.x2 = Math.max(cur.x2, w.x2); else cur.y2 = Math.max(cur.y2, w.y2);
        cur.ops = cur.ops.concat(w.ops || []);
      } else { cur = Object.assign({}, w, { ops:(w.ops || []).slice() }); out.push(cur); }
    });
  });
  return out;
}
function buildRail(r){
  const t = 8;
  for (let i=0; i<r.pts.length-1; i++){
    const a = r.pts[i], b = r.pts[i+1];
    const horiz = Math.abs(b[1]-a[1]) <= Math.abs(b[0]-a[0]);
    /* lato a = nord/ovest, lato b = sud/est */
    const ra = r.sa || { col:r.col, tx:r.tx }, rb = r.sb || { col:r.col, tx:r.tx };
    const rA = finishMatD(ra.col, ra.tx, parSide), rB = finishMatD(rb.col, rb.tx, parSide);
    /* le testate seguono il lato esterno (lato a) quando ha una finitura sua: negli angoli non spunta il rivestimento interno */
    const eTx = r.sa ? ra.tx : r.tx, rE = r.sa ? rA : finishMatD(r.col, r.tx, parSide);
    const rM  = horiz ? [rE,rE,parTop,rE,rB,rA] : [rB,rA,parTop,rE,rE,rE];
    const rUV = horiz ? [tileOf(eTx),tileOf(eTx),0,0,tileOf(rb.tx),tileOf(ra.tx)] : [tileOf(rb.tx),tileOf(ra.tx),0,0,tileOf(eTx),tileOf(eTx)];
    if (r.kind === 'fence'){
      buildFence(r, a, b, horiz);
    } else if (r.kind === 'glazed'){
      const sill = 0.9, pitchPx = clamp(r.pw || 1.6, .2, 4) / S;      /* r.pw = larghezza di ogni vetro in metri */
      const [lo, hi] = railSpan(r, i, horiz), frameMat = frameMatFor(r.fc);
      const c = horiz ? a[1] : a[0];
      const put = (p,q,h0,h1,th,m,cast,recv,uv) => horiz
        ? box(p,q,c-th/2,c+th/2,h0,h1,m,wallsG,cast,recv,uv) : box(c-th/2,c+th/2,p,q,h0,h1,m,wallsG,cast,recv,uv);
      put(lo,hi,0,sill,5,rM,true,true,rUV);
      if (horiz) collide(lo,hi,c-2.5,c+2.5); else collide(c-2.5,c+2.5,lo,hi);
      const u = glazedUpperSpan(r, i, horiz), ul = u.lo, uh = u.hi;
      /* il vetro si ferma 2 mm prima del montante d'angolo: faccia contro faccia sfarfallava */
      put(ul + (u.cLo !== null ? .05 : 0), uh - (u.cHi !== null ? .05 : 0), sill, H, 0.7, glassMat, false, false);
      put(ul,uh,sill,sill+0.05,3,frameMat,false,true);
      put(ul,uh,H-0.06,H,3,frameMat,false,true);
      /* montante d’angolo: lo mette solo il tratto orizzontale, centrato sul punto d’incontro */
      if (horiz) [u.cLo, u.cHi].forEach(q => { if (q !== null) put(q-GLAZE_POST/2,q+GLAZE_POST/2,sill,H,GLAZE_POST,frameMat,false,true); });
      const n = Math.max(1, Math.round((uh-ul)/pitchPx));
      for (let k=0; k<=n; k++){
        if ((k === 0 && u.cLo !== null) || (k === n && u.cHi !== null)) continue;
        const q = ul + k*(uh-ul)/n;
        /* i montanti si tagliano solo verso il montante d'angolo; agli altri estremi sporgono come prima
           (tagliati a filo, la loro testa coincideva con quella del vetro e sfarfallava) */
        put(u.cLo !== null ? Math.max(ul, q-0.8) : q-0.8, u.cHi !== null ? Math.min(uh, q+0.8) : q+0.8, sill, H, 2.9, frameMat, false, true);      /* 2 mm dentro i traversi, come in frame() */
      }
    } else {
      const [lo, hi] = railSpan(r, i, horiz);
      if (horiz){
        const c = a[1];
        box(lo,hi,c-t/2,c+t/2,0,clamp(r.h || 1, .3, 2),rM,floorsG,true,true,rUV); collide(lo,hi,c-t/2,c+t/2);
      } else {
        const c = a[0];
        box(c-t/2,c+t/2,lo,hi,0,clamp(r.h || 1, .3, 2),rM,floorsG,true,true,rUV); collide(c-t/2,c+t/2,lo,hi);
      }
    }
  }
}

/* Ringhiera: corrimano, montanti, traverso e sbarre (le sbarre sono una texture con trasparenza) */
const metalCache = {}, barMatCache = {};
function metalMat(c){ return metalCache[c] || (metalCache[c] = mat(c, { roughness:.5, metalness:.15 })); }
let barTexture = null;
function barMat(c){
  if (!barTexture){
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16;
    const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(6, 0, 3, 16);
    barTexture = toTex(cv);
  }
  return barMatCache[c] || (barMatCache[c] = new THREE.MeshStandardMaterial({ color:c, map:barTexture, alphaTest:.5, alphaToCoverage:true, side:THREE.DoubleSide, roughness:.5, metalness:.15 }));
}
function buildFence(r, a, b, horiz){
  const h = clamp(r.h || 1.0, .4, 1.6), col = r.col || '#3b4048', base = clamp(r.base || 0, 0, h - 0.3);
  const mm = metalMat(col), bm = barMat(col);
  const c = horiz ? a[1] : a[0];
  const lo = horiz ? Math.min(a[0],b[0]) : Math.min(a[1],b[1]), hi = horiz ? Math.max(a[0],b[0]) : Math.max(a[1],b[1]);
  if (hi - lo < 1) return;
  /* muretto in cemento chiaro con copertina, come sul terrazzo vero; sopra la ringhiera zincata */
  if (base > 0){
    const bt = 6, bw = flatMat(r.bcol || '#e6dcc9', .85), cap = flatMat('#efe8da', .7);
    const wall = (p,q,th,h0,h1,m) => horiz ? box(p,q,c-th/2,c+th/2,h0,h1,m,floorsG,true,true) : box(c-th/2,c+th/2,p,q,h0,h1,m,floorsG,true,true);
    wall(lo - bt/2, hi + bt/2, bt, 0, base - 0.04, bw);
    wall(lo - bt/2 - 0.5, hi + bt/2 + 0.5, bt + 1, base - 0.04, base, cap);
  }
  const put = (p,q,h0,h1,th) => horiz ? box(p,q,c-th/2,c+th/2,h0,h1,mm,floorsG,true,true) : box(c-th/2,c+th/2,p,q,h0,h1,mm,floorsG,true,true);
  put(lo-1, hi+1, h-0.05, h, 1.6);      // corrimano piatto
  put(lo-1, hi+1, base + 0.06, base + 0.11, 0.8);     // traverso basso
  /* montanti a piatto largo, circa ogni metro e mezzo */
  const n = Math.max(1, Math.round((hi-lo)/38));
  for (let k=0; k<=n; k++){ const q = lo + k*(hi-lo)/n; put(q-1.1, q+1.1, base, h, 0.5); }
  const lenM = (hi-lo)*S, ph = h - base - 0.16;
  const pg = new THREE.PlaneGeometry(lenM, ph), uv = pg.attributes.uv;
  for (let i=0; i<uv.count; i++) uv.setX(i, uv.getX(i) * lenM / 0.13);
  const pm = new THREE.Mesh(pg, bm);
  const mid = (lo+hi)/2;
  if (horiz) pm.position.set(X(mid), base + 0.11 + ph/2, Z(c));
  else { pm.position.set(X(c), base + 0.11 + ph/2, Z(mid)); pm.rotation.y = Math.PI/2; }
  floorsG.add(pm);
  if (horiz) collide(lo-1, hi+1, c-1.5, c+1.5); else collide(c-1.5, c+1.5, lo-1, hi+1);
}

const labelTexCache = {};
function labelTexture(text, color){
  const key = color + '|' + text;
  if (labelTexCache[key]) return labelTexCache[key];
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 192;
  const cx = cv.getContext('2d');
  let size = 84; cx.font = '700 ' + size + 'px Archivo, system-ui, sans-serif';
  while (cx.measureText(text).width > 730 && size > 20){ size -= 4; cx.font = '700 ' + size + 'px Archivo, system-ui, sans-serif'; }
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  if (!/^rgba\(244/.test(color)){      /* cartellino bianco come quelli in 3D: il nome si legge anche sul parquet scuro */
    const w = Math.min(764, cx.measureText(text).width + size * .7), h = size * 1.5;
    cx.fillStyle = 'rgba(255,255,255,.9)'; cx.beginPath(); cx.roundRect((cv.width - w) / 2, (cv.height - h) / 2, w, h, size * .18); cx.fill();
  }
  cx.fillStyle = color; cx.fillText(text, cv.width/2, cv.height/2 + 4);
  const tx = new THREE.CanvasTexture(cv);
  tx.anisotropy = 8; tx.colorSpace = THREE.SRGBColorSpace;
  return (labelTexCache[key] = tx);
}
const labelWpx = l => l.w / 0.03;
function buildLabel(l){
  if (!l.text) return;
  const color = l.g ? 'rgba(244,246,248,.9)' : 'rgba(36,46,58,.92)';
  const wm = labelWpx(l) * S;
  const m = new THREE.MeshBasicMaterial({ map:labelTexture(l.g ? l.text : nomeScritta(l), color), transparent:true, depthWrite:false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wm, wm*0.25), m);
  mesh.rotation.set(-Math.PI/2, 0, 0);
  mesh.position.set(X(l.x), l.g ? 0.0 : 0.085, Z(l.y));
  mesh.userData.street = !!l.g;      /* le scritte della strada scendono al livello del suolo (contesto.js) */
  mesh.renderOrder = 2;
  labelsG.add(mesh);
}

function floorElev(px, py){
  let t = null;
  st.plan.floors.forEach(f => {
    if (pointInPoly(px, py, f.pts)){
      const m = FLOORS[f.m] || FLOORS.parquet, top = f.top !== undefined ? f.top : (m.top !== undefined ? m.top : .06);
      if (t === null || top > t) t = top;
    }
  });
  return t === null ? .06 : t;
}
/* Cappa sopra una base cucina o una penisola: la sua posizione lungo il mobile (metri, nel verso del mobile),
   così il piano cottura si mette sotto la cappa e il lavello dall'altra parte */
function hoodOver(f){
  const a = -f.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  let best;
  st.plan.furniture.forEach(h => {
    if (h.type !== 'cappa' && h.type !== 'cappaisola') return;
    const dx = X(h.x) - X(f.x), dz = Z(h.y) - Z(f.y), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < f.w / 2 && Math.abs(lz) < f.d / 2 + .5 && (best === undefined || Math.abs(lz) < best.z)) best = { x:lx, z:Math.abs(lz) };
  });
  return best ? best.x : undefined;
}
function buildFurn(f, noCollide){
  const d = FURN[f.type]; if (!d) return;
  if (!st.nascosti || !st.nascosti.has(f.id)){
    const g = new THREE.Group();
    d.draw(g, f.w, f.d, f.h, f.col || d.c, f.col2 || d.c2, Object.assign(furnOptions(f), d.hob ? { cappa:hoodOver(f) } : {}));
    separateFaces(g);
    g.position.set(X(f.x), floorElev(f.x, f.y) + (d.z || 0), Z(f.y));
    g.rotation.y = -f.rot * Math.PI / 180;
    furnG.add(g);
  }
  if (!noCollide && f.h >= 0.1 && !(d.z && d.z >= 0.9)){
    const th = f.rot * Math.PI / 180, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
    const hx = (f.w * c + f.d * s) / 2 / S, hy = (f.w * s + f.d * c) / 2 / S;
    collide(f.x - hx, f.x + hx, f.y - hy, f.y + hy, null, raggioArredo(f.type, f.h), f.h);
  }
}

function rebuild(){
  clearGroup(floorsG); clearGroup(wallsG); clearGroup(labelsG, true); clearGroup(furnG);
  colliders.length = 0; staticColliders.forEach(c => colliders.push(c));
  st.plan.floors.forEach(buildFloor);
  buildWalls();
  st.plan.columns.forEach(buildColumn);
  st.plan.rails.forEach(buildRail);
  st.plan.labels.forEach(buildLabel);
  st.plan.furniture.forEach(buildFurn);
  mergeStatic(MAING.f); mergeStatic(MAING.w); mergeDeep(MAING.u);     /* meno chiamate di disegno, stessa immagine */
  st.rev++; st.shadowDirty = true;     /* misure, luci di casa e ombre si aggiornano */
  rebuildSys();
  syncVariants();
}
/* Mentre trascini un arredo ricostruisco solo gli arredi (i muri fusi e i pavimenti restano come sono).
   Gli ostacoli per la passeggiata si aggiornano col rebuild completo, al rilascio.
   fermi: nessuno sta trascinando, quindi li fondo come fa rebuild (meno chiamate di disegno). */
function rebuildFurn(fermi){
  clearGroup(furnG);
  st.plan.furniture.forEach(f => buildFurn(f, true));
  if (fermi) mergeDeep(MAING.u);
  st.shadowDirty = true;
}
/* Costruisce la seconda versione nei gruppi del confronto, riusando le stesse funzioni */
function buildCmp(){
  clearGroup(CMPG.f); clearGroup(CMPG.w); clearGroup(CMPG.u);
  if (!st.cmpId) return;
  const keep = st.plan, nCol = colliders.length;
  try {
    st.plan = variantPlan(st.cmpId);
    floorsG = CMPG.f; wallsG = CMPG.w; furnG = CMPG.u;
    st.plan.floors.forEach(buildFloor); buildWalls(); st.plan.columns.forEach(buildColumn);
    st.plan.rails.forEach(buildRail); st.plan.furniture.forEach(buildFurn);
    mergeStatic(CMPG.f); mergeStatic(CMPG.w); mergeDeep(CMPG.u);
  } finally {
    st.plan = keep; floorsG = MAING.f; wallsG = MAING.w; furnG = MAING.u;
    colliders.length = nCol; st.shadowDirty = true;
  }
}

/* Elementi fissi: base, strada, scale */
/* lastra (o piano) con il buco del pozzo scala: in metri, il buco in px della piantina */
/* poligono in metri [[x,z],…] con il buco del pozzo, che deve starci dentro */
function holedShape(poly){
  const sh = new THREE.Shape();
  poly.forEach((p, i) => { if (i === 0) sh.moveTo(p[0], -p[1]); else sh.lineTo(p[0], -p[1]); });
  const hx0 = X(WELL.x0), hx1 = X(WELL.x1), hz0 = Z(WELL.y0), hz1 = Z(WELL.y1);
  const h = new THREE.Path();
  h.moveTo(hx0, -hz0); h.lineTo(hx0, -hz1); h.lineTo(hx1, -hz1); h.lineTo(hx1, -hz0); h.lineTo(hx0, -hz0);
  sh.holes.push(h);
  return sh;
}
const rectPoly = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
function holedSlab(poly, y0, y1, m){
  const g = new THREE.ExtrudeGeometry(holedShape(poly), { depth:y1 - y0, bevelEnabled:false }); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.y = y0; mesh.receiveShadow = true;
  return mesh;
}
function holedPlane(poly, y, m){
  const g = new THREE.ShapeGeometry(holedShape(poly)); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.receiveShadow = true;
  return mesh;
}
/* senza il quartiere intorno: un piano che non si vede e raccoglie solo l'ombra della casa */
const suolo = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity:.16, depthWrite:false }));
suolo.position.y = -.4; suolo.receiveShadow = true; staticG.add(suolo);
/* Scala condominiale: dal pianerottolo (al livello del pavimento di casa) scende nel pozzo accanto
   all’ascensore, gira con i gradini a ventaglio, corre lungo il muro ovest e rigira sotto il pianerottolo */
function stairStep(pts, y0, y1){
  const sh = new THREE.Shape();
  pts.forEach((p, i) => { const x = X(p[0]), y = -Z(p[1]); if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); });
  const g = new THREE.ExtrudeGeometry(sh, { depth:y1 - y0, bevelEnabled:false }); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, stairMat); m.position.y = y0; m.castShadow = m.receiveShadow = true;
  staticG.add(m);
}
/* spicchio di un angolo: dal perno P fra gli angoli a0 e a1 (gradi, 0 = est, 90 = sud), dentro il rettangolo r */
function winder(P, r, a0, a1, y0, y1){
  const hit = a => {
    const dx = Math.cos(a * Math.PI / 180), dy = Math.sin(a * Math.PI / 180);
    let t = Infinity;
    if (dx > 1e-6) t = Math.min(t, (r[1] - P[0]) / dx); if (dx < -1e-6) t = Math.min(t, (r[0] - P[0]) / dx);
    if (dy > 1e-6) t = Math.min(t, (r[3] - P[1]) / dy); if (dy < -1e-6) t = Math.min(t, (r[2] - P[1]) / dy);
    return [P[0] + dx * t, P[1] + dy * t];
  };
  const mid = [];
  [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].forEach(c => {
    let ang = Math.atan2(c[1] - P[1], c[0] - P[0]) * 180 / Math.PI; if (ang < a0 - 1e-6) ang += 360;
    if (ang > a0 + 1e-6 && ang < a1 - 1e-6) mid.push([c, ang]);
  });
  mid.sort((p, q) => p[1] - q[1]);
  stairStep([P, hit(a0), ...mid.map(p => p[0]), hit(a1)], y0, y1);
}
const wellMat = mat('#e6e2da'), railMat = mat('#4a5058', { roughness:.45, metalness:.3 });
(function stairs(){
  const W = WELL, rise = H / 18, bottom = -H, yS = 108, yN = 72;
  let k = 0;
  const top = () => -(++k) * rise;
  /* fondo e pareti del pozzo, fino al piano di sotto */
  box(W.x0, W.x1, W.y0, W.y1, bottom - 0.1, bottom, stairMat, staticG);
  box(W.x0 - 4, W.x0, W.y0 - 4, W.y1 + 4, bottom, 0, wellMat, staticG);
  box(W.x0, W.x1 + 4, W.y0 - 4, W.y0, bottom, 0, wellMat, staticG);
  box(W.x0, W.x1 + 4, W.y1, W.y1 + 4, bottom, 0, wellMat, staticG);
  box(W.x1, W.x1 + 4, yN, W.y1, bottom, 0, wellMat, staticG);        /* sotto il pianerottolo la scala prosegue */
  box(W.x1, W.x1 + 4, W.y0, yN, -0.3, 0, wellMat, staticG);
  /* primo ventaglio: si entra dal pianerottolo andando a ovest e si gira verso nord */
  for (let i = 0; i < 3; i++) winder([W.x1, yS], [W.x0, W.x1, yS, W.y1], 90 + i * 30, 120 + i * 30, bottom, top());
  /* rampa dritta lungo il muro ovest */
  const tr = (yS - yN) / 4;
  for (let i = 0; i < 4; i++) box(W.x0, W.x1, yS - (i + 1) * tr, yS - i * tr, bottom, top(), stairMat, staticG);
  /* secondo ventaglio: si gira verso est, sotto il pianerottolo */
  for (let i = 0; i < 3; i++) winder([W.x1, yN], [W.x0, W.x1, W.y0, yN], 180 + i * 30, 210 + i * 30, bottom, top());
  for (let i = 0; i < 2; i++) box(W.x1 + 4, W.x1 + 30, W.y0, yN, bottom, top(), stairMat, staticG);
  /* ringhiera sul bordo del pozzo, lato pianerottolo (si lascia libero l’imbocco della scala) */
  const rail = (x0, x1, y0, y1) => {
    box(x0, x1, y0, y1, 0.96, 1.0, railMat, staticG);
    const horiz = (x1 - x0) > (y1 - y0), len = horiz ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(len / 3.2));
    for (let i = 0; i <= n; i++){
      const q = (horiz ? x0 : y0) + i * len / n;
      if (horiz) box(q - 0.3, q + 0.3, y0, y1, 0, 0.96, railMat, staticG, false);
      else box(x0, x1, q - 0.3, q + 0.3, 0, 0.96, railMat, staticG, false);
    }
  };
  rail(W.x1 + 1, W.x1 + 2.2, W.y0, yS);
  collide(W.x0, W.x1 + 2.2, W.y0, yS, staticColliders);
})();
suolo.userData.keep = true;     /* si accendono e spengono col contesto */
mergeStatic(staticG);

export { buildCmp, clearGroup, colliders, floorElev, holedPlane, holedSlab, labelTexture, labelWpx, rebuild, rebuildFurn, suolo };
