import * as THREE from 'three';
import { CX, CY, H, S, X, Z, pointInPoly, st } from './core.js';
import { MAING, camera, canvas, renderer, scene } from './scene.js';
import { FURN } from './furniture.js';
import { isH, wallRenderEnds, wallT } from './model.js';
import { wallTop } from './materials.js';
import { clearGroup, floorElev } from './build.js';
import { controls, setMode, updateLow } from './views.js';
import { inquadra } from './casa.js';
import { geo } from './gruppi.js';
import { pareti } from './tratti.js';

/* Arredare in 3D. Dentro Arreda la casa si guarda «Dall'alto» o «In 3D»: con una stanza scelta si parte in 3D.
   Qui stanno la vista (i muri verso chi guarda si abbassano, quelli in fondo restano alti) e cosa c'è sotto il puntatore. */

/* ---------- la vista ---------- */
const VISTA_KEY = 'piantina-arreda-vista', POLARE = Math.PI / 2 - .03;
let preferita = true;                                    /* in 3D, finché non si sceglie «Dall'alto» */
try { preferita = localStorage.getItem(VISTA_KEY) !== 'alto'; } catch(_){}

/** passa alla vista 3D o dall'alto senza perdere il mobile scelto */
function vistaArredi(on){
  st.vista3 = on; setMode(on ? 'orbit' : 'plan');
  controls.enableRotate = on; controls.maxPolarAngle = on ? 1.25 : POLARE;      /* mai rasoterra: il pavimento deve restare sotto il puntatore */
  if (st.stanza) inquadra(st.stanza);
  updateLow(); st.overlayDirty = true;
  document.dispatchEvent(new Event('piantina:vista3'));
}
/** scelta con i pulsanti «Dall'alto» e «In 3D»: resta per la prossima volta */
function scegliVista(on){
  preferita = on; try { localStorage.setItem(VISTA_KEY, on ? '3d' : 'alto'); } catch(_){}
  if (st.vista3 !== on) vistaArredi(on);
}
/** entrando in una stanza (o tornando a tutta la casa) */
const vistaPerStanza = (id, serve = !!id) => { const on = serve && preferita; if (st.vista3 !== on) vistaArredi(on); else inquadra(id); };
/** si esce da Arreda: la vista torna quella di sempre */
function chiudiVista(){ st.vista3 = false; controls.maxPolarAngle = POLARE; muriDavanti(); }

/* ---------- muri davanti bassi ---------- */
const BASSO = .5, DENTRO = .22;                          /* altezza dei muri abbassati; quanto dentro la stanza comincia il taglio, oltre lo spessore del muro */
const piani = [new THREE.Plane(new THREE.Vector3(0, -1, 0), BASSO), new THREE.Plane(), new THREE.Plane()];
const tappiG = new THREE.Group(); scene.add(tappiG);
let lato = '', scelto = '', taglio = /** @type {null | { sx:number, sz:number, x:number, z:number }} */ (null);

/* da che parte guarda la camera; cambia solo quando si è girato davvero, non quando si sta di fronte a un muro */
function quadrante(){
  const d = camera.position, t = controls.target, dx = d.x - t.x, dz = d.z - t.z, m = .12 * Math.hypot(dx, dz);
  return { sx:taglio && Math.abs(dx) < m ? taglio.sx : dx >= 0 ? 1 : -1, sz:taglio && Math.abs(dz) < m ? taglio.sz : dz >= 0 ? 1 : -1 };
}
/** un punto (in metri) sta dove i muri sono abbassati? */
const davanti = (x, z) => !!taglio && (x - taglio.x) * taglio.sx > 0 && (z - taglio.z) * taglio.sz > 0;

