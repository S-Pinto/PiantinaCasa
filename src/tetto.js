import * as THREE from 'three';
import { $, H, S, X, Z, st } from './core.js';
import { MAING, scene } from './scene.js';
import { wallT } from './model.js';
import { mergeStatic } from './prestazioni.js';
import { ambState, rimbalzo } from './ambiente.js';
import { roofBase, roofMatFor } from './contesto.js';

/* Il tetto dell’attico, da mostrare o nascondere: solaio piano sopra le stanze, a quadrotti chiari
   come il resto della copertura del palazzo, muretto bianco sopra i muri perimetrali, il volume
   del vano scala che sale oltre il tetto. Da sotto è il soffitto bianco delle stanze.
   Si nasconde da solo in modifica e con "Pareti basse", perché lì serve vedere dentro. */

const roofG = new THREE.Group();
roofG.visible = false;
scene.add(roofG);
const ROOF_KEY = 'piantina-tetto';
const SLAB = 0.3, PARAPET = 0.75;
let roofOn = false, roofRev = -1, roofVis = null;
try { roofOn = localStorage.getItem(ROOF_KEY) === '1'; } catch(_){}

/* Sotto il soffitto il sole non arriva più: nella realtà la luce entra dalle finestre e rimbalza su muri e
   soffitti chiari. Qui la imito con una luce diffusa che segue quella del cielo e c'è solo quando il tetto è visibile. */
const bounce = new THREE.AmbientLight('#fff2e2', 0);
roofG.add(bounce); ambState.bounce = bounce;
const ceilMat = new THREE.MeshStandardMaterial({ color:'#f4f2ee', roughness:.95, shadowSide:THREE.DoubleSide });
const tileMat = (() => { const t = roofBase.clone(); t.needsUpdate = true; t.repeat.set(0.25, 0.25); return new THREE.MeshStandardMaterial({ map:t, roughness:.95 }); })();

function roofBoxAt(x0, x1, z0, z1, y0, y1, m){
  const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
  b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  b.castShadow = true; b.receiveShadow = true;
  roofG.add(b); return b;
}
/* poligono con ogni lato spostato in fuori di d */
function allarga(pts, d){
  let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });
  const s = a > 0 ? 1 : -1, n = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [s * (q[1] - p[1]) / l, -s * (q[0] - p[0]) / l]; });
  return pts.map((p, i) => { const u = n[(i + n.length - 1) % n.length], v = n[i], k = d / Math.max(.3, 1 + u[0] * v[0] + u[1] * v[1]); return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k]; });
}
function buildRoof(){
  roofRev = st.rev;
  roofG.children.slice().forEach((/** @type {any} */ o) => { if (o === bounce) return; roofG.remove(o); if (o.geometry) o.geometry.dispose(); });
  /* solaio sopra ogni ambiente chiuso (non sui balconi) */
  st.plan.floors.filter(f => !/balcon|terrazz/i.test(f.name) && f.m !== 'ascensore').forEach(f => {
    const sh = new THREE.Shape();
    /* ogni soffitto entra di 1 cm in quelli accanto: accostati a filo si vedeva fra l'uno e l'altro una riga di cielo che lampeggiava */
    allarga(f.pts, .25).forEach((p, i) => { const x = X(p[0]), y = -Z(p[1]); if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); });
    const g = new THREE.ExtrudeGeometry(sh, { depth:SLAB, bevelEnabled:false }); g.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(g, ceilMat); slab.position.y = H; slab.castShadow = true; slab.receiveShadow = true;
    roofG.add(slab);
    const tg = new THREE.ShapeGeometry(sh); tg.rotateX(-Math.PI / 2);
    const top = new THREE.Mesh(tg, tileMat); top.position.y = H + SLAB + 0.005; top.receiveShadow = true;
    roofG.add(top);
  });
  /* muretto bianco sopra i muri perimetrali */
  st.plan.walls.filter(w => w.k === 'e').forEach(w => {
    const t = wallT(w) / 2;
    const x0 = Math.min(w.x1, w.x2) - t, x1 = Math.max(w.x1, w.x2) + t, y0 = Math.min(w.y1, w.y2) - t, y1 = Math.max(w.y1, w.y2) + t;
    roofBoxAt(X(x0), X(x1), Z(y0), Z(y1), H, H + SLAB + PARAPET, ceilMat);
  });
  /* il vano scala e l’ascensore salgono oltre il tetto */
  const vx0 = 294.3, vx1 = 402.5, vy0 = 38, vy1 = 167.1;      /* px della piantina, come il pavimento «Vano scale» */
  roofBoxAt(X(vx0), X(vx1), Z(vy0), Z(vy1), H, H + SLAB + 2.4, ceilMat);
  const cw = (vx1 - vx0) * S + 0.3, cd = (vy1 - vy0) * S + 0.3;
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), roofMatFor(cw, cd));
  cap.rotation.x = -Math.PI / 2; cap.position.set(X((vx0 + vx1) / 2), H + SLAB + 2.41, Z((vy0 + vy1) / 2));
  roofG.add(cap);
  mergeStatic(roofG);
  st.shadowDirty = true;
}

function setRoof(on){
  roofOn = on;
  try { localStorage.setItem(ROOF_KEY, on ? '1' : '0'); } catch(_){}
  $('optRoof').checked = on; st.redraw = Math.max(st.redraw, 10);
}
function initRoof(){
  $('optRoof').addEventListener('change', e => setRoof(e.target.checked));
  setRoof(roofOn);
}
function roofFrame(){
  if (!st.plan) return;
  /* in passeggiata il soffitto c'è sempre: senza, sopra le pareti si vede il cielo e le stanze sembrano scatole piccole */
  const vis = (roofOn || st.mode === 'walk') && !st.editing && MAING.w.scale.y > 0.98;
  if (vis && roofRev !== st.rev) buildRoof();
  /* con la luce delle finestre (passeggiata di giorno) la luce rimbalzata scende: si capisce da dove entra il giorno */
  if (vis) bounce.intensity = rimbalzo(ambState.indoor, ambState.winLit);
  if (vis !== roofVis){ roofVis = vis; roofG.visible = vis; st.shadowDirty = true; }
}

export { initRoof, roofFrame };
