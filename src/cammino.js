/* Muoversi fra muri e mobili (passeggiata): solo geometria in pianta, senza scena 3D, così si prova con npm test.

   Un ostacolo è un rettangolo { x0, x1, z0, z1 } in metri con:
     r  quanto ci si può avvicinare (raggio di chi cammina). 0 = non ferma nessuno (sedie, tende…);
     h  altezza, per capire se da qui si vede il pavimento che c'è dietro. */

/** @typedef {{ x0:number, x1:number, z0:number, z1:number, r?:number, h?:number }} Ostacolo */

const R_MURO = 0.22;       /* muri e mobili alti: meno di così la vista entrerebbe nel muro */
const R_BASSO = 0.10;      /* mobili più bassi degli occhi: la vista ci passa sopra, bastano pochi centimetri */
const BASSO = 1.3;
const raggio = b => b.r === undefined ? R_MURO : b.r;

/* Cose leggere, che in casa si spostano con una mano o si attraversano: in passeggiata non fermano.
   Le tende stanno davanti alle porte-finestre e chiudevano l'uscita sui balconi. */
const LEGGERI = new Set(['sedia', 'sediaimb', 'sediaufficio', 'sediaesterna', 'sedialegno', 'sediapaglia', 'sgabello', 'sgabellobar', 'sgabelloimb', 'pouf', 'tende', 'pianta',
  'cesto', 'cuscinoterra', 'cuccia', 'ciotole', 'robot', 'aspirapolvere', 'vasodeco', 'stendino', 'ventilatore', 'cassettieraufficio', 'ombrellone', 'pergola', 'ledparete', 'tuboled', 'treppiede', 'lanterna', 'paletto', 'ledzoccolo']);
const raggioArredo = (tipo, h) => LEGGERI.has(tipo) ? 0 : h < BASSO ? R_BASSO : R_MURO;

/** porta il punto fuori dagli ostacoli (scivolando lungo i bordi)
    @param {Ostacolo[]} ost @param {number} x @param {number} z @returns {[number, number]} */
function spingiFuori(ost, x, z){
  for (let it = 0; it < 4; it++){
    let toccato = false;
    for (const b of ost){
      const r = raggio(b); if (!r) continue;
      const cx = Math.max(b.x0, Math.min(b.x1, x)), cz = Math.max(b.z0, Math.min(b.z1, z));
      const ex = x - cx, ez = z - cz, d2 = ex*ex + ez*ez;
      if (d2 >= r*r - 1e-9) continue;
      toccato = true;
      if (d2 > 1e-9){ const d = Math.sqrt(d2); x = cx + ex/d*r; z = cz + ez/d*r; }
      else {
        const dl = x-b.x0, dr = b.x1-x, du = z-b.z0, dd = b.z1-z, mn = Math.min(dl,dr,du,dd);
        if (mn === dl) x = b.x0 - r; else if (mn === dr) x = b.x1 + r;
        else if (mn === du) z = b.z0 - r; else z = b.z1 + r;
      }
    }
    if (!toccato) break;
  }
  return [x, z];
}
/** @param {Ostacolo[]} ost @param {number} x @param {number} z @param {number} [margine] */
function libero(ost, x, z, margine = 0){
  for (const b of ost){
    const r = raggio(b); if (!r) continue;
    const ex = x - Math.max(b.x0, Math.min(b.x1, x)), ez = z - Math.max(b.z0, Math.min(b.z1, z)), q = r + margine;
    if (q > 0 && ex*ex + ez*ez < q*q) return false;
  }
  return true;
}

/* Un passo. Se davanti c'è uno spigolo o uno stipite, invece di fermarsi si gira quanto basta per passarci accanto;
   contro un muro dritto ci si ferma, come è giusto. lato ricorda da che parte si stava girando: senza, davanti a un
   ostacolo largo si oscillava fra destra e sinistra. */
const GIRI = [.3, .6, .9, 1.15], AVANTI = .45;
/** @param {Ostacolo[]} ost @param {number} x @param {number} z @param {number} dx @param {number} dz @param {{ lato:number }} [mem]
    @returns {[number, number]} */
