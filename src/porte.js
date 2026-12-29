import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { $, HEAD, S, X, Z, pointInPoly, st } from './core.js';
import { MAING, camera, scene } from './scene.js';
import { doorColorMat, doorMat, frameMatFor, glassMat, mat } from './materials.js';
import { isH } from './model.js';
import { typing } from './dom.js';
import { spazzata } from './spazio.js';
import { OUTDOOR } from './stanze.js';

/* Porte e porte-finestre: telaio, ante e maniglie, che si aprono e si chiudono. Se sono aperte o chiuse è solo un modo di guardare
   la casa: non fa parte della piantina.
   Ogni porta si costruisce in un sistema suo: x lungo il muro dall'inizio dell'apertura, z attraverso il muro, y in alto, in metri.
   Nei due tipi di muro il verso s = 1 è sempre z negativo. */

const TEL = .04, ANTA = .042, COPRI = .07, TERRA = .066;     /* stipite, spessore dell'anta, coprifilo, filo sopra il pavimento */
const APERTA = 1.4;                                          /* 80°: aperta del tutto, senza toccare un muro accanto */
const maniglia = mat('#b9bdc1', { roughness:.3, metalness:.75 });
const satinato = new THREE.MeshStandardMaterial({ color:'#eef3f2', transparent:true, opacity:.62, roughness:.55, depthWrite:false });

