import * as THREE from 'three';
import { $, CX, CY, S, X, Z, clamp, pointInPoly, st } from './core.js';
import { cssVar, typing } from './dom.js';
import { camera, canvas, scene } from './scene.js';
import { doveGuardo, libero, passo, spingiFuori, strada } from './cammino.js';
import { colliders } from './build.js';
import { applyLook } from './views.js';

/* Passeggiata in prima persona: joystick, tastiera, tocco per andare in un punto e minimappa.
   Le collisioni e la ricerca della strada stanno in cammino.js. */

/* ------------------------- Passeggiata ------------------------- */
const EYE = 1.62;
const keys = {};
const toPx = (x,z) => [x/S + CX, z/S + CY];

function roomAt(x,z){
  const p = toPx(x,z);
  for (let i = st.plan.floors.length - 1; i >= 0; i--){
    const f = st.plan.floors[i];
    if (f.name && pointInPoly(p[0], p[1], f.pts)) return f.name;
  }
  return 'Esterno';
}

const AREA = { x0:X(-120), x1:X(820), z0:Z(30), z1:Z(440) };
const dentroArea = p => [clamp(p[0], AREA.x0, AREA.x1), clamp(p[1], AREA.z0, AREA.z1)];
const memoria = { lato:1 };      /* da che parte sto girando attorno a un ostacolo (cammino.js) */

const joy = { x:0, y:0 };
const vel = { x:0, z:0 };
let bob = 0, dragging = false, lx = 0, ly = 0;

function look(dx, dy, k){
  st.yaw -= dx * k;
  st.pitch = clamp(st.pitch - dy * k, -1.25, 1.25);
  applyLook();
}

/* Puntatore sulla scena durante la passeggiata: trascina (o mouse catturato) per guardarsi intorno;
   col dito, un tocco breve porta nel punto toccato. Vale solo il primo dito: un secondo dito faceva saltare la vista. */
let dito = null, tocco = null;
function walkPointerDown(e){
  if (dragging && e.pointerId !== dito) return;
  dragging = true; dito = e.pointerId; lx = e.clientX; ly = e.clientY; if (e.pointerType === 'mouse') canvas.focus();      /* col dito il fuoco disegnava una cornice blu intorno alla scena */
  tocco = e.pointerType === 'mouse' ? null : { x:lx, y:ly, t:performance.now() };
  try { canvas.setPointerCapture(e.pointerId); } catch(_){}
  if (e.pointerType === 'mouse' && !document.pointerLockElement && canvas.requestPointerLock){
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch(_){}
  }
}
function walkPointerMove(e){
  if (document.pointerLockElement === canvas){ look(e.movementX || 0, e.movementY || 0, 0.0022); return; }
  if (!dragging || e.pointerId !== dito) return;
  if (tocco){ if (Math.hypot(e.clientX - tocco.x, e.clientY - tocco.y) < 9) return; tocco = null; if (via) via.guarda = false; }
  look(e.clientX - lx, e.clientY - ly, 0.005); lx = e.clientX; ly = e.clientY;
}
function walkPointerUp(e){
  if (e && e.pointerId !== dito) return;
  dragging = false; dito = null;
  if (tocco && e && e.type === 'pointerup' && st.mode === 'walk' && performance.now() - tocco.t < 350) vaiDove(e.clientX, e.clientY);
  tocco = null;
}