function passo(ost, x, z, dx, dz, mem = { lato:1 }){
  const d = Math.hypot(dx, dz); if (d < 1e-7) return [x, z];
  const p = spingiFuori(ost, x + dx, z + dz);
  if (((p[0] - x) * dx + (p[1] - z) * dz) / (d * d) > .6) return p;
  const ux = dx / d, uz = dz / d;
  for (const a of GIRI) for (const s of [mem.lato, -mem.lato]){
    const c = Math.cos(a), n = Math.sin(a) * s, vx = ux * c - uz * n, vz = ux * n + uz * c;
    if (!libero(ost, x + vx * AVANTI, z + vz * AVANTI, -.02) || !libero(ost, x + vx * AVANTI / 2, z + vz * AVANTI / 2, -.02)) continue;
    mem.lato = s;
    return spingiFuori(ost, x + vx * d, z + vz * d);
  }
  /* appoggiati a un mobile: se entro mezzo metro di lato finisce, ci scivolo intorno */
  for (const s of [mem.lato, -mem.lato]) for (let q = .1; q <= .5; q += .1){
    const vx = -uz * s, vz = ux * s;
    if (!libero(ost, x + vx * q, z + vz * q, -.02)) break;
    if (!libero(ost, x + vx * q + ux * .35, z + vz * q + uz * .35, -.02) || !libero(ost, x + vx * q + ux * .17, z + vz * q + uz * .17, -.02)) continue;
    mem.lato = s;
    return spingiFuori(ost, x + vx * d * .8, z + vz * d * .8);
  }
  return p;
}

/* ------------------------- Trovare la strada ------------------------- */
const CELLA = .1;
/** strada da un punto a un altro fra gli ostacoli (A* su una griglia di 10 cm, poi raddrizzata). Se il punto è occupato o
    irraggiungibile si ferma nel posto raggiungibile più vicino, entro vicino metri; altrimenti null.
    @param {Ostacolo[]} ost @param {[number, number]} da @param {[number, number]} a
    @param {{ x0:number, x1:number, z0:number, z1:number }} area @param {number} [vicino]
    @returns {[number, number][] | null} */
