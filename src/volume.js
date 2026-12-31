import * as THREE from 'three';
import { H, S, X, Z, pointInPoly, polyArea, st } from './core.js';
import { FURN, furnOptions } from './furniture.js';
import { floorElev } from './build.js';
import { variantPlan } from './model.js';
import { renderer } from './scene.js';
import { CD, TONI, coloreLuce, forza, quanto } from './luci.js';
import { aggiungi, griglia, nuovoVolume, rimbalzi, scrivi } from './volumeluce.js';

/* La luce delle lampade sulla scheda video.

   Una luce di three.js costa a ogni punto dello schermo, anche dove non arriva, e passa i muri: con quaranta lampade e strisce LED
   non si può. Qui le sommo tutte in una griglia 3D (volumeluce.js) e ogni materiale legge da lì luce e verso con due sole letture,
   quante che siano le lampade. In qualità Alta i lampadari restano luci vere, che fanno le ombre; sul telefono stanno tutti nella griglia. */

/* oggetti semplici e non Vector3: three li passa per riferimento a tutti i materiali (vedi riflessi.js) */
const on = { x:0, y:1, z:.1 }, vmin = { x:0, y:0, z:0 }, vinv = { x:1, y:1, z:1 }, meta = { x:1, y:0, z:0 };
function immagine(tipo){
  const t = new THREE.Data3DTexture(tipo === THREE.HalfFloatType ? new Uint16Array(4) : new Uint8Array(4), 1, 1, 1);
  t.format = THREE.RGBAFormat; t.type = tipo; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  /* three copia le texture per ogni materiale (UniformsUtils.clone guarda isTexture): così resta una sola per tutti */
  /** @type {any} */ (t).isTexture = false;
  /* arrivata nella scheda video, la copia in memoria (una dozzina di MB) non serve più */
  t.onUpdate = () => { if (t.image.width > 1){ t.source.dataReady = false; t.image.data = null; } };
  return t;
}
const luceT = immagine(THREE.HalfFloatType), versoT = immagine(THREE.UnsignedByteType);
const phys = /** @type {any} */ (THREE.ShaderLib.physical.uniforms);
Object.assign(phys, { lvOn:{ value:on }, lvMin:{ value:vmin }, lvInv:{ value:vinv }, lvMeta:{ value:meta }, lvLuce:{ value:luceT }, lvVerso:{ value:versoT } });
const chunk = /** @type {any} */ (THREE.ShaderChunk);
chunk.lights_pars_begin += `
#ifdef STANDARD
  uniform vec3 lvOn, lvMin, lvInv, lvMeta;
  uniform highp sampler3D lvLuce; uniform highp sampler3D lvVerso;
#endif
`;
chunk.lights_fragment_maps = `
#if defined( STANDARD ) && defined( RE_IndirectDiffuse )
  if ( lvOn.x > 0. ) {
    vec3 lvN = normalize( ( vec4( nonPerturbedNormal, 0. ) * viewMatrix ).xyz );
    /* un passo fuori dalla superficie: dentro il muro c'è anche la stanza accanto */
    vec3 lvP = ( ( vec4( - vViewPosition, 0. ) * viewMatrix ).xyz + cameraPosition + lvN * lvOn.z - lvMin ) * lvInv;
    if ( all( greaterThan( lvP, vec3( 0. ) ) ) && all( lessThan( lvP, vec3( 1. ) ) ) ) {
      lvP.z = lvP.z * lvMeta.x + lvMeta.y;
      vec4 lvL = texture( lvLuce, lvP ); vec3 lvD = texture( lvVerso, lvP ).xyz * 2. - 1.; float lvQ = min( 1., length( lvD ) );
      IncidentLight lvLuceDa; lvLuceDa.visible = true; lvLuceDa.color = lvL.rgb * lvQ * lvOn.x; lvLuceDa.direction = normalize( ( viewMatrix * vec4( lvD + vec3( 0., 1e-4, 0. ), 0. ) ).xyz );
      if ( lvQ > .02 ) RE_Direct( lvLuceDa, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      float lvM = max( lvL.r, max( lvL.g, lvL.b ) );
      irradiance += lvOn.x * ( lvL.rgb * ( 1. - lvQ ) * .3 + lvL.a * lvOn.y * lvL.rgb / max( lvM, 1e-4 ) );
    }
  }
#endif
` + chunk.lights_fragment_maps;

