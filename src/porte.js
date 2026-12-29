import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { $, HEAD, S, X, Z, pointInPoly, sopraAp, sottoAp, st } from './core.js';
import { MAING, camera, scene } from './scene.js';
import { antaMat, glassMat, infissoMat, mat, parSide, telaioMat } from './materials.js';
import { isH } from './model.js';
import { typing } from './dom.js';
import { spazzata } from './spazio.js';
import { OUTDOOR } from './stanze.js';

/* Porte, finestre e porte-finestre: telaio, ante e maniglie, che si aprono e si chiudono. Se sono aperte o chiuse è solo un modo di guardare
   la casa: non fa parte della piantina.
   Ogni porta si costruisce in un sistema suo: x lungo il muro dall'inizio dell'apertura, z attraverso il muro, y in alto, in metri.
   Nei due tipi di muro il verso s = 1 è sempre z negativo. */

const TEL = .04, ANTA = .042, COPRI = .07, TERRA = .066;     /* stipite, spessore dell'anta, coprifilo, filo sopra il pavimento */
const APERTA = 1.4;                                          /* 80°: aperta del tutto, senza toccare un muro accanto */
const METALLI = { '':mat('#b9bdc1', { roughness:.3, metalness:.75 }), nera:mat('#26282b', { roughness:.55, metalness:.2 }), ottone:mat('#b98f45', { roughness:.32, metalness:.75 }), bianca:mat('#f2f1ee', { roughness:.4 }) };
const OSCURO = mat('#e4e2dc', { roughness:.6 }), oscuri = {}, oscuroMat = c => c ? oscuri[c] || (oscuri[c] = mat(c, { roughness:.6 })) : OSCURO;
const satinato = new THREE.MeshStandardMaterial({ color:'#eef3f2', transparent:true, opacity:.62, roughness:.55, depthWrite:false });
const fume = new THREE.MeshStandardMaterial({ color:'#3a3632', transparent:true, opacity:.58, roughness:.12, metalness:.1, depthWrite:false });
const vetroMat = (v, solito) => ({ tra:glassMat, sat:satinato, fum:fume })[v || solito];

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
  if (m.userData.legno){      /* la venatura è in metri, sempre in verticale */
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) if (Math.abs(n.getX(i)) > .7) u.setXY(i, p.getZ(i), p.getY(i)); else u.setXY(i, p.getX(i), Math.abs(n.getY(i)) > .7 ? p.getZ(i) : p.getY(i));
  }
  const o = new THREE.Mesh(g, m); o.castShadow = ombra !== false; o.receiveShadow = true; return o;
}

/* le maniglie si disegnano solo da vicino: nella vista di tutta la casa sono un pixel, e ognuna costa alla scheda video */
let maniglie = [];
/* tutte le maniglie uguali usano la stessa forma: k dice quale, pezzi la costruisce attorno a (0, 0) la prima volta */
const forme = new Map();
function ferramenta(k, pezzi, mc, x, y){
  if (!forme.has(k)){ const q = maglia(pezzi(), METALLI[''], false); forme.set(k, q.geometry); }
  const m = new THREE.Mesh(forme.get(k), METALLI[mc || '']); m.receiveShadow = true; m.position.set(x, y, 0); m.visible = vicino; maniglie.push(m); return m;
}
let vicino = false;
/* i listelli di un vetro a riquadri (o il traverso) fra a e b, p e q: entrano nella cornice e sono più sottili di lei */
function listelli(b, stile, a, c, p, q, h){
  const out = [], e = .004, w = .012;
  if (stile === 'tra'){ const y = p + (q - p) * .42; return [b(a - e, c + e, y - .03, y + .03, -h, h)]; }
  if (stile !== 'ing') return out;
  const nx = Math.max(1, Math.round((c - a) / .34)), ny = Math.max(2, Math.round((q - p) / .38));
  for (let i = 1; i < nx; i++){ const x = a + (c - a) * i / nx; out.push(b(x - w, x + w, p - e, q + e, -h, h)); }
  for (let i = 1; i < ny; i++){ const y = p + (q - p) * i / ny; out.push(b(a - e, c + e, y - w, y + w, -h * .9, h * .9)); }
  return out;
}
/* un'anta lunga l, da x = 0 verso d (1 o -1), spessa ANTA da z = 0 verso -v. manico: 'leva', 'incasso' o niente.
   battuta: il listello dentro lo spessore che chiude la fessura fra due ante, dove passerebbe un filo di luce che lampeggia */