/* ------------------------- Tocca dove vuoi andare ------------------------- */
let via = /** @type {{ punti:[number, number][], guarda:boolean, fermo:number } | null} */ (null);
const segno = new THREE.Mesh(new THREE.RingGeometry(.13, .19, 32), new THREE.MeshBasicMaterial({ color:'#ffffff', transparent:true, opacity:.85, depthWrite:false, toneMapped:false }));
segno.rotation.x = -Math.PI / 2; segno.renderOrder = 3; segno.visible = false; scene.add(segno);
const raggioV = new THREE.Raycaster(), ndc = new THREE.Vector2();
function fermati(){ via = null; segno.visible = false; }
function vaiDove(cx, cy){
  const r = canvas.getBoundingClientRect();
  ndc.set((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2);
  raggioV.setFromCamera(ndc, camera);
  portami(doveGuardo(colliders, raggioV.ray.origin, raggioV.ray.direction));
}
/* cammina da solo fino a un punto (x, z), se ci si arriva */
function portami(p){
  const punti = p && strada(colliders, [camera.position.x, camera.position.z], p, AREA);
  if (!punti){ fermati(); return; }
  const f = punti[punti.length - 1];
  segno.position.set(f[0], .08, f[1]); segno.visible = true;
  via = { punti, guarda:true, fermo:0 };
}
/* velocità (x, z) per seguire la strada; la vista si gira piano verso dove si va */
function segui(dt){
  const x = camera.position.x, z = camera.position.z;
  while (via.punti.length && Math.hypot(via.punti[0][0] - x, via.punti[0][1] - z) < (via.punti.length > 1 ? .18 : .06)) via.punti.shift();
  /* se per mezzo secondo non avanzo, smetto */
  via.fermo = Math.hypot(vel.x, vel.z) > .3 && Math.hypot(x - ultimo.x, z - ultimo.z) < .1 * dt ? via.fermo + dt : 0;
  if (!via.punti.length || via.fermo > .5){ fermati(); return [0, 0]; }
  const dx = via.punti[0][0] - x, dz = via.punti[0][1] - z, d = Math.hypot(dx, dz);
  let v = Math.min(2, via.punti.length > 1 ? 2 : d * 4);
  if (via.guarda && d > .1){
    const e = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - st.yaw), Math.cos(Math.atan2(-dx, -dz) - st.yaw));
    st.yaw += clamp(e * Math.min(1, dt * 5), -2.6 * dt, 2.6 * dt); applyLook();
    v *= clamp(Math.cos(e), .12, 1);      /* prima mi giro, poi vado: camminare di lato confonde */
  }
  return [dx / d * v, dz / d * v];
}
const ultimo = { x:0, z:0 };

const keyMap = { w:'f', arrowup:'f', s:'b', arrowdown:'b', a:'l', d:'r', arrowleft:'tl', arrowright:'tr' };
window.addEventListener('keydown', e => {
  if (typing(e.target)) return;
  if (st.mode !== 'walk') return;
  if (e.key === 'Shift') keys.shift = true;
  const k = keyMap[e.key.toLowerCase()];
  if (k){ keys[k] = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => {
  if (e.key === 'Shift') keys.shift = false;
  const k = keyMap[e.key.toLowerCase()]; if (k) keys[k] = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; joy.x = joy.y = 0; });

(function(){
  const el = $('joy'), kn = $('knob'), R = 40;
  let id = null;
  const upd = e => {
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width/2), dy = e.clientY - (r.top + r.height/2);
    const d = Math.hypot(dx,dy); if (d > R){ dx = dx/d*R; dy = dy/d*R; }
    /* zona morta al centro e risposta dolce: piccoli spostamenti del dito = passi lenti */
    const m = Math.min(d, R) / R, k = m < .12 ? 0 : ((m - .12) / .88) ** 1.3 / m;
    joy.x = dx/R * k; joy.y = dy/R * k; kn.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  };
  el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); upd(e); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) upd(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; kn.style.transform = ''; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
})();

/* Mappa */
const mm = $('mm'), mctx = mm.getContext('2d');
const whereEl = $('where');
const MB = { x0:36, y0:30, x1:696, y1:360 };
function mmScale(){ return Math.min(mm.width/(MB.x1-MB.x0), mm.height/(MB.y1-MB.y0)); }
/* stanze e muri non cambiano mentre si cammina: li disegno una volta su un canvas a parte. Prima la mappa si ridisegnava
   tutta, rileggendo anche i colori della pagina, a ogni fotogramma */