function muriDavanti(){
  const f = st.vista3 && st.editing && st.editLow && st.stanza && st.plan.floors.find(q => q.id === st.stanza);
  if (!f){ if (lato){ lato = ''; taglio = null; applica(null); clearGroup(tappiG); nascondi(); } return; }
  const q = quadrante(), pts = st.wset && st.wset.floors.includes(f) ? st.wset.floors.flatMap(p => p.pts) : f.pts, xs = pts.map(p => X(p[0])), zs = pts.map(p => Z(p[1]));
  const n = { ...q, x:q.sx > 0 ? Math.min(...xs) + DENTRO : Math.max(...xs) - DENTRO, z:q.sz > 0 ? Math.min(...zs) + DENTRO : Math.max(...zs) - DENTRO };
  /* una parete scelta da colorare resta alta anche se sta in mezzo alla stanza: il taglio comincia davanti a lei */
  if (st.wset && st.wset.parte) st.wset.m.forEach(x => { const w = geo(x[0]), s = x[1] === 'b' ? 1 : -1; if (!w) return; const h = isH(w), v = (h ? Z(w.y1) : X(w.x1)) + s * DENTRO;
    if (h && s === n.sz) n.z = s > 0 ? Math.max(n.z, v) : Math.min(n.z, v); if (!h && s === n.sx) n.x = s > 0 ? Math.max(n.x, v) : Math.min(n.x, v); });
  const k = [n.sx, n.sz, n.x, n.z, st.rev].join('|');
  if (k !== lato){
    lato = k; taglio = n;
    piani[1].set(new THREE.Vector3(-n.sx, 0, 0), n.sx * n.x); piani[2].set(new THREE.Vector3(0, 0, -n.sz), n.sz * n.z);
    tappi(); nascondi(); st.shadowDirty = true; st.redraw = Math.max(st.redraw, 4);
  }
  /* un mobile nascosto scelto dall'elenco torna in vista finché ci si lavora */
  const s = st.sel && st.sel.type === 'furn' ? st.sel.id : ''; if (s !== scelto){ scelto = s; if (!st.drag) nascondi(); }
  applica(piani);
}
/* il taglio vale per i materiali dei muri: un punto sparisce solo se sta sopra BASSO e dalla parte di chi guarda.
   Alcuni materiali sono anche dei pavimenti, che stanno sempre sotto BASSO e quindi non cambiano. */
function applica(v){
  renderer.localClippingEnabled = true;
  MAING.w.traverse((/** @type {any} */ o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
    if (m.clippingPlanes === v) return;
    m.clippingPlanes = v; m.clipIntersection = !!v; m.clipShadows = !!v; m.needsUpdate = true;
  }); });
}
/* un muro tagliato è vuoto dentro: chiudo il taglio, sopra e dove il muro alto finisce */
function tappi(){
  clearGroup(tappiG); const c = taglio;
  const metti = (x0, x1, z0, z1, y0, y1) => { if (x1 - x0 < .005 || z1 - z0 < .005) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), wallTop); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.receiveShadow = true; tappiG.add(m); };
  const solo = (a, b, v, s) => s > 0 ? [Math.max(a, v), b] : [a, Math.min(b, v)];
  const sopra = (x0, x1, y0, y1) => { const [a, b] = solo(X(x0), X(x1), c.x, c.sx), [p, q] = solo(Z(y0), Z(y1), c.z, c.sz); if (b > a && q > p) metti(a, b, p, q, BASSO - .01, BASSO + .002); };
  st.plan.walls.forEach(w => {
    const h = isH(w), t = wallT(w) / 2 + .1, m = h ? w.y1 : w.x1, [a, b] = wallRenderEnds(st.plan.walls, w), alto = w.ops.filter(o => o.t !== 'win').map(o => [o.p - o.w / 2, o.p + o.w / 2]).sort((p, q) => p[0] - q[0]);
    let da = a; const pezzo = (p, q) => { if (q > p) h ? sopra(p, q, m - t, m + t) : sopra(m - t, m + t, p, q); };
    alto.forEach(o => { pezzo(da, o[0]); da = Math.max(da, o[1]); }); pezzo(da, b);
    /* la testa del tratto rimasto alto, se il muro attraversa il confine */
    const v = h ? c.x : c.z, conv = h ? X : Z, altro = h ? Z(m) : X(m), dentro = h ? (altro - c.z) * c.sz > 0 : (altro - c.x) * c.sx > 0;
    if (!dentro || conv(a) >= v || conv(b) <= v || w.ops.some(o => conv(o.p - o.w / 2) < v && conv(o.p + o.w / 2) > v)) return;
    const g = t * S; if (h) metti(v - .004, v + .004, altro - g, altro + g, BASSO, H); else metti(altro - g, altro + g, v - .004, v + .004, BASSO, H);
  });
  st.plan.columns.forEach(q => sopra(q.x0, q.x1, q.y0, q.y1));
  st.plan.rails.forEach(r => { if (r.kind === 'fence') return; const t = (r.kind === 'glazed' ? 5 : 8) / 2;
    for (let i = 0; i < r.pts.length - 1; i++){ const [a, b] = [r.pts[i], r.pts[i + 1]], h = Math.abs(b[1] - a[1]) <= Math.abs(b[0] - a[0]);
      if (h) sopra(Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1] - t, a[1] + t); else sopra(a[0] - t, a[0] + t, Math.min(a[1], b[1]), Math.max(a[1], b[1])); } });
}