function strada(ost, da, a, area, vicino = 1.5){
  const nx = Math.ceil((area.x1 - area.x0) / CELLA), nz = Math.ceil((area.z1 - area.z0) / CELLA), n = nx * nz;
  const occ = new Uint8Array(n), px = i => area.x0 + (i % nx + .5) * CELLA, pz = i => area.z0 + (Math.floor(i / nx) + .5) * CELLA;
  const cella = (x, z) => Math.max(0, Math.min(nx - 1, Math.floor((x - area.x0) / CELLA))) + nx * Math.max(0, Math.min(nz - 1, Math.floor((z - area.z0) / CELLA)));
  for (const b of ost){
    const r = raggio(b); if (!r) continue;
    const q = r + .02, i0 = Math.max(0, Math.floor((b.x0 - q - area.x0) / CELLA)), i1 = Math.min(nx - 1, Math.floor((b.x1 + q - area.x0) / CELLA));
    const j0 = Math.max(0, Math.floor((b.z0 - q - area.z0) / CELLA)), j1 = Math.min(nz - 1, Math.floor((b.z1 + q - area.z0) / CELLA));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){
      const k = i + j * nx, ex = px(k) - Math.max(b.x0, Math.min(b.x1, px(k))), ez = pz(k) - Math.max(b.z0, Math.min(b.z1, pz(k)));
      if (ex*ex + ez*ez < q*q) occ[k] = 1;
    }
  }
  /* si parte dalla cella libera più vicina (appoggiati a un muro la propria può risultare occupata) */
  let s = cella(da[0], da[1]);
  if (occ[s]){ let best = -1, bd = .4 * .4; for (let k = 0; k < n; k++) if (!occ[k]){ const e = (px(k)-da[0])**2 + (pz(k)-da[1])**2; if (e < bd){ bd = e; best = k; } } if (best < 0) return null; s = best; }
  const t = cella(a[0], a[1]), g = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), fatto = new Uint8Array(n);
  const tx = px(t), tz = pz(t), stima = k => Math.hypot(px(k) - tx, pz(k) - tz) / CELLA;
  /* coda con priorità (heap binario) */
  const hk = [s], hf = [stima(s)]; g[s] = 0;
  const su = (k, f) => { let i = hk.length; hk.push(k); hf.push(f); while (i){ const p = (i - 1) >> 1; if (hf[p] <= f) break; hk[i] = hk[p]; hf[i] = hf[p]; i = p; } hk[i] = k; hf[i] = f; };
  const giu = () => { const top = hk[0], k = hk.pop(), f = hf.pop(), m = hk.length; if (m){ let i = 0; for (;;){ let c = 2*i + 1; if (c >= m) break; if (c + 1 < m && hf[c+1] < hf[c]) c++; if (hf[c] >= f) break; hk[i] = hk[c]; hf[i] = hf[c]; i = c; } hk[i] = k; hf[i] = f; } return top; };
  let fine = -1, best = s, bd = stima(s);
  while (hk.length){
    const k = giu(); if (fatto[k]) continue; fatto[k] = 1;
    const e = stima(k); if (e < bd){ bd = e; best = k; }
    if (k === t){ fine = k; break; }
    const i = k % nx, j = (k - i) / nx;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++){
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const q = ii + jj * nx; if (occ[q] || fatto[q]) continue;
      if (di && dj && (occ[i + di + j * nx] || occ[i + jj * nx])) continue;      /* niente spigoli in diagonale */
      const c = g[k] + (di && dj ? Math.SQRT2 : 1);
      if (c < g[q]){ g[q] = c; prev[q] = k; su(q, c + stima(q)); }
    }
  }
  if (fine < 0){ if (bd * CELLA > vicino) return null; fine = best; }
  const celle = []; for (let k = fine; k >= 0; k = prev[k]) celle.push(k); celle.reverse();
  /* tolgo i punti inutili: da ognuno vado dritto fino al più lontano che si raggiunge senza toccare nulla */
  const dritto = (p, q) => { const ax = px(p), az = pz(p), bx = px(q), bz = pz(q), m = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELLA / 2)); for (let i = 1; i < m; i++) if (occ[cella(ax + (bx - ax) * i / m, az + (bz - az) * i / m)]) return false; return true; };
  /** @type {[number, number][]} */
  const out = [];
  let i = 0;
  while (i < celle.length - 1){ let j = celle.length - 1; while (j > i + 1 && !dritto(celle[i], celle[j])) j--; out.push([px(celle[j]), pz(celle[j])]); i = j; }
  if (!out.length) out.push([px(fine), pz(fine)]);
  return out;
}

/** dove arriva lo sguardo: dal punto o (altezza y) nella direzione d, il primo ostacolo o il pavimento (y = 0), in pianta.
    null se si guarda in alto o troppo lontano.
    @param {Ostacolo[]} ost @param {{ x:number, y:number, z:number }} o @param {{ x:number, y:number, z:number }} d
    @returns {[number, number] | null} */
function doveGuardo(ost, o, d){
  if (d.y > -.02) return null;
  let t = -o.y / d.y;
  for (const b of ost){
    let t0 = 0, t1 = t;
    for (const [p, v, lo, hi] of [[o.x, d.x, b.x0, b.x1], [o.z, d.z, b.z0, b.z1]]){
      if (Math.abs(v) < 1e-9){ if (p < lo || p > hi) t1 = -1; continue; }
      const u = (lo - p) / v, w = (hi - p) / v; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
    }
    if (t0 > t1) continue;
    const h = b.h === undefined ? 3 : b.h;
    if (o.y + d.y * t1 < h) t = Math.max(t0, (h - o.y) / d.y);      /* sopra un mobile basso lo sguardo passa */
  }
  if (t * Math.hypot(d.x, d.z) > 25) return null;
  return [o.x + d.x * t, o.z + d.z * t];
}

export { LEGGERI, R_MURO, doveGuardo, libero, passo, raggioArredo, spingiFuori, strada };
