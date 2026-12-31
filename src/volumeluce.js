import { CX, CY, H, S, X, Z, pointInPoly, polyArea, sopraAp, sottoAp } from './core.js';

/* La luce di tutte le lampade in una griglia 3D che copre la casa: in ogni cubetto quanta luce arriva, di che colore e da che
   parte. Sono solo conti (si prova senza browser, test/luci.test.js): la mette sulla scheda video volume.js.
   Ogni lampada illumina quello che vede: i muri la fermano, dalle porte e dalle finestre passa solo all'altezza dell'apertura. */

const TETTO = 5;      /* oltre questa luce satura piano, come l'occhio che si abitua: sotto un LED il piano resta leggibile */
const isH = w => Math.abs(w.y2 - w.y1) < 1e-6;

/** griglia che copre la casa, con le parti chiuse: per ogni colonna da che quota a che quota la luce passa */
function griglia(plan, passo){
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  plan.floors.forEach(f => f.pts.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }));
  const m = 12, ox = X(x0 - m), oz = Z(y0 - m), oy = -passo / 2;
  const nx = Math.ceil((x1 - x0 + 2 * m) * S / passo), nz = Math.ceil((y1 - y0 + 2 * m) * S / passo), ny = Math.ceil((H + .25) / passo) + 1;
  const lo = new Float32Array(nx * nz), hi = new Float32Array(nx * nz).fill(1e6), stanza = new Int16Array(nx * nz).fill(-1);
  /* rettangolo in px della piantina: la luce passa solo fra a e b */
  const segna = (ax, bx, ay, by, a, b) => {
    const i0 = Math.max(0, Math.ceil((X(ax) - ox) / passo - .5 - 1e-6)), i1 = Math.min(nx - 1, Math.floor((X(bx) - ox) / passo - .5 + 1e-6));
    const k0 = Math.max(0, Math.ceil((Z(ay) - oz) / passo - .5 - 1e-6)), k1 = Math.min(nz - 1, Math.floor((Z(by) - oz) / passo - .5 + 1e-6));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++){ lo[k * nx + i] = a; hi[k * nx + i] = b; }
  };
  plan.walls.forEach(w => { const t = w.k === 'e' ? 4 : 2; if (isH(w)) segna(w.x1 - t, w.x2 + t, w.y1 - t, w.y1 + t, 1, 0); else segna(w.x1 - t, w.x1 + t, w.y1 - t, w.y2 + t, 1, 0); });
  plan.walls.forEach(w => { const t = w.k === 'e' ? 4 : 2; (w.ops || []).forEach(o => { if (o.t === 'lift') return;
    const a = o.p - o.w / 2, b = o.p + o.w / 2; if (isH(w)) segna(a, b, w.y1 - t, w.y1 + t, sottoAp(o), sopraAp(o)); else segna(w.x1 - t, w.x1 + t, a, b, sottoAp(o), sopraAp(o)); }); });
  plan.columns.forEach(c => segna(c.x0, c.x1, c.y0, c.y1, 1, 0));
  plan.floors.forEach((f, n) => { const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
    const i0 = Math.max(0, Math.floor((X(Math.min(...xs)) - ox) / passo) - 2), i1 = Math.min(nx - 1, Math.ceil((X(Math.max(...xs)) - ox) / passo) + 2), k0 = Math.max(0, Math.floor((Z(Math.min(...ys)) - oz) / passo) - 2), k1 = Math.min(nz - 1, Math.ceil((Z(Math.max(...ys)) - oz) / passo) + 2);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (pointInPoly((ox + (i + .5) * passo) / S + CX, (oz + (k + .5) * passo) / S + CY, f.pts)) stanza[k * nx + i] = n; });
  return { nx, ny, nz, passo, ox, oy, oz, lo, hi, stanza };
}
const nuovoVolume = g => ({ g, r:new Float32Array(g.nx * g.ny * g.nz * 6) });