function anta(l, d, v, alta, m, o, manico, battuta){
  const g = new THREE.Group(), z0 = 0, z1 = -v * ANTA, y0 = TERRA, y1 = alta, b = (a, c, p, q, r = z0, s = z1) => pezzo(d * a, d * c, p, q, r, s);
  const legno = [], stile = o.st;
  if (stile === 'vet' || stile === 'ing'){
    const f = Math.min(.1, l * .2); legno.push(cornice(0, d * l, y0, y1, d * f, d * (l - f), y0 + .22, y1 - .1, z0, z1));
    listelli((a, c, p, q, r, s) => b(a, c, p, q, z1 / 2 + r, z1 / 2 + s), stile, f, l - f, y0 + .22, y1 - .1, .014).forEach(q => legno.push(q));
    const vetro = maglia([b(f - .005, l - f + .005, y0 + .215, y1 - .095, z1 * .4, z1 * .6)], vetroMat(o.v, 'sat'), false); g.add(vetro);
  } else {
    legno.push(b(0, l, y0, y1));
    if (stile === 'dog'){      /* doghe orizzontali in rilievo, con una fuga fra l'una e l'altra */
      const n = Math.round((y1 - y0) / .2), k = (y1 - y0) / n, r = .006;
      for (let i = 0; i < n; i++) [[z0, z0 + v * r], [z1, z1 - v * r]].forEach(([r0, r1]) => legno.push(b(0, l, y0 + i * k + .006, y0 + (i + 1) * k - .006, r0, r1)));
    }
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
    const c = o.mf || '', forma = () => { const p = [], y = 0, x = 0;
    [[z0, v], [z1, -v]].forEach(([f, k]) => {
      if (manico === 'incasso') p.push(b(x - .012, x + .012, y - .09, y + .09, f, f + k * .004));
      else if (c === 'pomo'){ const s = new THREE.SphereGeometry(.027, 14, 10).toNonIndexed(); s.translate(d * x, y, f + k * .05); p.push(b(x - .025, x + .025, y - .025, y + .025, f, f + k * .008), b(x - .009, x + .009, y - .009, y + .009, f + k * .008, f + k * .04), s); }
      else if (c === 'lunga') p.push(b(x - .012, x + .012, y - .35, y + .35, f + k * .035, f + k * .055), ...[-.27, .27].map(q => b(x - .007, x + .007, q - .007, q + .007, f, f + k * .04)));
      else p.push(b(x - .022, x + .022, y - .022, y + .022, f, f + k * .008), b(x - .009, x + .009, y - .009, y + .009, f + k * .008, f + k * .05), b(x - .115, x + .012, y - .009, y + .009, f + k * .04, f + k * .056));
    });
    return p; };
    g.add(ferramenta([manico === 'incasso' ? manico : c, d, v].join(), forma, o.mc, d * (l - .06), 1.04));
  }
  return g;
}

