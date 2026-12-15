// Qualità grafica: niente «farfallio» (z-fighting).
// Il farfallio nasce quando due facce di colore diverso stanno nello stesso piano (o quasi): la scheda video
// non sa quale disegnare davanti e a ogni piccolo movimento della camera ne mostra ora una ora l'altra.
// Due controlli:
//  1. geometrico: cerca in tutta la scena le coppie di triangoli paralleli, sovrapposti e distanti meno della
//     soglia, con aspetto diverso, e dice dove sono (stanza, arredo più vicino);
//  2. sull'immagine: disegna la stessa vista due volte spostando la camera di una frazione di millimetro; i pixel di una scena stabile
//     cambiano appena, quelli che «farfallano» cambiano del tutto. Le foto mostrano in rosso i pixel instabili.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, apri, pronta, clic, ferma, esito } from './comune.mjs';

/* ---------------- 1. ricerca geometrica (gira dentro la pagina) ---------------- */
export async function cercaFacceSovrapposte(soglia){
  const THREE = await import('three');
  const { scene, camera, MAING, CMPG, staticG, labelsG, editG } = await import('./src/scene.js');
  const { ctxG } = await import('./src/contesto.js');
  const { st, S, CX, CY, pointInPoly } = await import('./src/core.js');
  const sepMax = soglia.distanzaMm / 1000, areaMin = soglia.areaMinimaCm2 / 1e4;
  scene.updateMatrixWorld(true);

  const nomeGruppo = o => {
    for (let p = o; p; p = p.parent){
      if (p === MAING.u) return 'arredi';
      if (p === MAING.w) return 'muri e serramenti';
      if (p === MAING.f) return 'pavimenti e parapetti';
      if (p === staticG) return 'base, strada e scale';
      if (p === ctxG) return 'palazzo e quartiere';
      if (p === CMPG.u || p === CMPG.w || p === CMPG.f) return 'confronto';
      if (p.name) return p.name;
    }
    return 'altro';
  };
  const visibile = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

  /* raccolgo i triangoli: posizione nel mondo, piano, e una «firma» dell'aspetto (materiale + colore + texture) */
  const tris = []; const fonti = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !visibile(o)) return;
    for (let p = o; p; p = p.parent) if (p === labelsG || p === editG) return;
    const g = o.geometry, pos = g.attributes.position; if (!pos) return;
    const col = g.attributes.color, idx = g.index ? g.index.array : null;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start:0, count:idx ? idx.length : pos.count, materialIndex:0 }];
    const fonte = fonti.push({ gruppo:nomeGruppo(o), nome:o.name || '' }) - 1;
    for (const grp of groups){
      const m = mats[grp.materialIndex] || mats[0]; if (!m || !m.visible || m.colorWrite === false) continue;
      if (m.polygonOffset) continue;                  /* chi usa polygonOffset è già spostato apposta */
      const end = Math.min(grp.start + grp.count, idx ? idx.length : pos.count);
      for (let i = grp.start; i + 2 < end; i += 3){
        const i0 = idx ? idx[i] : i, i1 = idx ? idx[i+1] : i+1, i2 = idx ? idx[i+2] : i+2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
        n.subVectors(c, b).cross(a.clone().sub(b)); const ar = n.length() / 2;
        if (ar < areaMin) continue;
        n.normalize().negate();
        let tinta = '';
        if (col && m.vertexColors) tinta = [col.getX(i0), col.getY(i0), col.getZ(i0)].map(v => Math.round(v * 255)).join(',');
        /* due materiali diversi ma uguali a vedersi non fanno farfallio: confronto l'aspetto, non l'oggetto */
        const firma = [m.type, m.color && m.color.getHexString(), m.map && m.map.uuid, m.emissive && m.emissive.getHexString(),
          m.roughness, m.metalness, m.opacity, tinta].join('|');
        tris.push({ mesh:o, p:[a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z], n:[n.x,n.y,n.z], d:n.dot(a), ar, firma, fonte,
          mat:(m.name || m.type) + (m.color ? ' #' + m.color.getHexString() : '') + (tinta ? ' rgb(' + tinta + ')' : ''),
          doppia:m.side === THREE.DoubleSide, trasp:!!m.transparent });
      }
    }
  });

  /* raggruppo per piano: normale (senza verso) arrotondata e distanza dall'origine a passi della soglia */
  const piani = new Map();
  tris.forEach((t, i) => {
    let s = 1; const [x, y, z] = t.n;
    if (Math.abs(x) > 1e-6 ? x < 0 : Math.abs(y) > 1e-6 ? y < 0 : z < 0) s = -1;
    t.verso = s;
    const nk = [x*s, y*s, z*s].map(v => Math.round(v * 200)).join(','), dk = Math.floor(t.d * s / Math.max(sepMax, 1e-5));
    t.nk = nk; t.dk = dk;
    const k = nk + '|' + dk; if (!piani.has(k)) piani.set(k, []); piani.get(k).push(i);
  });

  /* area in comune fra due triangoli dello stesso piano (proiezione 2D + ritaglio di Sutherland–Hodgman) */
  const asse = t => { const [x, y, z] = t.n.map(Math.abs); return x >= y && x >= z ? 0 : y >= z ? 1 : 2; };
  const in2d = (t, ax) => { const u = (ax + 1) % 3, v = (ax + 2) % 3, q = [];
    for (let k = 0; k < 3; k++) q.push([t.p[k*3+u], t.p[k*3+v]]); return q; };
  const area2 = q => { let s = 0; for (let i = 0; i < q.length; i++){ const j = (i + 1) % q.length; s += q[i][0]*q[j][1] - q[j][0]*q[i][1]; } return s / 2; };
  function sovrapp(A, B){
    if (area2(A) < 0) A = A.slice().reverse();
    if (area2(B) < 0) B = B.slice().reverse();
    let out = A;
    for (let i = 0; i < 3 && out.length; i++){
      const p1 = B[i], p2 = B[(i + 1) % 3], inp = out; out = [];
      const lato = q => (p2[0]-p1[0])*(q[1]-p1[1]) - (p2[1]-p1[1])*(q[0]-p1[0]);
      for (let k = 0; k < inp.length; k++){
        const cur = inp[k], prev = inp[(k + inp.length - 1) % inp.length], lc = lato(cur), lp = lato(prev);
        if (lc >= 0){ if (lp < 0){ const t = lp / (lp - lc); out.push([prev[0] + t*(cur[0]-prev[0]), prev[1] + t*(cur[1]-prev[1])]); } out.push(cur); }
        else if (lp >= 0){ const t = lp / (lp - lc); out.push([prev[0] + t*(cur[0]-prev[0]), prev[1] + t*(cur[1]-prev[1])]); }
      }
    }
    if (out.length < 3) return null;
    let cx = 0, cy = 0; out.forEach(q => { cx += q[0]; cy += q[1]; });
    return { ar:Math.abs(area2(out)), c:[cx / out.length, cy / out.length] };
  }
  /* punto 3D del piano del triangolo t con coordinate 2D (u, v) sull'asse ax tolto */
  const in3d = (t, ax, c) => { const u = (ax + 1) % 3, v = (ax + 2) % 3, p = [0, 0, 0]; p[u] = c[0]; p[v] = c[1];
    p[ax] = (t.d - t.n[u] * c[0] - t.n[v] * c[1]) / t.n[ax]; return p; };

  /* una faccia chiusa dentro un altro oggetto non si vede mai: guardo se a 3 cm davanti c'è qualcosa */
  const ray = new THREE.Raycaster(), solidi = [], lati = new Map();
  scene.traverse(o => { if (o.isMesh && visibile(o)) solidi.push(o); });
  const coperta = (p, n) => { ray.set(new THREE.Vector3(...p).addScaledVector(new THREE.Vector3(...n), 0.002), new THREE.Vector3(...n));
    ray.far = 0.03; return ray.intersectObjects(solidi, false).length > 0; };
  solidi.forEach(o => (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && !lati.has(m)){ lati.set(m, m.side); m.side = THREE.DoubleSide; } }));
  const bbox = (q) => [Math.min(q[0][0], q[1][0], q[2][0]), Math.max(q[0][0], q[1][0], q[2][0]), Math.min(q[0][1], q[1][1], q[2][1]), Math.max(q[0][1], q[1][1], q[2][1])];

  const trovati = new Map();
  piani.forEach((lista, k) => {
    const [nk, dk] = k.split('|');
    const vicino = piani.get(nk + '|' + (+dk + 1)) || [];
    const tutti = lista.concat(vicino); if (tutti.length < 2) return;
    const ax = asse(tris[lista[0]]);
    const q = tutti.map(i => { const p = in2d(tris[i], ax); return { i, p, b:bbox(p) }; }).sort((x, y) => x.b[0] - y.b[0]);
    const nLista = new Set(lista);
    for (let x = 0; x < q.length; x++){
      for (let y = x + 1; y < q.length && q[y].b[0] < q[x].b[1]; y++){
        const A = q[x], B = q[y];
        if (!nLista.has(A.i) && !nLista.has(B.i)) continue;          /* coppia già vista nel piano vicino */
        if (A.b[2] >= B.b[3] || B.b[2] >= A.b[3]) continue;
        const ta = tris[A.i], tb = tris[B.i];
        if (ta.firma === tb.firma) continue;                          /* stesso aspetto: anche se lottano non si vede */
        if (Math.abs(ta.d * ta.verso - tb.d * tb.verso) > sepMax) continue;
        /* facce opposte (schiena contro schiena) non si vedono insieme, salvo materiali a due facce */
        if (ta.verso !== tb.verso && !ta.doppia && !tb.doppia) continue;
        const ov = sovrapp(A.p, B.p); if (!ov || ov.ar < areaMin) continue;
        const ar = ov.ar, P = in3d(ta, ax, ov.c), [cx, cy, cz] = P;
        const davanti = coperta(P, ta.n), dietro = (ta.doppia || tb.doppia || ta.verso !== tb.verso) ? coperta(P, ta.n.map(v => -v)) : true;
        if (davanti && dietro) continue;
        /* una riga per zona di circa 20 cm e coppia di materiali */
        const key = [ta.mat, tb.mat].sort().join(' / ') + '|' + Math.round(cx * 5) + ',' + Math.round(cy * 5) + ',' + Math.round(cz * 5);
        const r = trovati.get(key) || { nk:ta.nk, dp:+(ta.d * ta.verso).toFixed(3), ar:0, sepMm:0, x:cx, y:cy, z:cz, mat:[ta.mat, tb.mat], gruppi:[...new Set([fonti[ta.fonte].gruppo, fonti[tb.fonte].gruppo])], trasp:ta.trasp || tb.trasp };
        r.ar += ar; r.sepMm = Math.max(r.sepMm, Math.abs(ta.d * ta.verso - tb.d * tb.verso) * 1000);
        trovati.set(key, r);
      }
    }
  });

  lati.forEach((side, m) => { m.side = side; });

  /* dove si trova: stanza e arredo più vicino (coordinate della piantina, 1 px = 4 cm) */
  const plan = st.plan;
  const righe = [...trovati.values()].map(r => {
    const px = r.x / S + CX, py = r.z / S + CY;
    const stanza = (plan.floors.find(f => f.pts && pointInPoly(px, py, f.pts)) || {}).name || 'fuori dalle stanze';
    let arredo = null, dmin = 1e9;
    (plan.furniture || []).forEach(f => { const d = Math.hypot(f.x - px, f.y - py); if (d < dmin){ dmin = d; arredo = f; } });
    return { ...r, areaCm2:+(r.ar * 1e4).toFixed(1), sepMm:+r.sepMm.toFixed(2), stanza,
      arredo: arredo && dmin * S < 1.5 ? arredo.type + ' (' + arredo.id + ', ' + (dmin * S * 100).toFixed(0) + ' cm)' : '',
      dove:[r.x, r.y, r.z].map(v => +v.toFixed(2)) };
  }).sort((p, q) => q.areaCm2 - p.areaCm2);

  /* quanto «vede» il buffer di profondità: distanza minima fra due superfici per non farfallare a 10 e a 30 m */
  const bit = 24, nr = camera.near;
  const risoluz = z => z * z / (nr * Math.pow(2, bit)) * 1000;
  return { triangoli:tris.length, righe, near:camera.near, far:camera.far, minMm10:+risoluz(10).toFixed(3), minMm30:+risoluz(30).toFixed(3) };
}