/* un punto dentro o a ridosso di un muro o del soffitto: lo stacco, se no la parete accanto risulta illuminata di taglio */
function stacca(g, p){
  const q = [p[0], Math.max(.12, Math.min(H - .2, p[1])), p[2]], m = 1.7 * g.passo;
  const chiuso = (x, z) => { const i = Math.floor((x - g.ox) / g.passo), k = Math.floor((z - g.oz) / g.passo); return i >= 0 && k >= 0 && i < g.nx && k < g.nz && g.lo[k * g.nx + i] > g.hi[k * g.nx + i]; };
  for (let giro = 0; giro < 3; giro++){
    let dx = 0, dz = 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { if (chiuso(q[0] + a * m, q[2] + b * m)){ dx -= a; dz -= b; } });
    if (!dx && !dz) break; q[0] += dx * g.passo * .7; q[2] += dz * g.passo * .7;
  }
  return q;
}
/** aggiunge un punto luce. p: [x,y,z] in metri; cd: intensità; col: [r,g,b] lineari; dir, n: fascio
    @param {{ g:any, r:Float32Array }} v @param {number[]} p @param {number} cd @param {number[]} col @param {number[] | undefined} [dir] @param {number} [n] */
function aggiungi(v, p, cd, col, dir, n = 1){
  const { g, r } = v, { nx, ny, nz, passo, lo, hi } = g, q = stacca(g, p);
  const picco = dir ? cd * 2 * (n + 1) : cd, R = Math.min(8, Math.sqrt(picco / .012)), R2 = R * R;
  if (R < passo) return;
  const lx = (q[0] - g.ox) / passo, lz = (q[2] - g.oz) / passo;      /* in cubetti */
  const i0 = Math.max(0, Math.floor(lx - R / passo)), i1 = Math.min(nx - 1, Math.ceil(lx + R / passo)), k0 = Math.max(0, Math.floor(lz - R / passo)), k1 = Math.min(nz - 1, Math.ceil(lz + R / passo));
  const bordo = n < 2 ? .4 : .1, largo = dir ? Math.hypot(dir[0], dir[1], dir[2]) : 1, ni = i1 - i0 + 1, nk = k1 - k0 + 1, YA = new Float32Array(ni * nk), YB = new Float32Array(ni * nk);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++){
    const dx = (i + .5 - lx) * passo, dz = (k + .5 - lz) * passo, h2 = dx * dx + dz * dz, w = (k - k0) * ni + i - i0; if (h2 > R2){ YB[w] = -1e6; continue; }
    /* cammino dalla lampada alla colonna: ogni parete incontrata restringe le quote a cui la luce arriva */
    let ya = -1e6, yb = 1e6; const L = Math.sqrt(h2) / passo, np = Math.ceil(L / .6);
    for (let s = 1; s < np; s++){
      const t = s / np; if (t * L < 1.1 || (1 - t) * L < 1.25) continue;      /* la parete su cui sta la lampada e quella che illumina */
      const c = Math.floor(lz + (k + .5 - lz) * t) * nx + Math.floor(lx + (i + .5 - lx) * t); if (hi[c] > 1e5) continue;
      if (lo[c] > hi[c]){ ya = 0; yb = -1e6; break; }
      ya = Math.max(ya, q[1] + (lo[c] - q[1]) / t); yb = Math.min(yb, q[1] + (hi[c] - q[1]) / t);
    }
    YA[w] = ya; YB[w] = yb;
  }
  const muro = (i, k) => lo[k * nx + i] > hi[k * nx + i];
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++){
    const dx = (i + .5 - lx) * passo, dz = (k + .5 - lz) * passo, h2 = dx * dx + dz * dz; if (h2 > R2) continue;
    const w = (k - k0) * ni + i - i0; let ya = YA[w], yb = YB[w], quota = 1;
    /* bordo dell'ombra di muri e pilastri: sfumato sulle colonne vicine, se no si vedono i cubetti */
    if (!muro(i, k)){
      let si = 0, n = 0, va = -1; for (let c = -1; c < 2; c++) for (let e = -1; e < 2; e++){ const a = i + e, b = k + c; if (a < i0 || a > i1 || b < k0 || b > k1 || muro(a, b)) continue; const z = (b - k0) * ni + a - i0; n++; if (YB[z] > YA[z]){ si++; va = z; } }
      quota = si / n; if (!si) continue; if (yb <= ya){ ya = YA[va]; yb = YB[va]; }
    } else if (yb <= ya) continue;
    for (let j = 0; j < ny; j++){
      const y = g.oy + (j + .5) * passo, dy = y - q[1], d2 = h2 + dy * dy; if (d2 > R2) continue;
      let f = quota; if (ya > -1e5 || yb < 1e5){ f *= Math.min(1, Math.max(0, (y - ya) / .16 + .5)) * Math.min(1, Math.max(0, (yb - y) / .16 + .5)); if (!f) continue; }
      const d = Math.sqrt(d2) || 1e-3;
      if (dir){ const c = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / d / largo; if (c <= -bordo) continue; f *= Math.pow((c + bordo) / (1 + bordo), n < 2 ? n * 1.3 : n); }
      const w1 = 1 - (d2 / R2) * (d2 / R2), e = picco * f * w1 * w1 / Math.max(d2, .018), o = ((k * ny + j) * nx + i) * 6;
      r[o] += e * col[0]; r[o+1] += e * col[1]; r[o+2] += e * col[2]; r[o+3] -= e * dx / d; r[o+4] -= e * dy / d; r[o+5] -= e * dz / d;
    }
  }
}
/** la luce che una lampada lascia nella stanza dopo il primo rimbalzo: uguale dappertutto, del colore delle lampade */
function rimbalzi(plan, sorgenti){
  const out = plan.floors.map(() => [0, 0, 0]);
  sorgenti.forEach(s => {
    const px = s.p[0] / S + CX, py = s.p[2] / S + CY; let n = -1, a = Infinity;
    plan.floors.forEach((f, i) => { const q = polyArea(f.pts); if (q < a && pointInPoly(px, py, f.pts)){ n = i; a = q; } }); if (n < 0) return;
    const f = plan.floors[n], area = a * S * S, giro = f.pts.reduce((t, p, i) => { const q = f.pts[(i + 1) % f.pts.length]; return t + Math.hypot(p[0] - q[0], p[1] - q[1]) * S; }, 0);
    const fuori = /balcon|terrazz/i.test(f.name) ? .15 : 1, e = Math.min(.8, s.cd * 4 * Math.PI * .3 / (2 * area + giro * H)) * fuori;
    for (let c = 0; c < 3; c++) out[n][c] += e * s.col[c];
  });
  return out;
}
/* half float, come vuole la scheda video */
const F = new Float32Array(1), U = new Uint32Array(F.buffer);
function mezzo(v){
  if (v < 6.2e-5) return 0; F[0] = Math.min(v, 60000); const b = U[0];
  return ((b >> 16) & 0x8000) | ((((b >> 23) & 255) - 112) << 10) | ((b >> 13) & 1023);
}
/** le due immagini 3D da z = da a z = a (compreso escluso): luce (rgb, e in a quella rimbalzata) e verso da cui arriva */
function scrivi(v, rimb, luce, verso, da, a, base = 0){
  const { nx, ny, stanza } = v.g, r = v.r, n = nx * ny;
  for (let k = da; k < a; k++) for (let i = 0; i < nx; i++){
    /* sul filo dei muri prendo la stanza accanto, se no negli angoli si vedrebbe una riga scura */
    let s = stanza[k * nx + i]; if (s < 0) for (const [c, e] of [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]]){ const x = i + c, z = k + e; if (x >= 0 && z >= 0 && x < nx && z < v.g.nz && stanza[z * nx + x] >= 0){ s = stanza[z * nx + x]; break; } }
    const rb = s >= 0 ? rimb[s] : null, am = rb ? Math.max(rb[0], rb[1], rb[2]) : 0;
    for (let j = 0; j < ny; j++){
      const c = (k * ny + j) * nx + i, o = c * 6, q = (base + c) * 4; let R = r[o], G = r[o+1], B = r[o+2];
      const m = Math.max(R, G, B), tot = m, giu = 1 / (1 + m / TETTO);
      if (am && m < .004){ R += rb[0] / am * .004; G += rb[1] / am * .004; B += rb[2] / am * .004; }      /* il colore serve anche dove arriva solo luce rimbalzata */
      luce[q] = mezzo(R * giu); luce[q+1] = mezzo(G * giu); luce[q+2] = mezzo(B * giu); luce[q+3] = mezzo(am);
      const w = tot > 1e-5 ? 1 / Math.max(1e-5, tot) : 0;
      let x = r[o+3] * w, y = r[o+4] * w, z = r[o+5] * w; const l = Math.hypot(x, y, z); if (l > 1){ x /= l; y /= l; z /= l; }
      verso[q] = 127.5 + x * 127; verso[q+1] = 127.5 + y * 127; verso[q+2] = 127.5 + z * 127; verso[q+3] = 255;
    }
  }
  return n;
}

export { TETTO, aggiungi, griglia, nuovoVolume, rimbalzi, scrivi };