/* le ante di una porta larga L in un muro spesso 2·h: cosa aggiungere e come metterle quando è aperta di k (0 chiusa, 1 aperta) */
function antePorta(o, L, h){
  const m = antaMat(o), v = -(o.s || 1), g = new THREE.Group(), su = sopraAp(o), alta = su - TEL - .004, luce = L - 2 * TEL, gioco = .0005, filo = h + .011;      /* cerniere sul filo del telaio: 1 mm dentro lo stipite: aperta non lascia fessure, che lampeggiano */
  const fa = [], cern = o.c === -1 ? -1 : 1;
  const battente = (x, d, l, manico, battuta) => { const a = anta(l - gioco + .001, d, v, alta, m, o, manico, battuta); a.position.set(x - d * .001, 0, v * filo); g.add(a); fa.push(k => { a.rotation.y = -v * d * APERTA * k; }); };
  if (o.m === 'scorr' || o.m === 'bin'){
    /* aperta va dalla parte della cerniera, dentro il muro o davanti al muro */
    const fuori = o.m === 'bin', l = fuori ? L + .06 : luce, x0 = fuori ? -.03 : TEL, corsa = (fuori ? L + .02 : luce - .04) * -cern;
    const a = anta(l, cern, v, fuori ? su + .02 : alta, m, o, 'incasso'), base = cern > 0 ? x0 : x0 + l;
    a.position.set(base, 0, fuori ? v * (h + .02 + ANTA) : v * ANTA / 2); g.add(a);
    fa.push(k => { a.position.x = base + corsa * k; });
  } else if (o.m === 'due'){ battente(TEL, 1, luce / 2, '', true); battente(L - TEL, -1, luce / 2, 'leva'); }
  else if (o.m === 'lib'){
    const d = cern, x = cern > 0 ? TEL : L - TEL, l = luce / 2 - gioco, a = anta(l, d, v, alta, m, o, ''), b = anta(l, d, v, alta, m, o, 'incasso');
    a.position.set(x - d * .001, 0, v * filo); b.position.set(d * l, 0, 0); a.add(b); g.add(a);
    fa.push(k => { a.rotation.y = -v * d * APERTA * k; b.rotation.y = 2 * v * d * APERTA * k; });
  }
  else battente(cern > 0 ? TEL : L - TEL, cern, luce, 'leva');
  return { g, fa };
}
/* stipiti e architrave in un pezzo solo, da una faccia all'altra, e un coprifilo per faccia che ci entra: fra due
   pezzi soltanto accostati spuntano righe che lampeggiano */
function telaio(o, L, h){
  const y0 = .03, su = sopraAp(o) - TEL, f = h + .012;      /* parte sotto il filo del pavimento, ma non dal fondo del muro */
  const portale = (a, i, alto, z0, z1) => sagoma([[a, y0], [i, y0], [i, alto - COPRI], [L - i, alto - COPRI], [L - i, y0], [L - a, y0], [L - a, alto], [a, alto]], null, z0, z1);
  return [portale(-.004, TEL, su + COPRI, -f, f), portale(TEL - COPRI, TEL, su + COPRI, h - .004, f + .0004), portale(TEL - COPRI, TEL, su + COPRI, -f - .0004, .004 - h)];
}
function binario(o, L, h){
  const v = -(o.s || 1), d = o.c === -1 ? 1 : -1, a = d < 0 ? -L - .04 : -.04, b = d < 0 ? L + .04 : 2 * L + .04, z = v * (h + .015), y = sopraAp(o);
  return [pezzo(a, b, y + .1, y + .14, z, z + v * .012), pezzo(a, b, y + .03, y + .1, z + v * .03, z + v * .042)];
}