const base = document.createElement('canvas'), scuro = matchMedia('(prefers-color-scheme:dark)');
let baseKey = '', mapKey = '', acc = '';
function drawMap(){
  const W = mm.width, Hh = mm.height, sc = mmScale();
  const ox = (W - (MB.x1-MB.x0)*sc)/2, oy = (Hh - (MB.y1-MB.y0)*sc)/2;
  const mx = px => ox + (px - MB.x0)*sc, my = py => oy + (py - MB.y0)*sc;
  const bk = st.rev + '|' + document.documentElement.dataset.theme + '|' + scuro.matches;
  const mk = bk + '|' + camera.position.x.toFixed(2) + '|' + camera.position.z.toFixed(2) + '|' + st.yaw.toFixed(2);
  if (mk === mapKey) return;
  mapKey = mk;
  if (bk !== baseKey){
    baseKey = bk; base.width = W; base.height = Hh;
    const g = base.getContext('2d'), ink = cssVar('--tinta') || '#16201b'; acc = cssVar('--persiana') || '#14563f';
    g.globalAlpha = .1; g.fillStyle = ink;
    st.plan.floors.forEach(f => {
      g.beginPath();
      f.pts.forEach((p,i) => { if (i === 0) g.moveTo(mx(p[0]), my(p[1])); else g.lineTo(mx(p[0]), my(p[1])); });
      g.closePath(); g.fill();
    });
    for (const b of colliders){
      g.globalAlpha = b.r === 0 ? .3 : .85;      /* più chiaro quello che non ferma */
      const a = toPx(b.x0,b.z0), c = toPx(b.x1,b.z1);
      g.fillRect(mx(a[0]), my(a[1]), Math.max(1.2,(c[0]-a[0])*sc), Math.max(1.2,(c[1]-a[1])*sc));
    }
  }
  mctx.clearRect(0,0,W,Hh);
  mctx.drawImage(base, 0, 0);
  const pp = toPx(camera.position.x, camera.position.z);
  const cx = mx(pp[0]), cy = my(pp[1]), fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), a = Math.atan2(fz,fx);
  mctx.fillStyle = acc; mctx.globalAlpha = .28;
  mctx.beginPath(); mctx.moveTo(cx,cy); mctx.arc(cx,cy,34,a-0.6,a+0.6); mctx.closePath(); mctx.fill();
  mctx.globalAlpha = 1; mctx.beginPath(); mctx.arc(cx,cy,6,0,7); mctx.fill();
}
mm.addEventListener('pointerdown', e => {
  if (st.mode !== 'walk') return;
  const r = mm.getBoundingClientRect(), sc = mmScale(), k = mm.width / r.width;
  const ox = (mm.width - (MB.x1-MB.x0)*sc)/2, oy = (mm.height - (MB.y1-MB.y0)*sc)/2;
  const px = MB.x0 + ((e.clientX - r.left)*k - ox)/sc, py = MB.y0 + ((e.clientY - r.top)*k - oy)/sc;
  /* su un mobile o un muro: nel punto libero più vicino (prima il tocco non faceva nulla) */
  const p = dentroArea(spingiFuori(colliders, X(px), Z(py)));
  if (libero(colliders, p[0], p[1], -.02)){ fermati(); camera.position.x = p[0]; camera.position.z = p[1]; vel.x = vel.z = 0; }
});

function walk(dt){
  const turn = (keys.tr?1:0) - (keys.tl?1:0);
  if (turn){ st.yaw -= turn * 1.8 * dt; applyLook(); }
  let f = (keys.f?1:0) - (keys.b?1:0) - joy.y;
  let r = (keys.r?1:0) - (keys.l?1:0) + joy.x;
  const len = Math.hypot(f,r); if (len > 1){ f /= len; r /= len; }
  const speed = keys.shift ? 4.0 : 2.0;
  const fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), rx = Math.cos(st.yaw), rz = -Math.sin(st.yaw);
  let tx = (fx*f + rx*r) * speed, tz = (fz*f + rz*r) * speed;
  if (via && (len > .05 || turn)) fermati();      /* joystick e tastiera hanno la precedenza */
  if (via) [tx, tz] = segui(dt);
  ultimo.x = camera.position.x; ultimo.z = camera.position.z;
  const k = 1 - Math.exp(-dt * 11);
  vel.x += (tx - vel.x) * k; vel.z += (tz - vel.z) * k;
  const dist = Math.hypot(vel.x, vel.z) * dt;
  if (dist > 1e-5){
    const steps = Math.max(1, Math.ceil(dist / 0.08));
    for (let i=0; i<steps; i++){
      const p = dentroArea(passo(colliders, camera.position.x, camera.position.z, vel.x*dt/steps, vel.z*dt/steps, memoria));
      camera.position.x = p[0]; camera.position.z = p[1];
    }
  }
  const sp = Math.hypot(vel.x, vel.z);
  bob += sp * dt * 3.4;
  camera.position.y = EYE + (sp > .25 ? Math.sin(bob) * 0.012 * Math.min(1, sp/2) : 0);
  drawMap();
  const name = roomAt(camera.position.x, camera.position.z);
  if (whereEl.textContent !== name) whereEl.textContent = name;
}

const inViaggio = () => !!via;

export { EYE, fermati, inViaggio, portami, vel, walk, walkPointerDown, walkPointerMove, walkPointerUp };