/* ---------------- 2. prova sull'immagine (gira dentro la pagina) ---------------- */
export async function provaImmagine(args){
  const THREE = await import('three');
  const { camera, renderer } = await import('./src/scene.js');
  const { renderView } = await import('./src/ambiente.js');
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const leggi = () => { renderView(); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  const pos0 = camera.position.clone(), q0 = camera.quaternion.clone();
  if (args.cam){ camera.position.fromArray(args.cam.pos); camera.lookAt(new THREE.Vector3().fromArray(args.cam.tgt)); }
  camera.updateMatrixWorld();
  const A = leggi();
  const destra = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(args.passo);
  camera.position.add(destra); camera.updateMatrixWorld();
  const B = leggi();
  camera.position.copy(pos0); camera.quaternion.copy(q0); camera.updateMatrixWorld();
  /* pixel che cambiano molto con uno spostamento di pochi millimetri, escludendo i bordi (dove un vicino è simile al nuovo colore) */
  const lum = (P, i) => P[i] * .3 + P[i+1] * .59 + P[i+2] * .11;
  let cattivi = 0; const mappa = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++){
    const i = (y * w + x) * 4, dB = Math.abs(lum(A, i) - lum(B, i));
    const g = lum(A, i) * .35;
    mappa[i] = mappa[i+1] = mappa[i+2] = g; mappa[i+3] = 255;
    if (dB < args.salto) continue;
    let bordo = false;
    for (let dy = -2; dy <= 2 && !bordo; dy++) for (let dx = -2; dx <= 2; dx++){
      const j = ((y + dy) * w + x + dx) * 4; if (Math.abs(lum(A, j) - lum(B, i)) < args.salto / 2){ bordo = true; break; }
    }
    if (bordo) continue;
    cattivi++; mappa[i] = 255; mappa[i+1] = 30; mappa[i+2] = 30;
  }
  /* foto: a sinistra la vista, a destra in rosso i pixel instabili (immagine capovolta: readPixels parte dal basso) */
  const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h;
  const cx = cv.getContext('2d'), im = new ImageData(w, h), im2 = new ImageData(mappa, w, h);
  im.data.set(A);
  cx.putImageData(im, 0, 0); cx.putImageData(im2, w, 0);
  const flip = document.createElement('canvas'); flip.width = cv.width; flip.height = h;
  const fx = flip.getContext('2d'); fx.translate(0, h); fx.scale(1, -1); fx.drawImage(cv, 0, 0);
  return { quota: cattivi / (w * h), cattivi, foto: flip.toDataURL('image/jpeg', .8) };
}