/* ---------- arredi che coprirebbero la stanza ----------
   Tende, quadri e pensili dei muri abbassati resterebbero appesi nel vuoto davanti agli occhi; le velette coprono tutto dall'alto. */
const base = f => (FURN[f.type] && FURN[f.type].z) || 0;
const appeso = f => f.type === 'tende' || f.type === 'ledparete' || base(f) >= 1;
function coprente(f){
  if (st.sel && st.sel.type === 'furn' && st.sel.id === f.id || st.drag && st.drag.orig && st.drag.orig.id === f.id) return false;
  if (base(f) > 1.5 && f.w * f.d > 2) return true;
  if (!appeso(f) || !davanti(X(f.x), Z(f.y))) return false;
  const t = f.rot * Math.PI / 180, q = Math.max(f.d / 2 + .15, .2) / S, bx = f.x + Math.sin(t) * q, by = f.y - Math.cos(t) * q;      /* appena dietro lo schienale c'è un muro? */
  return st.plan.walls.some(w => { const g = wallT(w) / 2 + 2; return bx > w.x1 - g && bx < w.x2 + g && by > w.y1 - g && by < w.y2 + g; });
}
let nascosti = '';
function nascondi(){
  const ids = taglio ? st.plan.furniture.filter(coprente).map(f => f.id) : [], k = ids.join('|');
  if (k === nascosti) return;
  nascosti = k; st.nascosti = ids.length ? new Set(ids) : null;
  st.needRebuild = st.needRebuild === true ? true : 'arredi';
}

/* ---------- cosa c'è sotto il puntatore ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), P = new THREE.Vector3(), Q = new THREE.Plane(), M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), B = new THREE.Box3(), R = new THREE.Ray();
function raggio(e){
  const r = canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, camera);
  return ray.ray;
}
/** il punto della piantina sotto il puntatore, su un piano a `quota` metri da terra */
function suPiano(e, quota){
  Q.set(P.set(0, 1, 0), -quota); const q = raggio(e).intersectPlane(Q, new THREE.Vector3());
  return q && q.distanceTo(camera.position) < 120 ? [q.x / S + CX, q.z / S + CY] : null;
}
/** dove il raggio incontra un muro che si vede (Infinity: da nessuna parte) */
function muroDavanti(r){
  let d = Infinity; const basso = st.lowTarget < 1 ? H * st.lowTarget : H;
  st.plan.walls.forEach(w => { const g = wallT(w) / 2;
    B.min.set(X(w.x1 - (isH(w) ? 0 : g)), 0, Z(w.y1 - (isH(w) ? g : 0))); B.max.set(X(w.x2 + (isH(w) ? 0 : g)), basso, Z(w.y2 + (isH(w) ? g : 0)));
    if (!r.intersectBox(B, P)) return;
    if (P.y > BASSO && davanti(P.x, P.z)) return;                      /* qui il muro è abbassato */
    const lungo = isH(w) ? P.x / S + CX : P.z / S + CY;
    if (w.ops.some(o => Math.abs(lungo - o.p) < o.w / 2)) return;      /* da porte e finestre si vede attraverso */
    d = Math.min(d, P.distanceTo(r.origin));
  });
  return d;
}
/** la parete toccata in 3D fra quelle che vanno bene: { id, lato }. Un muro abbassato che si vede da fuori vale per il suo lato
    che va bene; con il dito si prende anche appena accanto. */
