import * as THREE from 'three';
import { GLOW, ceilH, fbox, fcyl, fm, gbox, gm, rod, shade } from './furniture.js';
import { ora } from './luci.js';
import { legnoMat } from './materials.js';

/* Arredi disegnati per la versione arredata: zona giorno, notte e lampade.
   Quasi tutto nasce da un contorno in pianta (x, z) con gli angoli tondi, portato in altezza con un profilo (giro):
   così divani, panche e madie hanno curve vere e pochi triangoli. */

/* ---- forme ---- */
/* contorno da un poligono: ogni vertice è [x, z, raggio] */
function contorno(V, seg = 6){
  const P = [];
  V.forEach((v, i) => {
    const a = V[(i + V.length - 1) % V.length], b = V[(i + 1) % V.length];
    let ax = a[0] - v[0], az = a[1] - v[1], bx = b[0] - v[0], bz = b[1] - v[1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); ax /= la; az /= la; bx /= lb; bz /= lb;
    const mezzo = Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz))) / 2, r = Math.min(v[2] || 0, Math.min(la, lb) * Math.tan(mezzo) * .499);
    if (r < .001){ P.push([v[0], v[1]]); return; }
    /* centro dell'arco sulla bisettrice, poi dal primo al secondo punto di tangenza */
    const t = r / Math.tan(mezzo), k = r / Math.sin(mezzo), mx = ax + bx, mz = az + bz, lm = Math.hypot(mx, mz), cx = v[0] + mx / lm * k, cz = v[1] + mz / lm * k;
    const p = Math.atan2(v[1] + az * t - cz, v[0] + ax * t - cx); let d = Math.atan2(v[1] + bz * t - cz, v[0] + bx * t - cx) - p;
    if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    const n = Math.max(2, Math.round(Math.abs(d) / (Math.PI / 2) * seg));
    for (let q = 0; q <= n; q++) P.push([cx + Math.cos(p + d * q / n) * r, cz + Math.sin(p + d * q / n) * r]);
  });
  return P;
}
/* pillola in pianta: estremità a semicerchio */
const pillola = (w, d, seg = 10) => { const r = Math.min(w, d) / 2 - .0005; return contorno([[-w/2,-d/2,r],[w/2,-d/2,r],[w/2,d/2,r],[-w/2,d/2,r]], seg); };
const ellisse = (a, b, n = 40) => Array.from({ length:n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * a, Math.sin(i / n * 2 * Math.PI) * b]);
const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/* profilo con gli spigoli tondi: [rientro, quota] dal basso in alto */
function stondo(y0, y1, r0, r1, n = 3){
  const p = []; for (let i = 0; i <= n; i++){ const a = i / n * Math.PI / 2; p.push([r0 * (1 - Math.sin(a)), y0 + r0 * (1 - Math.cos(a))]); }
  for (let i = 0; i <= n; i++){ const a = i / n * Math.PI / 2; p.push([r1 * (1 - Math.cos(a)), y1 - r1 * (1 - Math.sin(a))]); }
  return p;
}
/* solido dal contorno P e dal profilo; un punto [x, z, 1] tiene lo spigolo vivo (le gole fra i cannelli).
   alt(x, z, y): quota che cambia da punto a punto; nastro: per una fascia curva, il coperchio unisce i punti i e nastro-i; bomba: cuscino gonfio al centro; anello: profilo chiuso, senza coperchi */