/* posizioni della camera per la prova sull'immagine: vista d'insieme, pianta, e dentro ogni stanza ad altezza d'occhi */
async function posizioniStanze(){
  const { st, S, CX, CY, polyArea } = await import('./src/core.js');
  return st.plan.floors.filter(f => f.pts && polyArea(f.pts) * S * S > 2.5).map(f => {
    const cx = f.pts.reduce((s, p) => s + p[0], 0) / f.pts.length, cy = f.pts.reduce((s, p) => s + p[1], 0) / f.pts.length;
    const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
    const lungo = (Math.max(...xs) - Math.min(...xs)) > (Math.max(...ys) - Math.min(...ys));
    const x = (cx - CX) * S, z = (cy - CY) * S;
    return { nome:f.name, cams:[ { pos:[x, 1.6, z], tgt:lungo ? [x + 5, 1.1, z] : [x, 1.1, z + 5] },
                                 { pos:[x, 1.6, z], tgt:lungo ? [x - 5, 1.1, z] : [x, 1.1, z - 5] } ] };
  });
}

export async function controlloGrafica(env, soglie){
  const r = esito('Qualità grafica (farfallio)');
  const s = soglie.grafica;
  const errori = [];
  const { ctx, page } = await apri(env, { viewport:{ width:800, height:500 } }, { qualita:'bassa', errori });
  try {
    await page.goto(env.base, { waitUntil:'load' }); await pronta(page);

    /* 1. facce sovrapposte in tutta la scena visibile (casa, palazzo, quartiere) */
    const geo = await page.evaluate(cercaFacceSovrapposte, s.facce);
    r.misure.push({ nome:'triangoli controllati', valore:geo.triangoli });
    /* i punti già noti sono in farfallio-noti.json (piano + posizione) e non bloccano il rilascio; un punto nuovo sì.
       Un punto è «noto» se sta nello stesso piano (entro 1 cm) e a meno di 1 m da uno della lista. Dopo aver sistemato o accettato: npm run collaudo -- grafica --aggiorna-noti */
    const noti = leggiNoti();
    const noto = x => noti.some(k => k.nk === x.nk && Math.abs(k.d - x.dp) < 0.01 &&
      Math.hypot(k.p[0] - x.dove[0], k.p[1] - x.dove[1], k.p[2] - x.dove[2]) < 1);
    const nuovi = geo.righe.filter(x => !noto(x));
    const sistemati = noti.filter(k => !geo.righe.some(x => x.nk === k.nk && Math.abs(k.d - x.dp) < 0.01 &&
      Math.hypot(k.p[0] - x.dove[0], k.p[1] - x.dove[1], k.p[2] - x.dove[2]) < 1));
    const casa = geo.righe.filter(x => !x.gruppi.every(g => g === 'palazzo e quartiere'));
    r.misure.push({ nome:'punti con facce sovrapposte nella casa', valore:casa.length, nota:'nel palazzo e nel quartiere: ' + (geo.righe.length - casa.length) });
    r.misure.push({ nome:'punti nuovi (non in farfallio-noti.json)', valore:nuovi.length, soglia:0 });
    if (sistemati.length) r.misure.push({ nome:'punti noti ora sistemati', valore:sistemati.length, nota:'aggiorna la lista con --aggiorna-noti' });
    r.misure.push({ nome:'precisione profondità a 10 m / 30 m', valore:geo.minMm10 + ' / ' + geo.minMm30 + ' mm', nota:'near ' + geo.near + ' m' });
    r.dettagli.facce = geo.righe;
    const descr = x => `${x.stanza}${x.arredo ? ', vicino a ' + x.arredo : ''}: ${x.mat.join(' contro ')} (${x.gruppi.join(' + ')}), ${x.areaCm2} cm², distanza ${x.sepMm} mm, punto ${x.dove.join(' ')}`;
    nuovi.slice(0, 15).forEach(x => r.problemi.push('facce sovrapposte nuove: ' + descr(x)));
    if (nuovi.length > 15) r.problemi.push(`… e altri ${nuovi.length - 15} punti nuovi con facce sovrapposte (elenco completo nel resoconto)`);
    if (noti.length - sistemati.length > 0) r.avvisi.push(`${noti.length - sistemati.length} punti con facce sovrapposte già noti, da sistemare (elenco nel resoconto)`);
    if (process.argv.includes('--aggiorna-noti')){ scriviNoti(geo.righe.map(x => ({ nk:x.nk, d:x.dp, p:x.dove, cosa:x.stanza + ': ' + x.gruppi.join(' + ') }))); r.avvisi.push('farfallio-noti.json aggiornato con ' + geo.righe.length + ' punti'); }
    if (geo.minMm30 > s.facce.distanzaMm)
      r.avvisi.push(`a 30 m la profondità distingue solo superfici distanti più di ${geo.minMm30} mm: alza il «near» della camera o separa di più le facce`);

    /* 2. immagine: vista d'insieme, pianta e ogni stanza */
    const viste = [];
    viste.push({ nome:'prospettiva', prep: async () => { await clic(page, '[data-mode=orbit]'); await ferma(page); } });
    viste.push({ nome:'pianta', prep: async () => { await clic(page, '[data-mode=plan]'); await ferma(page); } });
    const stanze = await page.evaluate(posizioniStanze);
    let peggio = { quota:0 };
    for (const v of viste){
      await v.prep();
      const x = await page.evaluate(provaImmagine, { passo:s.immagine.passoMm / 1000, salto:s.immagine.salto });
      x.nome = v.nome; if (x.quota > peggio.quota) peggio = x;
      r.dettagli[v.nome] = x.quota;
      salva(r, 'farfallio-' + v.nome, x.foto);
      if (x.quota > s.immagine.quotaMassima) r.problemi.push(`vista ${v.nome}: ${(x.quota * 100).toFixed(3)}% dei pixel farfallano (massimo ${(s.immagine.quotaMassima * 100).toFixed(3)}%)`);
    }
    await clic(page, '[data-mode=orbit]'); await ferma(page, 300);
    for (const st of stanze){
      for (let k = 0; k < st.cams.length; k++){
        const x = await page.evaluate(provaImmagine, { passo:s.immagine.passoMm / 1000, salto:s.immagine.salto, cam:st.cams[k] });
        if (x.quota > peggio.quota){ peggio = x; peggio.nome = st.nome; }
        if (x.quota > s.immagine.quotaMassima){
          r.problemi.push(`${st.nome} (sguardo ${k + 1}): ${(x.quota * 100).toFixed(3)}% dei pixel farfallano (massimo ${(s.immagine.quotaMassima * 100).toFixed(3)}%)`);
          salva(r, 'farfallio-' + st.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + (k + 1), x.foto);
        }
      }
    }
    r.misure.push({ nome:'pixel instabili, caso peggiore', valore:(peggio.quota * 100).toFixed(3) + '%' + (peggio.nome ? ' (' + peggio.nome + ')' : ''), soglia:(s.immagine.quotaMassima * 100).toFixed(3) + '%' });
  } catch(e){ r.problemi.push('controllo interrotto: ' + e.message.split('\n')[0]); }
  errori.forEach(e => r.problemi.push(e));
  await ctx.close();
  return r;
}

const NOTI = path.join(path.dirname(new URL(import.meta.url).pathname), 'farfallio-noti.json');
function leggiNoti(){ try { return JSON.parse(fs.readFileSync(NOTI, 'utf8')).punti || []; } catch(e){ return []; } }
function scriviNoti(punti){
  fs.writeFileSync(NOTI, '{"nota":"Punti con facce sovrapposte (farfallio) già noti: non bloccano il rilascio. Si rigenera con: npm run collaudo -- grafica --aggiorna-noti",\n "punti":[\n' +
    punti.map(p => '  ' + JSON.stringify(p)).join(',\n') + '\n]}\n');
}

function salva(r, nome, dataUrl){
  const f = path.join(OUT, nome + '.jpg');
  fs.writeFileSync(f, Buffer.from(dataUrl.split(',')[1], 'base64'));
  r.foto.push(path.basename(f));
}