/* dove sta il dentro, per una porta-finestra: dalla parte opposta al balcone (null: due stanze, vale il verso scelto) */
function versoDentro(horiz, c, p){
  const chiuso = q => { const l = st.plan.floors.filter(f => pointInPoly(q[0], q[1], f.pts)); return l.length > 0 && !l.some(f => OUTDOOR.test(f.name)); };
  const su = chiuso(horiz ? [p, c - 9] : [c + 9, p]), giu = chiuso(horiz ? [p, c + 9] : [c - 9, p]);
  return su === giu ? null : su ? 1 : -1;
}
/* il telaio fisso di una finestra o porta-finestra: i montanti 2 mm dentro la faccia dei traversi, alla pari si contendevano i pixel */
function telaioFisso(o, L){
  const y0 = sottoAp(o), y1 = sopraAp(o), p = [pezzo(0, .064, y0, y1, -.058, .058), pezzo(L - .064, L, y0, y1, -.058, .058), pezzo(0, L, y1 - .05, y1, -.06, .06)];
  if (y0) p.push(pezzo(0, L, y0, y0 + .05, -.06, .06));
  return maglia(p, infissoMat(o), false);
}
/* telaietto e vetro di un'anta di finestra o porta-finestra, da x = 0 verso d, centrata in z */
function antaVetro(o, l, d, m, manico){
  const g = new THREE.Group(), e = .05, h = .0225, y0 = o.t === 'win' ? sottoAp(o) + .052 : TERRA, y1 = sopraAp(o) - .052, ym = o.t === 'win' ? (y0 + y1) / 2 : 1.05, b = (a, c, p, q, r = h) => pezzo(d * a, d * c, p, q, -r, r), b2 = (a, c, p, q, r, s) => pezzo(d * a, d * c, p, q, r, s);
  g.add(maglia([cornice(0, d * l, y0, y1, d * e, d * (l - e), y0 + e + .02, y1 - e, -h, h), ...listelli(b2, o.st, e, l - e, y0 + e + .02, y1 - e, .013)], m));
  const v = maglia([b(e, l - e, y0 + e + .02, y1 - e, .006)], vetroMat(o.v, 'tra'), false); v.receiveShadow = false; g.add(v);
  if (manico) g.add(ferramenta('infisso,' + d, () => [-1, 1].map(k => pezzo(-.009, .009, -.07, .07, k * h, k * (h + .03))), o.mc, d * (l - .026), ym));
  return g;
}
function anteVetrate(o, L, n, dentro){
  const m = infissoMat(o), win = o.t === 'win', g = new THREE.Group(), fa = [], ferme = [], F = .06, luce = L - 2 * F, v = -(dentro || o.s || 1);
  if (o.m === 'fis'){ for (let i = 0; i < n; i++){ const a = antaVetro(o, luce / n, 1, m, false); a.position.x = F + i * luce / n; ferme.push(a); } }
  else if (win && o.m === 'vas'){
    /* si inclina in dentro dall'alto, con le cerniere in basso */
    const y = sottoAp(o) + .052;
    for (let i = 0; i < n; i++){ const a = antaVetro(o, luce / n, 1, m, true), q = new THREE.Group(); a.position.y = -y; q.add(a); q.position.set(F + i * luce / n, y, 0); g.add(q); fa.push(k => { q.rotation.x = v * .2 * k; }); }
  }
  else if ((win || n <= 2) && o.m !== 'scorr'){
    const una = (x, d, l, man) => { const q = new THREE.Group(), a = antaVetro(o, l, d, m, man); a.position.z = -v * .0225; q.add(a); q.position.set(x, 0, v * .0225); g.add(q); fa.push(k => { q.rotation.y = -v * d * APERTA * k; }); };
    const p = luce / n; for (let i = 0; i < n; i++){ const d = i % 2 ? -1 : 1; una(F + (d > 0 ? i : i + 1) * p, d, p, d > 0); }
  } else {
    /* scorrevole: due binari, le ante centrali vanno sopra quelle accanto */
    const passo = luce / Math.max(2, n), quanti = Math.max(2, n), mobili = quanti >= 4 ? [[quanti / 2 - 1 | 0, -1], [quanti / 2 | 0, 1]] : quanti === 3 ? [[1, -1]] : [[1, -1]];
    for (let i = 0; i < quanti; i++){
      const mob = mobili.find(q => q[0] === i), da = Math.max(0, i * passo - .025), a = antaVetro(o, Math.min(luce, (i + 1) * passo + .025) - da, 1, m, !!mob);
      /* le ante che si muovono stanno sul binario di dentro */
      a.position.set(F + da, 0, mob ? v * .026 : -v * .026);
      if (mob){ const x = a.position.x; g.add(a); fa.push(k => { a.position.x = x + mob[1] * (passo - .02) * k; }); } else ferme.push(a);
    }
  }
  return { g, fa, ferme };
}