/* un parallelepipedo dato dagli estremi, in qualunque ordine */
function pezzo(x0, x1, y0, y1, z0, z1){
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); const n = g.toNonIndexed(); g.dispose(); return n;      /* come le sagome, per unirli */
}
/* una sagoma nel piano x, y, con un buco se serve, spessa da z0 a z1 */
function sagoma(punti, buco, z0, z1){
  const f = new THREE.Shape(punti.map(p => new THREE.Vector2(p[0], p[1]))); if (buco) f.holes.push(new THREE.Path(buco.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(f, { depth:z1 - z0, bevelEnabled:false }); g.translate(0, 0, z0); return g;
}
const rett = (x0, x1, y0, y1) => [[Math.min(x0, x1), y0], [Math.max(x0, x1), y0], [Math.max(x0, x1), y1], [Math.min(x0, x1), y1]];
/* rettangolo con una finestra: il telaietto di un'anta con il vetro */
const cornice = (x0, x1, y0, y1, a, b, p, q, z0, z1) => sagoma(rett(x0, x1, y0, y1), rett(a, b, p, q), Math.min(z0, z1), Math.max(z0, z1));
function maglia(pezzi, m, ombra){
  const g = pezzi.length > 1 ? mergeGeometries(pezzi) : pezzi[0]; if (g !== pezzi[0]) pezzi.forEach(p => p.dispose());
  const o = new THREE.Mesh(g, m); o.castShadow = ombra !== false; o.receiveShadow = true; return o;
}

/* le maniglie si disegnano solo da vicino: nella vista di tutta la casa sono un pixel, e ognuna costa alla scheda video */
let maniglie = [];
function ferramenta(p){ const m = maglia(p, maniglia, false); m.visible = vicino; maniglie.push(m); return m; }
let vicino = false;
/* un'anta lunga l, da x = 0 verso d (1 o -1), spessa ANTA da z = 0 verso -v. manico: 'leva', 'incasso' o niente.
   battuta: il listello dentro lo spessore che chiude la fessura fra due ante, dove passerebbe un filo di luce che lampeggia */
function anta(l, d, v, alta, m, stile, manico, battuta){
  const g = new THREE.Group(), z0 = 0, z1 = -v * ANTA, y0 = TERRA, y1 = alta, b = (a, c, p, q, r = z0, s = z1) => pezzo(d * a, d * c, p, q, r, s);
  const legno = [];
  if (stile === 'vet'){
    const f = Math.min(.1, l * .2); legno.push(cornice(0, d * l, y0, y1, d * f, d * (l - f), y0 + .22, y1 - .1, z0, z1));
    const vetro = maglia([b(f - .005, l - f + .005, y0 + .215, y1 - .095, z1 * .4, z1 * .6)], satinato, false); g.add(vetro);
  } else {
    legno.push(b(0, l, y0, y1));
    if (stile === 'pan' && l > .3){
      /* due riquadri con la cornice in rilievo, sulle due facce */
      const m0 = .11, c = .022, r = .007;
      [[y0 + .16, .92], [1.12, y1 - .13]].forEach(([p, q]) => [[z0, z0 + v * r], [z1, z1 - v * r]].forEach(([r0, r1]) => {
        legno.push(b(m0, l - m0, p, p + c, r0, r1), b(m0, l - m0, q - c, q, r0, r1), b(m0, m0 + c, p + c, q - c, r0, r1), b(l - m0 - c, l - m0, p + c, q - c, r0, r1)); }));
    }
  }
  if (battuta) legno.push(b(l - .01, l + .01, y0, y1, z1 * .4, z1 * .6));
  g.add(maglia(legno, m));
  if (manico){
    const p = [], y = 1.04, x = l - .06;
    [[z0, v], [z1, -v]].forEach(([f, k]) => {
      if (manico === 'incasso') p.push(b(x - .012, x + .012, y - .09, y + .09, f, f + k * .004));
      else p.push(b(x - .022, x + .022, y - .022, y + .022, f, f + k * .008), b(x - .009, x + .009, y - .009, y + .009, f + k * .008, f + k * .05), b(x - .115, x + .012, y - .009, y + .009, f + k * .04, f + k * .056));
    });
    g.add(ferramenta(p));
  }
  return g;
}

/* le ante di una porta larga L in un muro spesso 2·h: cosa aggiungere e come metterle quando è aperta di k (0 chiusa, 1 aperta) */
function antePorta(o, L, h){
  const m = o.col ? doorColorMat(o.col) : doorMat, v = -(o.s || 1), g = new THREE.Group(), alta = HEAD - TEL - .004, luce = L - 2 * TEL, gioco = .0005;
  const fa = [], cern = o.c === -1 ? -1 : 1, stile = o.st || '';
  const battente = (x, d, l, manico, battuta) => { const a = anta(l - 2 * gioco, d, v, alta, m, stile, manico, battuta); a.position.set(x + d * gioco, 0, v * h); g.add(a); fa.push(k => { a.rotation.y = -v * d * APERTA * k; }); };
  if (o.m === 'scorr' || o.m === 'bin'){
    /* aperta va dalla parte della cerniera, dentro il muro o davanti al muro */
    const fuori = o.m === 'bin', l = fuori ? L + .06 : luce, x0 = fuori ? -.03 : TEL, corsa = (fuori ? L + .02 : luce - .04) * -cern;
    const a = anta(l, cern, v, fuori ? HEAD + .02 : alta, m, stile, 'incasso'), base = cern > 0 ? x0 : x0 + l;
    a.position.set(base, 0, fuori ? v * (h + .02 + ANTA) : v * ANTA / 2); g.add(a);
    fa.push(k => { a.position.x = base + corsa * k; });
  } else if (o.m === 'due'){ battente(TEL, 1, luce / 2, '', true); battente(L - TEL, -1, luce / 2, 'leva'); }
  else if (o.m === 'lib'){
    const d = cern, x = cern > 0 ? TEL : L - TEL, l = luce / 2 - gioco, a = anta(l, d, v, alta, m, stile, ''), b = anta(l, d, v, alta, m, stile, 'incasso');
    a.position.set(x + d * gioco, 0, v * h); b.position.set(d * l, 0, 0); a.add(b); g.add(a);
    fa.push(k => { a.rotation.y = -v * d * APERTA * k; b.rotation.y = 2 * v * d * APERTA * k; });
  }
  else battente(cern > 0 ? TEL : L - TEL, cern, luce, 'leva');
  return { g, fa };
}
/* stipiti e architrave in un pezzo solo, da una faccia all'altra, e un coprifilo per faccia che ci entra: fra due pezzi soltanto
   accostati spuntano righe che lampeggiano */
function telaio(o, L, h){
  const y0 = .03, su = HEAD - TEL, f = h + .012;      /* parte sotto il filo del pavimento, ma non dal fondo del muro */
  const portale = (a, i, alto, z0, z1) => sagoma([[a, y0], [i, y0], [i, alto - COPRI], [L - i, alto - COPRI], [L - i, y0], [L - a, y0], [L - a, alto], [a, alto]], null, z0, z1);
  return [portale(-.004, TEL, su + COPRI, -f, f), portale(TEL - COPRI, TEL - .004, su + .004 + COPRI, h - .004, f + .0004), portale(TEL - COPRI, TEL - .004, su + .004 + COPRI, -f - .0004, .004 - h)];
}
function binario(o, L, h){
  const v = -(o.s || 1), d = o.c === -1 ? 1 : -1, a = d < 0 ? -L - .04 : -.04, b = d < 0 ? L + .04 : 2 * L + .04, z = v * (h + .015);
  return [pezzo(a, b, HEAD + .1, HEAD + .14, z, z + v * .012), pezzo(a, b, HEAD + .03, HEAD + .1, z + v * .03, z + v * .042)];
}

/* dove sta il dentro, per una porta-finestra: dalla parte opposta al balcone (null: due stanze, vale il verso scelto) */
function versoDentro(horiz, c, p){
  const chiuso = q => { const l = st.plan.floors.filter(f => pointInPoly(q[0], q[1], f.pts)); return l.length > 0 && !l.some(f => OUTDOOR.test(f.name)); };
  const su = chiuso(horiz ? [p, c - 9] : [c + 9, p]), giu = chiuso(horiz ? [p, c + 9] : [c - 9, p]);
  return su === giu ? null : su ? 1 : -1;
}
/* telaietto e vetro di un'anta di porta-finestra, da x = 0 verso d, centrata in z */
function antaVetro(l, d, m, manico){
  const g = new THREE.Group(), e = .05, h = .0225, y0 = TERRA, y1 = HEAD - .052, b = (a, c, p, q, r = h) => pezzo(d * a, d * c, p, q, -r, r);
  g.add(maglia([cornice(0, d * l, y0, y1, d * e, d * (l - e), y0 + e + .02, y1 - e, -h, h)], m));
  const v = maglia([b(e, l - e, y0 + e + .02, y1 - e, .006)], glassMat, false); v.receiveShadow = false; g.add(v);
  if (manico) g.add(ferramenta([-1, 1].map(k => pezzo(d * (l - .035), d * (l - .017), .98, 1.12, k * h, k * (h + .03)))));
  return g;
}
function anteVetrate(o, L, n, dentro){
  const m = frameMatFor(o.fc), g = new THREE.Group(), fa = [], ferme = [], F = .06, luce = L - 2 * F, v = -(dentro || o.s || 1);
  if (n <= 2 && o.m !== 'scorr'){
    const una = (x, d, l, man) => { const q = new THREE.Group(), a = antaVetro(l, d, m, man); a.position.z = -v * .0225; q.add(a); q.position.set(x, 0, v * .0225); g.add(q); fa.push(k => { q.rotation.y = -v * d * APERTA * k; }); };
    if (n === 1) una(F, 1, luce, true); else { una(F, 1, luce / 2, true); una(L - F, -1, luce / 2, false); }
  } else {
    /* scorrevole: due binari, le ante centrali vanno sopra quelle accanto */
    const passo = luce / Math.max(2, n), quanti = Math.max(2, n), mobili = quanti >= 4 ? [[quanti / 2 - 1 | 0, -1], [quanti / 2 | 0, 1]] : quanti === 3 ? [[1, -1]] : [[1, -1]];
    for (let i = 0; i < quanti; i++){
      const mob = mobili.find(q => q[0] === i), da = Math.max(0, i * passo - .025), a = antaVetro(Math.min(luce, (i + 1) * passo + .025) - da, 1, m, !!mob);
      /* le ante che si muovono stanno sul binario di dentro */
      a.position.set(F + da, 0, mob ? v * .026 : -v * .026);
      if (mob){ const x = a.position.x; g.add(a); fa.push(k => { a.position.x = x + mob[1] * (passo - .02) * k; }); } else ferme.push(a);
    }
  }
  return { g, fa, ferme };
}

/* ---------- aperte e chiuse ---------- */
const CHIAVE = 'piantina-porte-chiuse';
let chiuse = false; try { chiuse = localStorage.getItem(CHIAVE) === '1'; } catch(_){}
/** @typedef {{ k:string, pf:boolean, x:number, z:number, ax:number, az:number, L:number, v:number, a:number, sola:boolean, metti:(k:number) => void }} Porta */
/** @type {Porta[]} */
let porte = [];
const scelte = new Map();                                    /* quelle aperte o chiuse a mano, anche dopo aver ricostruito la casa */
const nome = (h, c, p) => (h ? 'h' : 'v') + c.toFixed(1) + '|' + p.toFixed(1);
const diSolito = pf => pf || chiuse ? 0 : 1;

/** costruisce la porta o porta-finestra o (con lo e hi) nel muro sull'asse c, spesso t (px). fissa: si può aprire solo nella casa principale */
function costruisciPorta(o, horiz, c, t, dove, n){
  const L = (o.hi - o.lo) * S, h = t * S / 2, pf = o.t === 'pf', g = new THREE.Group();
  g.position.set(X(horiz ? o.lo : c), 0, Z(horiz ? c : o.lo)); g.rotation.y = horiz ? 0 : -Math.PI / 2; g.updateMatrix();
  const { g:mobile, fa, ferme } = pf ? anteVetrate(o, L, n, versoDentro(horiz, c, o.p)) : { ...antePorta(o, L, h), ferme:[] };
  /* i pezzi fermi vanno sciolti fra quelli del muro, che si fondono per materiale (prestazioni.js) */
  const fermi = ferme.slice();
  if (!pf){ fermi.push(maglia(telaio(o, L, h), o.col ? doorColorMat(o.col) : doorMat)); if (o.m === 'bin') fermi.push(maglia(binario(o, L, h), maniglia)); }
  fermi.forEach(q => { q.updateMatrixWorld(true); q.traverse((/** @type {any} */ x) => { if (!x.isMesh) return; const y = new THREE.Mesh(x.geometry, x.material); y.castShadow = x.castShadow; y.receiveShadow = x.receiveShadow; y.applyMatrix4(x.matrixWorld); y.applyMatrix4(g.matrix); dove.add(y); }); });
  const k = nome(horiz, c, o.p), principale = dove === MAING.w, a = scelte.has(k) ? scelte.get(k) : diSolito(pf), metti = q => { const e = q * q * (3 - 2 * q); fa.forEach(f => f(e)); };
  metti(a); g.add(mobile); g.userData.porta = k; dove.add(g);
  if (principale) porte.push({ k, pf, x:X(horiz ? o.p : c), z:Z(horiz ? c : o.p), ax:horiz ? 1 : 0, az:horiz ? 0 : 1, L, v:a, a, sola:false, metti });
}
function svuotaPorte(){ porte = []; maniglie = []; }

function muovi(p, a, aMano){ p.a = a; p.sola = !aMano; if (aMano) scelte.set(p.k, a); st.redraw = Math.max(st.redraw, 4); }
const trova = k => porte.find(p => p.k === k);
/** apre o chiude la porta scelta nell'editor */
function giraPorta(w, o){ const h = isH(w), p = trova(nome(h, h ? w.y1 : w.x1, o.p)); if (p) muovi(p, p.a ? 0 : 1, true); }
const eAperta = (w, o) => { const h = isH(w), p = trova(nome(h, h ? w.y1 : w.x1, o.p)); return !!p && p.a > 0; };
/** un tocco su un'anta nella vista di casa: la apre o la chiude */
function toccaPorta(raggio){
  const q = raggio.intersectObjects([MAING.w].concat(MAING.u.visible ? [MAING.u] : []), true)[0]; let o = q && q.object;
  while (o && !o.userData.porta) o = o.parent;
  const p = o && trova(o.userData.porta); if (!p) return false;
  muovi(p, p.a ? 0 : 1, true); return true;
}
function tutteChiuse(on){
  chiuse = on; try { localStorage.setItem(CHIAVE, on ? '1' : '0'); } catch(_){}
  scelte.clear(); porte.forEach(p => muovi(p, diSolito(p.pf), false)); porte.forEach(p => { p.sola = false; });
}

/* ---------- camminando ---------- */
const bottone = $('btnPorta'), dir = new THREE.Vector3(); let vicina = /** @type {Porta | null} */ (null);
/* quanto è lontana di traverso e di quanto si è fuori dalla luce, lungo il muro */
const posto = p => { const dx = p.x - camera.position.x, dz = p.z - camera.position.z; return { dx, dz, d:Math.hypot(dx, dz), lungo:Math.abs(dx * p.ax + dz * p.az), traverso:Math.abs(dx * p.az + dz * p.ax) }; };
function camminando(vel){
  let m = null, md = 2.1; camera.getWorldDirection(dir);
  porte.forEach(p => {
    const q = posto(p);
    /* si apre da sola quando le si va incontro, e si richiude alle spalle */
    if (!p.a && q.traverso < 1.3 && q.lungo < p.L / 2 + .25 && vel.x * q.dx + vel.z * q.dz > .25 * q.d) muovi(p, 1, false);
    else if (p.a && p.sola && q.d > 2.4) muovi(p, 0, false);
    if (q.d < md && (dir.x * q.dx + dir.z * q.dz) > .5 * q.d){ m = p; md = q.d; }
  });
  mostra(m);
}
function mostra(p){
  vicina = p; const t = p ? (p.a ? 'Chiudi la porta' : 'Apri la porta') : ''; if (bottone.dataset.t === t) return;
  bottone.dataset.t = t; bottone.hidden = !p; if (p) bottone.querySelector('span').textContent = t;
}
const usaVicina = () => { if (vicina) muovi(vicina, vicina.a ? 0 : 1, true); };
bottone.addEventListener('click', usaVicina);
window.addEventListener('keydown', e => { if (st.mode === 'walk' && !e.repeat && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'e' && !typing(e.target)) usaVicina(); });
$('optPorte').checked = chiuse; $('optPorte').addEventListener('change', () => tutteChiuse($('optPorte').checked));

/* le ombre seguono l'anta: sul telefono solo quando si ferma, rifarle a ogni passo lo farebbe scattare */
const DITO = matchMedia('(pointer:coarse)').matches; let giro = 0;
function porteFrame(dt, vel){
  if (st.mode === 'walk' && !st.editing) camminando(vel); else if (vicina || !bottone.hidden) mostra(null);
  const v = st.mode === 'walk' || st.vista3; if (v !== vicino){ vicino = v; maniglie.forEach(m => { m.visible = v; }); st.redraw = Math.max(st.redraw, 3); }
  let mosse = false, ferme = false;
  porte.forEach(p => { if (p.v === p.a) return; const d = dt / .6; p.v = p.a > p.v ? Math.min(p.a, p.v + d) : Math.max(p.a, p.v - d); p.metti(p.v); mosse = true; if (p.v === p.a) ferme = true; });
  if (mosse){ st.redraw = Math.max(st.redraw, 3); if (ferme || !DITO && ++giro % 5 === 0) st.shadowDirty = true; }
  archi();
}

/* ---------- sulla pianta: l'arco che fa l'anta, come nei disegni ---------- */
const archiG = new THREE.Group(); scene.add(archiG); archiG.visible = false;
/* bianco: i pavimenti sono quasi tutti scuri */
const gesso = new THREE.MeshBasicMaterial({ color:'#ffffff', transparent:true, opacity:.8, depthWrite:false, side:THREE.DoubleSide, toneMapped:false });
let archiRev = -1;
function archi(){
  archiG.visible = !st.cmpId && (st.mode === 'plan' || st.editing);
  if (!archiG.visible || archiRev === st.rev) return;
  archiRev = st.rev; archiG.children.slice().forEach((/** @type {any} */ m) => { m.geometry.dispose(); archiG.remove(m); });
  const pos = [], tratto = (a, b) => { const dx = X(b[0]) - X(a[0]), dz = Z(b[1]) - Z(a[1]), l = Math.hypot(dx, dz) || 1, nx = -dz / l * .014, nz = dx / l * .014, y = .078;
    const A = [X(a[0]) + nx, y, Z(a[1]) + nz], B = [X(b[0]) + nx, y, Z(b[1]) + nz], C = [X(b[0]) - nx, y, Z(b[1]) - nz], D = [X(a[0]) - nx, y, Z(a[1]) - nz]; pos.push(...A, ...B, ...C, ...A, ...C, ...D); };
  st.plan.walls.forEach(w => w.ops.forEach(o => { if (o.t === 'door') spazzata(w, o).forEach(q => { for (let i = 0; i < q.arco.length - 1; i++) tratto(q.arco[i], q.arco[i + 1]); }); }));
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.Mesh(g, gesso); m.renderOrder = 4; archiG.add(m);
}

export { costruisciPorta, eAperta, giraPorta, porteFrame, svuotaPorte, toccaPorta, tutteChiuse };