/* ------------------------- Che luci ci sono ------------------------- */
const lineare = c => { const k = new THREE.Color(c), m = Math.max(k.r, k.g, k.b) || 1; return [k.r / m, k.g / m, k.b / m]; };
const fuori = f => /balcon|veranda|terrazz/i.test(f.name);
/** le sorgenti di un arredo, in metri nella casa */
function sorgentiDi(f){
  const d = FURN[f.type]; if (!d || !d.luce) return [];
  const o = furnOptions(f), k = forza(o); if (!k) return [];
  const t = f.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), base = floorElev(f.x, f.y) + (d.z || 0), x0 = X(f.x), z0 = Z(f.y);
  const gira = (x, z) => [x * c - z * s, x * s + z * c];
  return d.luce.s(f.w, f.d, f.h, o).map(q => { const [x, z] = gira(q.x, q.z), col = coloreLuce(f, d, o, q);
    return { p:[x0 + x, base + q.y, z0 + z], cd:q.lm * CD * k, col, cl:d.luce.cl, n:q.n || 1, dir:q.dir && [gira(q.dir[0], q.dir[2])[0], q.dir[1], gira(q.dir[0], q.dir[2])[1]],
      len:q.len, asse:q.len ? q.asse === 'y' ? [0, 1, 0] : q.asse === 'z' ? [gira(0, 1)[0], 0, gira(0, 1)[1]] : [c, 0, s] : null }; });
}
/** Le luci di una versione: generali (il lampadario di ogni stanza, o una luce al centro se non c'è niente) e tutte le altre.
    @returns {{ generali:any[], altre:any[] }} */
function luciDi(plan){
  const generali = [], presi = new Set(), accesi = plan.furniture.map(f => ({ f, d:FURN[f.type] })).filter(q => q.d && q.d.luce);
  plan.floors.filter(f => f.m !== 'ascensore' && !/scale/i.test(f.name)).forEach(f => {
    const a = polyArea(f.pts) * S * S; if (a <= 1.2) return;
    const est = fuori(f), qui = accesi.filter(q => pointInPoly(q.f.x, q.f.y, f.pts)), gen = est ? [] : qui.filter(q => q.d.luce.gen !== undefined);
    const tot = est ? 1.2 : 2.2 + Math.min(a, 30) * .12, voce = (x, y, z, k, o) => generali.push({ p:[X(x), z, Z(y)], cd:tot * k, col:TONI[''].l, cl:'sof', n:1, out:est, a, ...o });
    if (gen.length){
      gen.forEach((q, i) => { presi.add(q.f.id); const o = furnOptions(q.f), z = (q.d.z || 0) + q.d.luce.gen, molte = gen.length > 1 ? 1.3 / gen.length : 1;
        voce(q.f.x, q.f.y, z, molte * (z < 2 ? .6 : 1) * forza(o), { col:coloreLuce(q.f, q.d, o), cl:q.d.luce.cl, vera:i < 2 }); });
      return;
    }
    /* senza lampadario: se le altre lampade bastano fanno loro la luce, se no ne metto una al centro (due nelle stanze lunghe) */
    if (qui.some(q => q.d.luce.lampada) && (est || qui.reduce((t, q) => t + q.d.luce.s(q.f.w, q.f.d, q.f.h, furnOptions(q.f)).reduce((u, s) => u + s.lm, 0), 0) > 750)) return;
    const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    let cx = 0, cy = 0; f.pts.forEach(p => { cx += p[0] / f.pts.length; cy += p[1] / f.pts.length; });
    const z = est ? 2.2 : H - .35, due = !est && Math.max(w, d) > 2.6 * Math.min(w, d) && a > 6;
    (due ? w > d ? [[cx - w/4, cy], [cx + w/4, cy]] : [[cx, cy - d/4], [cx, cy + d/4]] : [[cx, cy]]).forEach(q => voce(q[0], q[1], z, due ? .65 : 1, { vera:true }));
  });
  generali.sort((p, q) => q.a - p.a);
  return { generali, altre:accesi.filter(q => !presi.has(q.f.id)).flatMap(q => sorgentiDi(q.f)) };
}