/* ---------- oscuranti, sul filo di fuori del muro. e: da che parte è fuori (z), sp: quanto muro libero c'è ai due lati, in metri ---------- */
function oscuranti(o, L, h, e, sp){
  const g = new THREE.Group(), y0 = o.t === 'win' ? sottoAp(o) + .006 : .035, y1 = sopraAp(o) - .003, chiuso = (o.oa || 0) / 100, m = oscuroMat(o.oc);
  if (o.os === 'tap'){
    /* tapparella: due guide e le stecche, da sopra fin dove è scesa */
    const z = e * Math.max(h - .05, .078), p = [pezzo(.006, .032, y0, y1, z - e * .012, z + e * .014), pezzo(L - .032, L - .006, y0, y1, z - e * .012, z + e * .014)], giu = Math.max(.06, (y1 - y0) * chiuso), n = Math.round(giu / .05), k = giu / n;
    p.push(pezzo(.02, L - .02, y1 - giu, y1 - .001, z, z + e * .004));
    for (let i = 0; i < n; i++) p.push(pezzo(.021, L - .021, y1 - (i + 1) * k + .003, y1 - i * k - .002, z - e * .005, z + e * .009));
    g.add(maglia(p, m)); return g;
  }
  /* persiane: due ante a stecche. Aperte stanno contro la facciata; se lì non c'è posto, di traverso */
  const due = L > .75, l = (due ? L / 2 : L) - .006, alt = y1 - y0 - .012, a0 = y0 + .006;
  (due ? [1, -1] : [1]).forEach((d, i) => {
    const p = /** @type {THREE.BufferGeometry[]} */ ([cornice(0, d * l, a0, a0 + alt, d * .055, d * (l - .055), a0 + .08, a0 + alt - .065, 0, -e * .03)]), n = Math.max(2, Math.round((alt - .145) / .05)), passo = (alt - .145) / n;
    for (let j = 0; j < n; j++){ const s = new THREE.BoxGeometry(l - .104, .05, .006); s.rotateX(e * .6); s.translate(d * l / 2, a0 + .08 + (j + .5) * passo, -e * .015); p.push(s.toNonIndexed()); s.dispose(); }
    const q = maglia(p, m), spazio = sp[i] > l + .02; q.position.set(d > 0 ? .004 : L - .004, 0, e * (h + .006)); q.rotation.y = -d * e * Math.PI * Math.min(spazio ? 1 : .5, 1 - chiuso); g.add(q);
  });
  return g;
}

/* ---------- aperte e chiuse ---------- */
const CHIAVE = 'piantina-porte-chiuse';
let chiuse = false; try { chiuse = localStorage.getItem(CHIAVE) === '1'; } catch(_){}
/** @typedef {{ k:string, pf:boolean, win:boolean, x:number, z:number, ax:number, az:number, L:number, v:number, a:number, sola:boolean, metti:(k:number) => void }} Porta */
/** @type {Porta[]} */
let porte = [];
const scelte = new Map();                                    /* quelle aperte o chiuse a mano, anche dopo aver ricostruito la casa */
const nome = (h, c, p) => (h ? 'h' : 'v') + c.toFixed(1) + '|' + p.toFixed(1);
const diSolito = pf => pf || chiuse ? 0 : 1;

/** costruisce la porta, finestra o porta-finestra o (con lo e hi) nel muro sull'asse c, spesso t (px), con sp metri di muro libero ai lati.
    prova: per la figura della scheda, quanto è aperta e da che parte è il dentro */
