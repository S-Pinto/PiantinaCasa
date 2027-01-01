import * as THREE from 'three';
import { FURN, furnOptions, separateFaces } from './furniture.js';
import { renderer } from './scene.js';
import { senzaLuci } from './volume.js';
import { st } from './core.js';

/* Miniature degli arredi: lo stesso modello 3D della casa, disegnato da solo in un quadratino. Le uso nel catalogo,
   nella scheda della stanza e nella spesa. Se ne prepara una per fotogramma, solo di quelle che si vedono, e restano in memoria. */

const L0 = 176, A0 = 132;
const scena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, L0 / A0, .05, 60);
const sole = new THREE.DirectionalLight('#fff6ea', 3.1); sole.position.set(-2.2, 4, 3.2);
const cielo = new THREE.HemisphereLight('#ffffff', '#b9b2a6', 2.1); scena.add(cielo, sole);
let rt = null, tela = null, dati = null;
/* da luce lineare a sRGB: nelle immagini fuori schermo three.js non lo fa */
const SRGB = new Uint8ClampedArray(256).map((_, i) => { const v = i / 255; return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055)); });
const fatte = new Map(), coda = [];

/* un arredo, o qualunque cosa sappia costruirsi da sola: { fai, k, grande } (porte e finestre, nella loro scheda) */
const chiave = f => f.fai ? f.k : [f.type, f.w, f.d, f.h, f.col || '', f.col2 || '', f.col3 || '', f.o ? JSON.stringify(f.o) : ''].join('|');
function disegna(f){
  const d = FURN[f.type]; if (!d && !f.fai) return '';
  const L = L0 * (f.grande ? 3 : 1), A = A0 * (f.grande ? 3 : 1);
  if (!rt || rt.width !== L){
    if (rt) rt.dispose();
    rt = new THREE.WebGLRenderTarget(L, A, { samples:4 }); dati = new Uint8Array(L * A * 4);
    tela = document.createElement('canvas'); tela.width = L; tela.height = A;
  }
  const g = f.fai ? f.fai() : new THREE.Group();
  if (!f.fai){ d.draw(g, f.w, f.d, f.h, f.col || d.c, f.col2 || d.c2, furnOptions(f)); separateFaces(g); }
  scena.add(g);
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  /* le cose piatte (tappeti) da più in alto, le lampade appese dal basso (si vede dove fanno luce), quelle a parete quasi di fronte */
  const el = d && d.luce && d.z >= 1.5 ? -.35 : s.y < .12 ? .95 : f.fai ? .1 : s.z < .15 ? .18 : .42, gi = f.fai ? .42 : .55, dir = new THREE.Vector3(Math.sin(gi) * Math.cos(el), Math.sin(el), Math.cos(gi) * Math.cos(el));
  const punti = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) punti.push(new THREE.Vector3(x, y, z));
  cam.near = .02; cam.far = 200; cam.updateProjectionMatrix();
  let lo = .1, hi = 50; const v = new THREE.Vector3();
  for (let i = 0; i < 18; i++){
    const D = (lo + hi) / 2; cam.position.copy(dir).multiplyScalar(D).add(c); cam.lookAt(c); cam.updateMatrixWorld();
    if (punti.every(p => { v.copy(p).project(cam); return v.z < 1 && Math.abs(v.x) < .9 && Math.abs(v.y) < .9; })) hi = D; else lo = D;
  }
  cam.position.copy(dir).multiplyScalar(hi).add(c); cam.lookAt(c); cam.near = Math.max(.02, hi * .1); cam.far = hi * 4; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  /* porte e finestre sono spesso bianche: un po' meno luce, se no si perdono pannelli e stecche */
  sole.intensity = f.fai ? 1.9 : 3.1; cielo.intensity = f.fai ? 1.5 : 2.1;
  const vecchio = renderer.getRenderTarget(), alfa = renderer.getClearAlpha();
  renderer.setRenderTarget(rt); renderer.setClearAlpha(0); renderer.clear(); senzaLuci(() => renderer.render(scena, cam));
  renderer.readRenderTargetPixels(rt, 0, 0, L, A, dati);
  renderer.setRenderTarget(vecchio); renderer.setClearAlpha(alfa);
  scena.remove(g); g.traverse((/** @type {any} */ o) => { if (o.geometry) o.geometry.dispose(); });
  const cx = tela.getContext('2d'), im = cx.createImageData(L, A);
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++){
    const i = ((A - 1 - y) * L + x) * 4, j = (y * L + x) * 4, a = dati[i + 3], k = a ? 255 / a : 0;
    im.data[j] = SRGB[Math.min(255, dati[i] * k) | 0]; im.data[j + 1] = SRGB[Math.min(255, dati[i + 1] * k) | 0]; im.data[j + 2] = SRGB[Math.min(255, dati[i + 2] * k) | 0]; im.data[j + 3] = a;
  }
  cx.putImageData(im, 0, 0);
  return tela.toDataURL('image/png');
}

const vede = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting){ vede.unobserve(e.target); coda.push(e.target); } }), { rootMargin:'120px' });
const pezzo = new WeakMap();
/** l'immagine di un arredo (o di un tipo del catalogo): compare appena è pronta */
function miniatura(f){
  const im = document.createElement('img'); im.alt = ''; im.className = 'mini'; im.width = L0 / 2; im.height = A0 / 2;
  const k = chiave(f);
  if (fatte.has(k)) im.src = fatte.get(k); else { pezzo.set(im, f); vede.observe(im); }
  return im;
}
/** la figura grande di una porta o finestra nella sua scheda; mentre si prepara resta quella di prima */
let ultima = '';
function figuraGrande(k, fai){
  const im = miniatura({ k, fai, grande:true }); im.className = 'provino'; if (!im.getAttribute('src') && ultima) im.src = ultima;
  im.addEventListener('load', () => { ultima = im.src; }); return im;
}
const miniTipo = t => { const d = FURN[t]; return miniatura({ type:t, w:d.w, d:d.d, h:d.h }); };
/* nel ciclo di disegno: una per fotogramma, mai mentre la vista si muove */
function miniFrame(){
  if (!coda.length || st.tween || st.fastMotion || st.velocita || st.mode === 'walk') return;
  let im; do { im = coda.shift(); } while (im && !im.isConnected);
  if (!im) return;
  const f = pezzo.get(im), k = chiave(f);
  if (!fatte.has(k)){ try { fatte.set(k, disegna(f)); } catch(e){ console.error('Miniatura non riuscita', f.type || k, e); fatte.set(k, ''); } }
  if (fatte.get(k)) im.src = fatte.get(k);
}

export { figuraGrande, miniFrame, miniTipo, miniatura };