/** @param {number[][]} P @param {number[][]} prof @param {{ alt?: (x:number, z:number, y:number) => number, bomba?: number, anello?: boolean, nastro?: number }} [o] */
function giro(P, prof, o = {}){
  let nastro = o.nastro; if (area(P) < 0){ P = P.slice().reverse(); if (nastro) nastro = 2 * (P.length - 1) - nastro; }
  const n = P.length, dir = [], pos = [], idx = [], prima = [], dopo = []; let nc = 0;
  for (let i = 0; i < n; i++){
    const a = P[(i + n - 1) % n], p = P[i], b = P[(i + 1) % n];
    let x1 = p[1] - a[1], z1 = a[0] - p[0], x2 = b[1] - p[1], z2 = p[0] - b[0];
    const l1 = Math.hypot(x1, z1) || 1, l2 = Math.hypot(x2, z2) || 1; x1 /= l1; z1 /= l1; x2 /= l2; z2 /= l2;
    const k = 1 / Math.max(.5, 1 + x1 * x2 + z1 * z2); dir.push([(x1 + x2) * k, (z1 + z2) * k]);
    prima.push(nc++); dopo.push(p[2] ? nc++ : nc - 1);
  }
  const alt = o.alt || ((x, z, y) => y);
  prof.forEach(q => { for (let i = 0; i < n; i++){ const x = P[i][0] - dir[i][0] * q[0], z = P[i][1] - dir[i][1] * q[0], y = alt(x, z, q[1]); pos.push(x, y, z); if (P[i][2]) pos.push(x, y, z); } });
  const m = prof.length;
  for (let k = 0; k < (o.anello ? m : m - 1); k++) for (let i = 0; i < n; i++){
    const j = (i + 1) % n, a = k * nc + dopo[i], b = k * nc + prima[j], c = (k + 1) % m * nc + dopo[i], d = (k + 1) % m * nc + prima[j]; idx.push(a, c, b, b, c, d); }
  if (!o.anello) [0, m - 1].forEach(k => {
    const giu = k === 0, at = i => k * nc + prima[i], Q = P.map((p, i) => new THREE.Vector2(pos[at(i) * 3], pos[at(i) * 3 + 2]));
    if (o.bomba && !giu){
      /* anelli via via più stretti verso il centro, sempre più alti */
      let cx = 0, cz = 0; Q.forEach(q => { cx += q.x / n; cz += q.y / n; }); const y = prof[k][1]; let era = at;
      [.82, .5].forEach(s => { const b0 = pos.length / 3; Q.forEach(q => pos.push(cx + (q.x - cx) * s, y + o.bomba * (1 - s * s), cz + (q.y - cz) * s));
        for (let i = 0; i < n; i++){ const j = (i + 1) % n; idx.push(era(i), b0 + i, era(j), era(j), b0 + i, b0 + j); } era = i => b0 + i; });
      const c = pos.length / 3; pos.push(cx, y + o.bomba, cz); for (let i = 0; i < n; i++) idx.push(era(i), c, era((i + 1) % n)); return;
    }
    let tri = [];
    if (nastro) for (let i = 0, a = (nastro + 1) / 2; i < n / 2 - 1; i++, a++){ const v = q => (q % n + n) % n, b = nastro - a; tri.push([v(a), v(a + 1), v(b)], [v(b), v(a + 1), v(b - 1)]); }
    else tri = THREE.ShapeUtils.triangulateShape(Q, []);
    tri.forEach(t => { const [a, b, c] = t, s = (Q[b].x - Q[a].x) * (Q[c].y - Q[a].y) - (Q[c].x - Q[a].x) * (Q[b].y - Q[a].y);
      if ((s > 0) === giu) idx.push(at(a), at(b), at(c)); else idx.push(at(a), at(c), at(b)); });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  /* normali pesate sulle facce intere: con quelle di three le due metà di ogni faccia pesano diverso e le coste alte e strette si torcono */
  const N = new Float32Array(pos.length), A = new THREE.Vector3(), B = new THREE.Vector3(), quad = (o.anello ? m : m - 1) * n * 6;
  const croce = (a, b, c, d, v) => { A.set(pos[b*3] - pos[a*3], pos[b*3+1] - pos[a*3+1], pos[b*3+2] - pos[a*3+2]); B.set(pos[d*3] - pos[c*3], pos[d*3+1] - pos[c*3+1], pos[d*3+2] - pos[c*3+2]); A.cross(B); v.forEach(q => { N[q*3] += A.x; N[q*3+1] += A.y; N[q*3+2] += A.z; }); };
  for (let i = 0; i < quad; i += 6){ const a = idx[i], c = idx[i+1], b = idx[i+2], d = idx[i+5]; croce(b, c, a, d, [a, b, c, d]); }
  for (let i = quad; i < idx.length; i += 3) croce(idx[i], idx[i+1], idx[i], idx[i+2], [idx[i], idx[i+1], idx[i+2]]);
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.normalizeNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
/* venatura: UV in metri faccia per faccia, in verticale sui fianchi; lungo: sul piano corre per la larghezza */
function venato(geo, lungo){
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, uv = g.attributes.uv, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); if (g !== geo) geo.dispose();
  for (let i = 0; i < p.count; i += 3){
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z);
    for (let k = i; k < i + 3; k++){ const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k);
      if (y >= x && y >= z) uv.setXY(k, lungo ? Z : X, lungo ? X : Z); else if (lungo) uv.setXY(k, Y, x > z ? Z : X); else uv.setXY(k, x > z ? Z : X, Y); }
  }
  return g;
}
/* cuscino sciolto: gonfio al centro, sottile sul bordo, con le punte un po' in fuori */
function guanciale(w, h, t, n = 10){
  const pos = [], idx = [];
  [1, -1].forEach((s, f) => {
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++){ const u = Math.sin((i / n - .5) * Math.PI), v = Math.sin((j / n - .5) * Math.PI);
      pos.push(w / 2 * u * (1 - .07 * (1 - v * v)), h / 2 * v * (1 - .07 * (1 - u * u)), s * t / 2 * Math.pow((1 - u * u) * (1 - v * v), .4)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const a = f * (n + 1) * (n + 1) + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if (s > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
/* contorno a cannelli: n mezzi tondi profondi a sul davanti di un pannello w × d (retro piano a -d/2) */
function cannelli(w, d, n, a, m = 6){
  const P = [[-w/2,-d/2],[w/2,-d/2]], q = w / n;
  for (let k = n - 1; k >= 0; k--) for (let i = k === n - 1 ? 0 : 1; i <= m; i++){ const t = 1 - i / m * 2, f = d/2 - a + a * Math.sqrt(1 - t * t * .97);
    P.push(i === m && k > 0 ? [-w/2 + q * k, f, 1] : [-w/2 + q * (k + .5 + t / 2), f]); }
  return P;
}
/* bordo cannettato lungo un contorno: mezzi tondi larghi circa passo, con la gola viva in mezzo */
function cannette(P, passo, a){
  if (area(P) < 0) P = P.slice().reverse();
  const n = P.length, L = [0]; for (let i = 0; i < n; i++){ const p = P[i], q = P[(i + 1) % n]; L.push(L[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const m = Math.round(L[n] / passo), out = []; let s = 0;
  for (let k = 0; k < m * 4; k++){ const l = k / (m * 4) * L[n]; while (s < n - 1 && L[s + 1] <= l) s++;
    const p = P[s], q = P[(s + 1) % n], e = L[s + 1] - L[s] || 1, t = (l - L[s]) / e, r = [a, a * .3, 0, a * .3][k % 4], nx = (q[1] - p[1]) / e, nz = (p[0] - q[0]) / e;
    const x = p[0] + (q[0] - p[0]) * t - nx * r, z = p[1] + (q[1] - p[1]) * t - nz * r; out.push(k % 4 ? [x, z] : [x, z, 1]); }
  return out;
}

/* ---- materiali ---- */
/** @type {any} */
const TELA = { roughness:.95 };
/* tessuto come quello di furniture.js: la trama la mette prestazioni.js */
const tessuto = c => { const m = fm(c, TELA); m.userData.pbr = { key:'tessuto', o:{ rilievo:.9, ruvido:1 } }; return m; };
function pezzo(g, geo, m, x = 0, y = 0, z = 0){
  const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); return q;
}
const ESS = { n:'Finitura', v:[['fume','Rovere fumé'],['sbianc','Rovere sbiancato'],['lacc','Laccato (colore scelto)']] };
let sbiancato = null;
function essenza(k, C){
  if (k === 'lacc') return fm(C, { roughness:.5 });
  if (k !== 'sbianc') return legnoMat('fume');
  if (!sbiancato){ sbiancato = legnoMat('rovere').clone(); sbiancato.color.set('#d9ccb4'); sbiancato.roughness = .6; }      /* stessa venatura, un'altra tinta */
  return sbiancato;
}
const NERO = '#23221f', LUCE = ['#fff3dc', '#ffd9a0'];

/* alone di luce sul muro: si somma a quello che c'è dietro, forte vicino alla coppa e sfumato a zero ai bordi. Di giorno è spento */
/* nero e metallico: così non prende né luce né riflessi, resta solo il bagliore */
let aloneM = null;
function aloneMat(){
  if (aloneM) return aloneM;
  const L = 48, A = 72, px = new Uint8Array(L * A * 4);
  for (let j = 0; j < A; j++) for (let i = 0; i < L; i++){
    const u = (i + .5) / L * 2 - 1, v = (j + .5) / A, su = v - .31;      /* .31: l'altezza della bocca della coppa nel piano */
    /* un ventaglio verso l'alto e un chiarore più debole sotto */
    const largo = su > 0 ? .32 + su * .75 : .32, cade = su > 0 ? Math.exp(-su * 3.4) : Math.exp(su * 8), bordo = Math.min(1, (1 - Math.abs(u)) * 3) * Math.min(1, v * 7) * Math.min(1, (1 - v) * 3.5);
    const q = Math.exp(-(u * u) / (largo * largo) * 1.1) * cade * bordo, k = (j * L + i) * 4; px[k] = px[k+1] = px[k+2] = Math.round(255 * q); px[k+3] = 255;
  }
  const t = new THREE.DataTexture(px, L, A); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  aloneM = new THREE.MeshStandardMaterial({ color:'#000000', roughness:1, metalness:1, envMapIntensity:0, emissive:'#ffbd80', emissiveIntensity:.07, alphaMap:t, transparent:true, depthWrite:false,
    blending:THREE.CustomBlending, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor });
  aloneM.userData.glow = { base:.07, night:true, cl:'amb' }; GLOW.push(aloneM); return aloneM;
}

/* qualche libro e oggetto in un vano largo w e alto h; s decide quale composizione */
const LIBRI = ['#e6dfd0','#cbbfab','#efe9dc','#b7bcab','#d8cebd','#8f9583'];
function vano(g, x, y, z, w, h, d, s){
  const tipo = s % 6;
  if (tipo === 0 || tipo === 3){      /* fila corta di libri, appoggiata a un lato */
    const n = 5 + s % 3, v = tipo ? 1 : -1; let l = w/2 - .03;
    for (let i = 0; i < n; i++){ const b = .024 + (i * 7 + s) % 5 * .005, a = Math.min(h - .07, .19 + (i * 5 + s) % 4 * .016); fbox(g, b - .004, a, d * (.6 + (i + s) % 3 * .04), x + v * (l - b/2), y, z, LIBRI[(i * 2 + s) % 6], { roughness:.85 }); l -= b; }
  } else if (tipo === 1){      /* vaso panciuto */
    const a = Math.min(.17 + s % 4 * .03, h * .7), P = [[.03,0],[.06,.03],[.082,.3],[.07,.6],[.032,.82],[.03,.92],[.038,1]].map(p => new THREE.Vector2(p[0], p[1] * a));
    const q = pezzo(g, new THREE.LatheGeometry(new THREE.SplineCurve(P).getPoints(12), 18), fm('#e2d8c6', { roughness:.85, side:THREE.DoubleSide }), x - w * .12, y, z); q.receiveShadow = false;
  } else if (tipo === 4){      /* libri in piano con una ciotola sopra */
    let a = y; for (let i = 0; i < 3; i++){ const b = .024 + (i + s) % 2 * .008; fbox(g, .25 - i * .02, b - .004, d * .62, x + w * .1 + i * .006, a, z, LIBRI[(i + s) % 6], { roughness:.85 }); a += b; }
    pezzo(g, new THREE.LatheGeometry([[0,.004],[.03,0],[.06,.02],[.075,.05],[.068,.05],[.05,.022],[0,.012]].map(p => new THREE.Vector2(p[0], p[1])), 18), fm(NERO, { roughness:.6 }), x + w * .1, a, z);
  } else if (tipo === 5) fbox(g, w * .42, Math.min(.24, h * .66), .018, x + w * .08, y, z - d * .22, NERO), fbox(g, w * .42 - .03, Math.min(.24, h * .66) - .03, .006, x + w * .08, y + .015, z - d * .22 + .011, '#efe8dc');
  /* tipo 2: vuoto, per respirare */
}

export { cannelli, cannette, contorno, ellisse, essenza, ESS, giro, guanciale, pezzo, pillola, stondo, tessuto, vano, venato };
export const ARREDI_CASA = {
  divanomorbido:{ n:'Divano morbido con chaise', cat:'Divani e sedute', w:2.7, d:1.5, h:.78, c:'#d9cfbf', n1:'tessuto', c2:'#9a9f8b', n2:'cuscini', draw:(g,W,D,H,C,C2) => {
    /* chaise a sinistra. Schienale in un pezzo solo che gira l'angolo, bracciolo basso a destra, base arretrata */
    const P = Math.min(.95, D), cw = Math.min(.95, W * .42), x0 = -W/2, z0 = -D/2, zp = z0 + P, sp = .24, k = H / .78, ys = .42 * k, xs = x0 + cw, m = tessuto(C), chaise = D - P > .1;
    const L = (e, r) => contorno(chaise ? [[x0+e,z0+e,r],[W/2-e,z0+e,r],[W/2-e,zp-e,r],[xs-e,zp-e,.06],[xs-e,D/2-e,r],[x0+e,D/2-e,r]] : [[x0+e,z0+e,r],[W/2-e,z0+e,r],[W/2-e,zp-e,r],[x0+e,zp-e,r]]);
    pezzo(g, giro(L(.08,.18), [[0,0],[0,.115*k]]), fm('#2e2a25'));
    pezzo(g, giro(L(.012,.24), stondo(.1*k,.27*k,.03,.02,2)), m);
    /* sedute: la chaise lunga e il cuscino grande, con la fuga in mezzo */
    const t = stondo(.255*k,ys-.012,.03,.055,3);
    pezzo(g, giro(contorno([[x0+sp-.03,z0+sp-.03,.06],[xs-.004,z0+sp-.03,.06],[xs-.004,D/2,chaise ? .25 : .2],[x0+(chaise ? .002 : sp-.03),D/2,.25],...(chaise ? [[x0+.002,zp-.02,.06],[x0+sp-.03,zp-.02,.05]] : [])]), t), m);
    pezzo(g, giro(contorno([[xs+.004,z0+sp-.03,.06],[W/2-.17,z0+sp-.03,.06],[W/2-.17,zp,.08],[xs+.004,zp,.08]]), t, { bomba:.018 }), m);
    /* schienale a L e bracciolo */
    pezzo(g, giro(contorno([[W/2,z0,.12],[x0,z0,.25],[x0,zp,.115],[x0+sp,zp,.115],[x0+sp,z0+sp,.09],[W/2,z0+sp,.115]], 6), stondo(.1*k,H,.03,.08,4)), m);
    pezzo(g, giro(contorno([[W/2-.2,z0+sp-.06,.08],[W/2,z0+sp-.06,.08],[W/2,zp,.1],[W/2-.2,zp,.1]], 6), stondo(.1*k,.58*k,.03,.075,4)), m);
    /* tre cuscini sciolti */
    const a = H - ys + .005, metti = (w, x, z, c, ry) => { const q = pezzo(g, guanciale(w, a, .17), tessuto(c), x, ys + a/2 - .008, z); q.rotation.set(-.16, ry, 0, 'YXZ'); };
    metti(.52, x0 + sp + .34, z0 + sp + .1, C2, .1); metti(.48, W/2 - .5, z0 + sp + .1, C2, -.12); metti(.44, W/2 - .72, z0 + sp + .2, shade(C,1.35), -.05); } },

  poltronaguscio:{ n:'Poltrona a guscio girevole', cat:'Divani e sedute', w:.8, d:.8, h:.74, c:'#7f856f', n1:'tessuto', c2:'#23221f', n2:'base', draw:(g,W,D,H,C,C2) => {
    /* il guscio abbraccia la seduta e scende verso il davanti; sotto un disco su cui gira */
    const s = .12, A = Math.PI * .74, R = W/2, sz = D / W, m = tessuto(C), P = [];
    const arco = (r, a, b, n) => { for (let i = 0; i <= n; i++){ const t = a + (b - a) * i / n; P.push([Math.sin(t) * r, -Math.cos(t) * r * sz]); } };
    const capo = v => { const cx = Math.sin(v * A) * (R - s/2), cz = -Math.cos(v * A) * (R - s/2) * sz; for (let i = 1; i < 7; i++){ const t = v * A + (v > 0 ? 0 : Math.PI) + i / 7 * Math.PI; P.push([cx + Math.sin(t) * s/2, cz - Math.cos(t) * s/2 * sz]); } };
    arco(R, -A, A, 40); capo(1); arco(R - s, A, -A, 40); capo(-1);
    const y0 = .1, giu = H * .74;
    pezzo(g, giro(P, stondo(y0,H,.025,.052,4), { nastro:87, alt:(x, z, y) => { const c = Math.max(0, Math.min(1, (z / (D/2) + .35) / 1.0)), top = H - (H - giu) * c * c * (3 - 2 * c); return y0 + (y - y0) * (top - y0) / (H - y0); } }), m);
    /* scocca sotto e cuscino tondo, bombato, che arriva quasi al filo davanti */
    const q = (a, b, dv) => Array.from({ length:36 }, (_, i) => { const t = i / 36 * 2 * Math.PI, z = Math.sin(t); return [Math.cos(t) * a, z * (z > 0 ? dv : b)]; });
    pezzo(g, giro(q(R - .05, D/2 - .05, D/2 - .03), stondo(y0+.008,.27,.03,.02,2)), m);
    pezzo(g, giro(q(R - s + .012, D/2 - s + .012, D/2 - .012), stondo(.262,.405,.035,.055,3), { bomba:.02 }), tessuto(shade(C,1.1)));
    const n = { roughness:.45, metalness:.3 }; fcyl(g, Math.min(.25, R - .1), .03, 0, 0, 0, C2, n); fcyl(g, .06, .09, 0, .025, 0, C2, n); } },

  pancamuro:{ n:'Panca imbottita da muro', cat:'Divani e sedute', w:1.8, d:.55, h:.88, c:'#cbbfab', n1:'tessuto', c2:'#5a4032', n2:'contenitore', draw:(g,W,D,H,C,C2) => {
    /* fianchi squadrati: due moduli si accostano ad angolo */
    const m = tessuto(C), n = Math.max(1, Math.round(W / .62)), w = W / n, legno = { roughness:.55 };
    fbox(g, W - .004, .12, D - .1, 0, 0, -.05, '#23201d'); fbox(g, W, .2, D - .045, 0, .12, -.0225, shade(C2,.55), legno);
    for (let k = 0; k < n; k++) fbox(g, w - .006, .182, .02, -W/2 + w * (k + .5), .128, D/2 - .032, C2, legno);
    const c = Math.max(1, Math.round(W / 1)), cw = W / c;
    for (let k = 0; k < c; k++) pezzo(g, giro(contorno([[-cw/2+.002,-D/2+.06,.045],[cw/2-.002,-D/2+.06,.045],[cw/2-.002,D/2,.045],[-cw/2+.002,D/2,.045]], 3), stondo(.323,.45,.02,.04,3), { bomba:.01 }), m, -W/2 + cw * (k + .5));
    pezzo(g, giro(cannelli(W, .12, Math.max(2, Math.round(W / .12)), .035), stondo(.33,H,.004,.03,3)), m, 0, 0, -D/2 + .06); } },

  tavolopiede:{ n:'Tavolo a pillola su due piedi', cat:'Tavoli e scrivanie', w:1.75, d:.95, h:.75, c:'#ece5d9', n1:'laccato', opts:{ ess:ESS }, draw:(g,W,D,H,C,C2,o) => {
    const m = essenza(o.ess, C), r = Math.min(.16, D * .2), x = Math.max(0, Math.min(W * .257, W/2 - r - .12));
    /* il bordo si assottiglia verso sotto, così il piano sembra leggero */
    pezzo(g, venato(giro(pillola(W, D, 14), [[.03,H-.035],[.004,H-.014],[0,H-.009],[.0015,H-.003],[.006,H]]), true), m);
    (x < r + .05 ? [0] : [-1, 1]).forEach(s => { pezzo(g, venato(giro(cannette(ellisse(r, r, 48), .042, .009), [[0,.012],[0,H-.033]])), m, s * x); fcyl(g, r - .015, .014, s * x, 0, 0, NERO); }); } },

  libreriapro:{ n:'Libreria a tutta altezza', cat:'Armadi e contenitori', w:2, d:.35, h:2.6, c:'#ece5d9', n1:'laccato', c2:'#b7bcab', n2:'fondo', opts:{ ess:ESS }, draw:(g,W,D,H,C,C2,o) => {
    const m = essenza(o.ess, C), t = .024, n = Math.max(1, Math.round(W / .68)), p = (W - t) / n, w = p - t, hb = Math.min(.75, H * .4), liv = Math.max(1, Math.round((H - hb - t) / .37)), dy = (H - t - hb) / liv, ad = n > 2 ? 1 : n - 1;
    /* sotto: zoccolo, cassa e due ante lisce per campata, con la gola scura sotto il piano */
    fbox(g, W - .01, .06, D - .05, 0, 0, -.025, NERO); [-1, 1].forEach(s => fbox(g, t, hb - .09, D - .024, s * (W/2 - t/2), .06, -.012, m)); fbox(g, W - 2*t + .004, hb - .09, D - .028, 0, .06, -.012, o.ess === 'lacc' ? shade(C,.6) : '#2f2620');
    for (let k = 0; k < n * 2; k++) fbox(g, W / n / 2 - .005, hb - .113, .02, -W/2 + W / n / 2 * (k + .5), .065, D/2 - .011, m);
    fbox(g, W, .03, D, 0, hb - .03, 0, m, { lungo:true });
    /* sopra: fondo colorato, fianchi, ripiani */
    fbox(g, W - .01, H - hb - .01, .01, 0, hb, -D/2 + .006, C2, { roughness:.85 });
    for (let k = 0; k <= n; k++) fbox(g, t, H - hb, D - .012, -W/2 + t/2 + k * p, hb, -.004, m);
    fbox(g, W, t, D, 0, H - t, 0, m, { lungo:true });
    for (let k = 0; k < n; k++){ const x = -W/2 + t + w/2 + k * p;
      for (let q = 1; q < liv; q++){
        if (k === ad && q === liv - 1 && liv > 2) continue;      /* la campata con l'arco ha in alto un vano doppio */
        fbox(g, w, t, D - .035, x, hb + q * dy - t, -.01, m, { lungo:true });
        if (q === liv - 1 || q === liv - 3) gbox(g, w - .06, .006, .014, x, hb + q * dy - t - .007, D/2 - .06, gm(LUCE[0], LUCE[1], .9, true));
      }
      const arco = k === ad && liv > 2;
      for (let q = 0; q < (arco ? liv - 2 : liv); q++) vano(g, x, hb + q * dy, -.01, w, dy - t, D, k * 5 + q * 7 + 1);
      if (arco){
        const r = w/2 - .012, h = r + .05, s = new THREE.Shape(); s.moveTo(-w/2, 0); s.lineTo(-r, 0); s.absarc(0, 0, r, Math.PI, 0, true); s.lineTo(w/2, 0); s.lineTo(w/2, h); s.lineTo(-w/2, h);
        pezzo(g, venato(new THREE.ExtrudeGeometry(s, { depth:.02, bevelEnabled:false, curveSegments:20 })), m, x, H - t - h, D/2 - .034);
        /* un vaso alto con due rami secchi */
        const y = hb + (liv - 2) * dy, P = [[.035,0],[.06,.02],[.085,.12],[.07,.23],[.03,.3],[.026,.34],[.034,.36]].map(v => new THREE.Vector2(v[0], v[1]));
        pezzo(g, new THREE.LatheGeometry(new THREE.SplineCurve(P).getPoints(14), 20), fm('#efe8dc', { roughness:.85, side:THREE.DoubleSide }), x, y, 0);
      }
    } } },

  testata:{ n:'Testata imbottita a cannelli', cat:'Letti', w:2.9, d:.08, h:1.15, c:'#d9cfbf', n1:'tessuto', draw:(g,W,D,H,C) => {
    /* angoli alti tondi: la cima dei cannelli segue la curva */
    const r = Math.min(.2, W/4, H/2), cima = x => { const e = Math.abs(x) - (W/2 - r); return e > 0 ? H - r + Math.sqrt(Math.max(0, r * r - e * e)) : H; };
    const n = Math.max(2, Math.round(W / .14)), P = cannelli(W, D, n, D * .45), Q = [];
    /* sul retro servono punti anche lungo la curva dell'angolo */
    for (let i = 0; i <= 8; i++) Q.push([-W/2 + r * (1 - Math.cos(i / 8 * Math.PI / 2)), -D/2]); for (let i = 8; i >= 0; i--) Q.push([W/2 - r * (1 - Math.cos(i / 8 * Math.PI / 2)), -D/2]);
    pezzo(g, giro([...Q, ...P.slice(2)], stondo(0,H,.004,D*.32,3), { alt:(x, z, y) => y * cima(x) / H }), tessuto(C)); } },

  specchioarco:{ n:'Specchio ad arco', cat:'Decorazioni e tessili', w:.7, d:.04, h:1.3, z:.95, c:'#b08d57', n1:'cornice', draw:(g,W,D,H,C) => {
    /* contorno disegnato in piano e poi alzato: z del contorno = altezza */
    const r = Math.min(W/2, H - .05) - .0005, su = q => { q.rotateX(Math.PI/2); return q; }, P = contorno([[-W/2,0,.004],[-W/2,-H,r],[W/2,-H,r],[W/2,0,.004]], 16);
    pezzo(g, su(giro(P, [[.015,-D/2],[.0015,-D/2],[0,-D/2+.002],[0,D/2-.002],[.0015,D/2],[.0135,D/2],[.015,D/2-.002]], { anello:true })), fm(C, { metalness:.65, roughness:.35 }));
    /* lastra piana davvero: con il bordo smussato il riflesso si spezzava lungo la cornice */
    const e = 1 - .026 / W, q = new THREE.ShapeGeometry(new THREE.Shape(P.map(v => new THREE.Vector2(v[0] * e, .013 - v[1] * (1 - .026 / H)))));
    pezzo(g, q, fm('#c9cdc6', { metalness:.55, roughness:.12, envMapIntensity:.45 }), 0, 0, D/2 - .012).castShadow = false; } },

  madiacurva:{ n:'Madia curva cannettata', cat:'Armadi e contenitori', w:1.6, d:.4, h:.8, c:'#ece5d9', n1:'laccato', opts:{ ess:ESS }, draw:(g,W,D,H,C,C2,o) => {
    const m = essenza(o.ess, C), P = pillola(W, D, 14);
    pezzo(g, giro(pillola(W - .1, D - .1, 8), [[0,0],[0,.09]]), fm(NERO));
    pezzo(g, venato(giro(cannette(pillola(W - .02, D - .02, 14), .03, .008), [[0,.08],[0,H-.028]])), m);
    /* un filo scuro stacca il piano dal cannettato */
    pezzo(g, giro(P, [[.026,H-.03],[.026,H-.02]]), fm(NERO));
    pezzo(g, venato(giro(P, [[.003,H-.022],[0,H-.019],[0,H-.003],[.003,H]]), true), m); } },

  /* ---- lampade ---- */
  cupola:{ n:'Cupola sul tavolo', cat:'Illuminazione', w:1.2, d:.6, h:.32, z:1.55, c:'#efe8da', draw:(g,W,D,H,C) => {
    /* mezzo guscio di gesso aperto sotto; dentro è caldo e un disco nasconde la lampadina */
    const cup = k => new THREE.SphereGeometry(1, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(W/2 * k, H * k, D/2 * k), e = gm(LUCE[0], LUCE[1], .9, true);
    pezzo(g, cup(1), fm(C, { roughness:.9 })); const i = pezzo(g, cup(.965), e); i.castShadow = false;
    pezzo(g, giro(ellisse(W/2, D/2, 48), Array.from({ length:8 }, (_, k) => [.008 + Math.cos(k / 8 * 2 * Math.PI) * .008, Math.sin(k / 8 * 2 * Math.PI) * .006 + .006]), { anello:true }), fm(C, { roughness:.9 }));
    const q = pezzo(g, giro(ellisse(W * .3, D * .3, 32), [[0,.05],[0,.058]]), e); q.castShadow = false;
    const t = ceilH() - 1.55; [-1, 1].forEach(s => rod(g, .003, [s*W/4,H*.86,0], [s*W/4,t-.015,0], NERO)); fbox(g, W * .417 + .1, .02, .08, 0, t - .02, 0, C); } },

  disco:{ n:'Disco a soffitto', cat:'Illuminazione', w:.6, d:.6, h:.14, z:2.86, c:'#efe8da', draw:(g,W,D,H,C) => {
    /* il corpo contro il soffitto resta in ombra, sotto il disco di luce */
    const k = H / .14, a = pezzo(g, giro(ellisse(W * .35, D * .35, 18), [[0,.05*k],[0,H]]), fm(C, { roughness:.9 })), b = pezzo(g, giro(ellisse(W/2, D/2, 30), stondo(0,.055*k,.014,.006,1)), gm(C, '#ffdcaa', .8, true));
    a.castShadow = b.castShadow = false; } },

  conchiglia:{ n:'Applique a conchiglia', cat:'Illuminazione', w:.26, d:.11, h:.16, z:1.7, c:'#efe8da', draw:(g,W,D,H,C) => {
    /* mezza coppa di gesso con le coste appena segnate, aperta in alto */
    const coppa = (k, y0, m, su, giri, onda) => { const P = []; for (let i = 0; i <= su; i++){ const a = i / su * Math.PI / 2; P.push(new THREE.Vector2(Math.max(.02, Math.sin(a)), 1 - Math.cos(a))); }
      const q = new THREE.LatheGeometry(P, giri, -Math.PI/2, Math.PI), p = q.attributes.position;
      for (let i = 0; i < p.count; i++){ const x = p.getX(i), z = p.getZ(i), f = 1 - onda * p.getY(i) * (.5 - .5 * Math.cos(Math.atan2(x, z) * 18)); p.setXYZ(i, x * f * W/2 * k, y0 + p.getY(i) * (H - y0), z * f * (D - .006) * k); }
      q.computeVertexNormals(); return pezzo(g, q, m, 0, 0, -D/2 + .004); };
    coppa(1, 0, fm(C, { roughness:.9, side:THREE.DoubleSide }), 5, 36, .05); coppa(.93, .014, gm(LUCE[0], LUCE[1], 1.4, true), 4, 14, 0).castShadow = false;
    fbox(g, W * .94, .012, .004, 0, H - .014, -D/2 + .002, C);
    /* l'alone è più grande della lampada ma non conta come ingombro: né per il tocco (usa w, d, h) né nella miniatura (la sua scatola la dichiaro piccola) */
    if (ora.tono || !ora.forza) return;
    const q = new THREE.PlaneGeometry(.9, 1.3); q.computeBoundingSphere(); q.boundingBox = new THREE.Box3(new THREE.Vector3(-W/2, -.25 - H/2, 0), new THREE.Vector3(W/2, -.25 + H/2, 0));
    const a = new THREE.Mesh(q, aloneMat()); a.position.set(0, H/2 + .25, -D/2 + .012); a.renderOrder = 2; g.add(a); } }
};
