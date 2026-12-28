import * as THREE from 'three';
import { $, S, X, Z, st } from './core.js';
import { el } from './dom.js';
import { camera, canvas, editG, scene } from './scene.js';
import { FURN } from './furniture.js';
import { floorElev } from './build.js';
import { attorno, fmtLen, furnHalf, rightAngle, selItem } from './editor.js';
import { scontri } from './spazio.js';
import { base } from './vista3.js';

/* Quello che si vede attorno al mobile su cui si lavora: contorno (verde se ci sta, rosso se no), distanze sul pavimento,
   scritta dell'aggancio e, per un mobile non ancora posato, la sua anteprima in trasparenza. */

const strato = el('div', 'quote'); strato.setAttribute('aria-hidden', 'true'); $('stage').append(strato);

/* ---------- anteprima ---------- */
let sagoma = null, tipo = '';
/** mostra il mobile f nel punto in cui finirebbe (null: niente anteprima) */
function mostraAnteprima(f){
  st.anteprima = f; st.overlayDirty = true; st.redraw = Math.max(st.redraw, 3);
  if (!f || f.type !== tipo){
    if (sagoma){ scene.remove(sagoma); sagoma.traverse(o => { if (o.isMesh){ o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } }); sagoma = null; tipo = ''; }
    if (!f) return;
    const d = FURN[f.type]; sagoma = new THREE.Group(); tipo = f.type;
    d.draw(sagoma, f.w, f.d, f.h, d.c, d.c2, {});
    sagoma.traverse(o => { if (o.isMesh){ const velo = m => { const c = m.clone(); c.transparent = true; c.opacity = Math.min(c.opacity, .82); return c; }; o.material = Array.isArray(o.material) ? o.material.map(velo) : velo(o.material); o.castShadow = false; } });
    scene.add(sagoma);
  }
  sagoma.position.set(X(f.x), floorElev(f.x, f.y) + base(f), Z(f.y)); sagoma.rotation.y = -f.rot * Math.PI / 180;
}

/* ---------- contorno e distanze ---------- */
const VERDE = 0x1fa06e, ROSSO = 0xd43a1f, ROSA = 0xc4186a;
const linea = c => new THREE.MeshBasicMaterial({ color:c, transparent:true, depthTest:false });
/** la gabbia attorno al mobile, in 3D */
function gabbia(f, c){
  const g = new THREE.Group(), w = f.w + .05, d = f.d + .05, h = f.h + .03, s = .022, m = new THREE.MeshBasicMaterial({ color:c });
  const asta = (a, b, e, x, y, z) => { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, e), m); q.position.set(x, y, z); g.add(q); };
  [0, h].forEach(y => [-1, 1].forEach(k => { asta(w, s, s, 0, y, k * d / 2); asta(s, s, d, k * w / 2, y, 0); }));
  [-1, 1].forEach(i => [-1, 1].forEach(j => asta(s, h, s, i * w / 2, h / 2, j * d / 2)));
  g.position.set(X(f.x), floorElev(f.x, f.y) + base(f) + .015, Z(f.y)); g.rotation.y = -f.rot * Math.PI / 180; editG.add(g);
}
/** @type {{ e:HTMLElement, a:THREE.Vector3, b:THREE.Vector3, su:number, m:THREE.Mesh | null }[]} */
let scritte = [], dove = '';
const scritta = (testo, classe, a, b, su, m) => { const e = el('span', classe, testo); strato.append(e); scritte.push({ e, a, b, su, m }); };

/** chiamata da overlay.js a ogni cambiamento */
function disegnaQuote(){
  strato.textContent = ''; scritte = []; dove = '';
  const it = st.editing && st.level === 'arredi' ? selItem() : null, f = st.editing && (st.anteprima || (it && it.type === 'furn' ? it.obj : null));
  if (!f) return;
  const posa = f === st.anteprima, mosso = posa || !!(st.drag && st.drag.armed);
  const centro = new THREE.Vector3(X(f.x), floorElev(f.x, f.y) + base(f) + f.h, Z(f.y));
  if (st.vista3 || posa) gabbia(f, scontri(st.plan, f).length ? ROSSO : VERDE);
  if (mosso && st.legame) scritta(st.legame, 'lega', centro, centro, 34, null);
  /* accanto al compagno la distanza la dice già la scritta; mentre un dito trascina, coprirebbe solo la vista */
  if (!rightAngle(f.rot) || mosso && (st.legame && !st.pari || st.colDito)) return;
  const c = attorno(f), h = furnHalf(f, f.rot), y = floorElev(f.x, f.y) + .07, oriz = f.rot % 180 === 0;
  /** @type {[string, number, number, number, number][]} */
  const lati = [['w', f.x - h[0], f.y, -1, 0], ['e', f.x + h[0], f.y, 1, 0], ['n', f.x, f.y - h[1], 0, -1], ['s', f.x, f.y + h[1], 0, 1]];
  lati.map(l => ({ l, d:c[l[0]] })).filter(q => q.d !== null && q.d * S > .015 && q.d * S < 6).sort((a, b) => a.d - b.d).forEach(({ l:[k, x, z, ux, uz], d }) => {
    const pari = mosso && st.pari && (oriz ? 'we' : 'ns').includes(k), a = new THREE.Vector3(X(x), y, Z(z)), b = new THREE.Vector3(X(x + ux * d), y, Z(z + uz * d));
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(b.x - a.x) + .02, .01, Math.abs(b.z - a.z) + .02), linea(pari ? ROSA : 0xffffff));
    m.position.copy(a).add(b).multiplyScalar(.5); m.renderOrder = 25; editG.add(m);
    scritta(fmtLen(d), pari ? 'mis pari' : 'mis', a, b, 0, m);
  });
}

/* ---------- le scritte seguono la vista ---------- */
const V = new THREE.Vector3(), M = new THREE.Matrix4();
function quoteFrame(){
  if (!scritte.length){ dove = ''; return; }
  M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const W = canvas.clientWidth, H = canvas.clientHeight, k = M.elements.map(v => v.toFixed(4)).join() + W + 'x' + H + scritte[0].e.textContent;
  if (k === dove && scritte.every(s => s.e.style.transform)) return;
  dove = k;
  const px = p => { V.copy(p).project(camera); return [(V.x + 1) / 2 * W, (1 - V.y) / 2 * H]; };
  const presi = [];
  scritte.forEach(s => {
    const a = px(s.a), b = px(s.b), w = s.e.offsetWidth, h = s.e.offsetHeight;
    const x = Math.min(W - w - 6, Math.max(6, (a[0] + b[0]) / 2 - w / 2)), y = Math.max(6, (a[1] + b[1]) / 2 - h / 2 - s.su);
    /* una scritta sopra un'altra non si legge: resta quella della distanza più piccola */
    const q = [x, y, x + w, y + h], via = !!s.m && (Math.hypot(a[0] - b[0], a[1] - b[1]) < 7 || presi.some(p => q[0] < p[2] && q[2] > p[0] && q[1] < p[3] && q[3] > p[1]));
    s.e.style.visibility = via ? 'hidden' : ''; if (!via) presi.push(q);
    s.e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  });
}

export { disegnaQuote, mostraAnteprima, quoteFrame };