function costruisciPorta(o, horiz, c, t, dove, n, sp, prova){
  const L = (o.hi - o.lo) * S, h = t * S / 2, win = o.t === 'win', pf = o.t === 'pf' || win, g = new THREE.Group();
  g.position.set(X(horiz ? o.lo : c), 0, Z(horiz ? c : o.lo)); g.rotation.y = horiz ? 0 : -Math.PI / 2; g.updateMatrix();
  const dentro = pf && (prova ? prova.dentro : versoDentro(horiz, c, o.p));
  const { g:mobile, fa, ferme } = pf ? anteVetrate(o, L, n, dentro) : { ...antePorta(o, L, h), ferme:[] };
  /* i pezzi fermi vanno sciolti fra quelli del muro, che si fondono per materiale (prestazioni.js) */
  const fermi = ferme.slice();
  if (!pf){ fermi.push(maglia(telaio(o, L, h), telaioMat(o))); if (o.m === 'bin') fermi.push(maglia(binario(o, L, h), METALLI[o.mc || ''])); }
  else { fermi.push(telaioFisso(o, L)); if (o.os) fermi.push(oscuranti(o, L, h, dentro || o.s || 1, sp)); }
  fermi.forEach(q => { q.updateMatrixWorld(true); q.traverse((/** @type {any} */ x) => { if (!x.isMesh) return; const y = new THREE.Mesh(x.geometry, x.material); y.castShadow = x.castShadow; y.receiveShadow = x.receiveShadow; y.applyMatrix4(x.matrixWorld); y.applyMatrix4(g.matrix); dove.add(y); }); });
  const k = nome(horiz, c, o.p), principale = dove === MAING.w, a = prova ? prova.k : scelte.has(k) ? scelte.get(k) : diSolito(pf), metti = q => { const e = q * q * (3 - 2 * q); fa.forEach(f => f(e)); };
  if (!mobile.children.length) return;      /* vetri fissi: non c'è niente da aprire */
  metti(a); g.add(mobile); g.userData.porta = k; dove.add(g);
  if (principale) porte.push({ k, pf, win, x:X(horiz ? o.p : c), z:Z(horiz ? c : o.p), ax:horiz ? 1 : 0, az:horiz ? 0 : 1, L, v:a, a, sola:false, metti });
}
/** la porta o la finestra da sola in un pezzo di muro, per la figura della scheda (miniature.js): di fronte il lato verso cui si apre,
    o quello di fuori se ha tapparelle o persiane */
function provino(w, o, n){
  const g = new THREE.Group(), t = w.k === 'e' ? 8 : 4, q = Object.assign({}, o, { s:-1, lo:-o.w / 2, hi:o.w / 2 }), a = o.w * S / 2, h = t * S / 2, y0 = sottoAp(o), y1 = sopraAp(o), b = .22, fuori = !!o.os, prima = maniglie, vista = vicino;
  maniglie = []; vicino = true;
  try { costruisciPorta(q, true, 0, t, g, n, fuori ? [9, 9] : [0, 0], { k:o.t === 'door' ? .5 : fuori ? 0 : .35, dentro:fuori ? 1 : -1 }); } finally { maniglie = prima; vicino = vista; }
  const k = o.t === 'door' && (o.m === 'scorr' || o.m === 'bin') ? o.w * S * .6 : fuori && o.os === 'per' ? o.w * S * .55 : b, muro = [pezzo(-a - k, -a, 0, y1 + b, -h, h), pezzo(a, a + k, 0, y1 + b, -h, h), pezzo(-a, a, y1, y1 + b, -h, h)];
  if (y0) muro.push(pezzo(-a, a, 0, y0, -h, h));
  const m = maglia(muro, parSide); m.position.set(X(0), 0, Z(0)); g.add(m); return g;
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
    if (!p.win && !p.a && q.traverso < 1.3 && q.lungo < p.L / 2 + .25 && vel.x * q.dx + vel.z * q.dz > .25 * q.d) muovi(p, 1, false);
    else if (p.a && p.sola && !p.win && q.d > 2.4) muovi(p, 0, false);
    if (q.d < md && (dir.x * q.dx + dir.z * q.dz) > .5 * q.d){ m = p; md = q.d; }
  });
  mostra(m);
}
function mostra(p){
  vicina = p; const t = p ? (p.a ? 'Chiudi la ' : 'Apri la ') + (p.win ? 'finestra' : 'porta') : ''; if (bottone.dataset.t === t) return;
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

export { costruisciPorta, eAperta, giraPorta, porteFrame, provino, svuotaPorte, toccaPorta, tutteChiuse, versoDentro };