function pareteSotto(e, tol, vaBene){
  const r = raggio(e).clone(), alto = st.lowTarget < 1 ? H * st.lowTarget : H;
  const prova = piu => { let best = null, bd = Infinity;
    pareti(st.plan).forEach(w => { const lati = ['a', 'b'].filter(s => vaBene(w.id, s)); if (!lati.length) return;
      const h = isH(w), g = wallT(w) / 2 + piu;
      const tocca = su => { B.min.set(X(w.x1 - (h ? 0 : g)), 0, Z(w.y1 - (h ? g : 0))); B.max.set(X(w.x2 + (h ? 0 : g)), su, Z(w.y2 + (h ? g : 0))); return !!r.intersectBox(B, P); };
      if (!tocca(alto) || P.y > BASSO && davanti(P.x, P.z) && !tocca(BASSO)) return;
      const d = P.distanceTo(r.origin); if (d >= bd) return;
      bd = d; best = { id:w.id, lato:lati.length === 1 ? lati[0] : (h ? P.z < Z(w.y1) : P.x < X(w.x1)) ? 'a' : 'b' }; });
    return best; };
  return prova(0) || prova(Math.min(tol * .5, 5));
}
/** l'arredo toccato in 3D: { id, quota } con l'altezza del punto toccato. Una tenda non copre il mobile che le sta dietro. */
function sottoPuntatore(e, tol){
  const r = raggio(e).clone(), muro = muroDavanti(r), dito = tol * S; let best = null, bd = Infinity;
  st.plan.furniture.forEach(f => {
    if (st.nascosti && st.nascosti.has(f.id)) return;
    M.makeRotationY(-f.rot * Math.PI / 180).setPosition(X(f.x), floorElev(f.x, f.y) + base(f), Z(f.y)); Mi.copy(M).invert();
    /* gli oggetti piccoli si prendono anche appena accanto */
    const g = Math.max(0, dito - Math.min(f.w, f.d) / 2) * .6;
    B.min.set(-f.w / 2 - g, 0, -f.d / 2 - g); B.max.set(f.w / 2 + g, Math.max(.04, f.h), f.d / 2 + g);
    if (!R.copy(r).applyMatrix4(Mi).intersectBox(B, P)) return;
    P.applyMatrix4(M); const vera = P.distanceTo(r.origin);
    if (vera > muro + .1) return;
    const d = vera + (f.type === 'tende' || base(f) > 1.5 && f.w * f.d > 2 ? 100 : f.type === 'pergola' || f.type === 'ombrellone' ? 50 : g ? .15 : 0);
    if (d < bd){ bd = d; best = { id:f.id, quota:P.y }; }
  });
  return best;
}
const stanzaDi = f => st.plan.floors.find(q => q.name && pointInPoly(f.x, f.y, q.pts));

export { base, chiudiVista, muriDavanti, pareteSotto, scegliVista, sottoPuntatore, stanzaDi, suPiano, vistaArredi, vistaPerStanza };