/* ------------------------- Preparazione, un pezzo per fotogramma ------------------------- */
const PASSO = { alta:.11, media:.15, bassa:.2 };
let lavoro = /** @type {Generator | null} */ (null), fatta = '', visto = '', versione = 0;
function* prepara(casi, passo, scena){
  const n = casi.length; let luce = null, verso = null, g = null;
  for (let i = 0; i < n; i++){
    const { plan, sorg } = casi[i]; if (!g) g = griglia(plan, passo); yield;
    const v = nuovoVolume(g), punti = [];
    sorg.forEach(s => { const cd = s.cd * quanto(scena, s.cl); if (cd < .002) return; const col = lineare(s.col);
      const m = s.len ? Math.max(1, Math.ceil(s.len / .28)) : 1;
      for (let q = 0; q < m; q++){ const t = s.len ? ((q + .5) / m - .5) * s.len : 0; punti.push({ p:s.asse ? s.p.map((x, c) => x + s.asse[c] * t) : s.p, cd:cd / m, col, dir:s.dir, n:s.n, ombra:s.reale }); } });
    for (const q of punti) if (!q.ombra){ aggiungi(v, q.p, q.cd, q.col, q.dir, q.n); yield; }
    const rimb = rimbalzi(plan, punti), tot = g.nx * g.ny * g.nz;
    if (!luce){ luce = new Uint16Array(tot * n * 4); verso = new Uint8Array(tot * n * 4); }
    for (let k = 0; k < g.nz; k += 6){ scrivi(v, rimb, luce, verso, k, Math.min(g.nz, k + 6), i * tot); yield; }
  }
  [[luceT, luce], [versoT, verso]].forEach(([t, data]) => { const im = t.image; if (im.width !== g.nx || im.height !== g.ny || im.depth !== g.nz * n) t.dispose();
    t.image = { data, width:g.nx, height:g.ny, depth:g.nz * n }; t.source.dataReady = true; t.needsUpdate = true; });
  Object.assign(vmin, { x:g.ox, y:g.oy, z:g.oz }); Object.assign(vinv, { x:1 / (g.nx * passo), y:1 / (g.ny * passo), z:1 / (g.nz * passo) });
  on.z = passo * 1.02; meta.x = 1 / n; meta.y = 0; pronto = true;
}
let pronto = false, k = 0, prima = 0;
/* se il telefono toglie la scheda video all'app e poi la ridà, la griglia va rifatta */
renderer.domElement.addEventListener('webglcontextrestored', () => { fatta = visto = ''; st.redraw = Math.max(st.redraw, 20); });
/** nel ciclo di disegno. reali: quante delle luci generali sono luci vere (qualità Alta)
    @returns {boolean} true quando la griglia nuova è appena diventata quella che si vede */
function volumeFrame(qualita, scena, vere){
  const ora = performance.now(), ms = Math.max(4, Math.min(60, (ora - prima) * .22)); prima = ora;      /* un quinto del fotogramma: non si sente */
  const chi = [st.rev, qualita, scena, st.cmpId || '', vere].join('|');
  if (chi !== visto){
    visto = chi;
    const piani = [st.plan]; if (st.cmpId) piani.push(variantPlan(st.cmpId));
    const casi = piani.map(plan => { const l = luciDi(plan); return { plan, sorg:[...l.generali.map(s => ({ ...s, reale:vere && s.vera })), ...l.altre] }; });
    /* spostare un divano non cambia la luce: rifaccio i conti solo se sono cambiati lampade o muri */
    const f = JSON.stringify([casi.map(c => c.sorg), st.plan.walls.map(w => [w.x1, w.y1, w.x2, w.y2, w.k, w.ops.map(o => [o.p, o.w, o.t, o.h, o.z])]), st.plan.columns, st.plan.floors.map(q => q.pts), qualita, scena]);
    if (f !== fatta){ fatta = f; lavoro = prepara(casi, PASSO[qualita] || .15, scena); }
  }
  if (!lavoro) return false;
  let fine = false;
  do { fine = !!lavoro.next().done; } while (!fine && performance.now() - ora < ms);
  if (!fine) return false;
  lavoro = null; versione++; st.redraw = Math.max(st.redraw, 4); on.x = pronto ? k : 0; return true;
}
/** quanto sono accese le luci di casa, 0-1 */
function accendi(v){ k = v; on.x = pronto ? v : 0; }
/** quanta della luce rimbalzata finta resta: in passeggiata la dà già la sonda della stanza */
function rimbalzoFinto(v){ on.y = v; }
/** nel confronto: quale delle due versioni si sta disegnando */
function versioneVista(i){ meta.y = i ? .5 : 0; }
/** disegna senza le luci di casa (miniature: stanno nello stesso punto della casa ma non ci sono) */
function senzaLuci(fn){ const era = on.x; on.x = 0; try { return fn(); } finally { on.x = era; } }
const volumePronto = () => !lavoro && pronto, volumeVersione = () => versione;

export { accendi, luciDi, rimbalzoFinto, senzaLuci, sorgentiDi, versioneVista, volumeFrame, volumePronto, volumeVersione };
