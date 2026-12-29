import * as THREE from 'three';
import { $, H, S, X, Z, pointInPoly, polyArea, st } from './core.js';
import { camera, canvas, labelsG, scene } from './scene.js';
import { amb } from './ambiente.js';
import { misFmtA } from './misure.js';
import { SKIP, boundSegs, nomeScritta, roomWalls } from './stanze.js';

/* Nomi delle stanze in 3D: un cartellino sospeso sopra ogni stanza, sempre rivolto verso chi guarda,
   con il nome e la superficie netta. Si accendono e spengono da Mostra; la scelta resta salvata.
   In modifica tornano i nomi scritti sul pavimento, che si possono spostare e correggere. */

const namesG = new THREE.Group();
scene.add(namesG);
const NAMES_KEY = 'piantina-nomi-3d';
st.namesOn = true;
try { const v = localStorage.getItem(NAMES_KEY); if (v !== null) st.namesOn = v === '1'; } catch(_){}
let namesRev = -1;
const NAME_Y = H + 0.75;

const nameTexCache = {};
function nameTexture(name, sub){
  const key = name + '|' + sub;
  if (nameTexCache[key]) return nameTexCache[key];
  const k = 2, f1 = 30 * k, f2 = 21 * k, padX = 17 * k, padY = 10 * k, gap = 4 * k;
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const font1 = '600 ' + f1 + 'px Archivo, system-ui, sans-serif', font2 = '600 ' + f2 + 'px Archivo, system-ui, sans-serif';
  g.font = font1; const w1 = g.measureText(name).width;
  g.font = font2; const w2 = sub ? g.measureText(sub).width : 0;
  const w = Math.ceil(Math.max(w1, w2) + padX * 2), h = Math.ceil(padY * 2 + f1 + (sub ? gap + f2 : 0));
  cv.width = w; cv.height = h;
  /* cartellino pieno, come un'etichetta: si legge su qualsiasi pavimento */
  const r = 7 * k;
  g.beginPath(); g.moveTo(r, 1); g.arcTo(w - 1, 1, w - 1, h - 1, r); g.arcTo(w - 1, h - 1, 1, h - 1, r); g.arcTo(1, h - 1, 1, 1, r); g.arcTo(1, 1, w - 1, 1, r); g.closePath();
  g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = k; g.strokeStyle = '#d8deda'; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'top';
  g.font = font1; g.fillStyle = '#16201b'; g.fillText(name, w / 2, padY + 3);
  if (sub){ g.font = font2; g.fillStyle = '#56625b'; g.fillText(sub, w / 2, padY + f1 + gap + 2); }
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; tx.userData = { aspect: w / h, h };
  return (nameTexCache[key] = tx);
}
const leaderMat = new THREE.LineBasicMaterial({ color:'#ffffff', transparent:true, opacity:.75, depthWrite:false, toneMapped:false });
const footMat = new THREE.MeshBasicMaterial({ color:'#ffffff', transparent:true, opacity:.85, depthWrite:false, toneMapped:false });
const footGeo = new THREE.RingGeometry(0.07, 0.12, 24).rotateX(-Math.PI / 2);

/* un cartellino per ogni nome scritto in pianta; la superficie somma i pavimenti con lo stesso nome più vicini a lui.
   Le abbreviazioni della planimetria ("Rip.", "Dis.") diventano il nome del pavimento ("Ripostiglio"). */
function roomTags(){
  const labs = st.plan.labels.filter(l => !l.g && l.text);
  const floors = st.plan.floors.filter(f => f.name && !SKIP.test(f.name));
  const tags = labs.map(l => ({ l, x:l.x, y:l.y, area:0, floors:[] }));
  const segs = boundSegs(), cen = f => { let x = 0, y = 0; f.pts.forEach(p => { x += p[0]; y += p[1]; }); return [x / f.pts.length, y / f.pts.length]; };
  floors.forEach(f => {
    const rw = roomWalls(f, segs), a = rw ? rw.area : polyArea(f.pts) * S * S, c = cen(f);
    let t = tags.find(t => pointInPoly(t.x, t.y, f.pts));
    if (!t){
      /* stesso nome: al cartellino più vicino che sta in un pavimento con quel nome */
      let bd = Infinity;
      tags.forEach(q => { if (!q.floors.length || q.floors[0].name !== f.name) return; const d = Math.hypot(q.x - c[0], q.y - c[1]); if (d < bd){ bd = d; t = q; } });
    }
    if (!t){ t = { l:null, x:c[0], y:c[1], area:0, floors:[] }; tags.push(t); }
    t.floors.push(f); t.area += a;
  });
  return tags.filter(t => t.floors.length || t.l).map(t => {
    const name = t.l ? nomeScritta(t.l) : t.floors[0].name;
    return { name, x:t.x, y:t.y, area:t.area, sub:t.area ? misFmtA(t.area) : '' };
  });
}

/* ogni cartellino: nome, linea guida e piedino; la più grande ha la precedenza */
let tagItems = [];
function buildNames(){
  namesRev = st.rev; namesSizeKey = '';
  namesG.children.slice().forEach((/** @type {any} */ o) => { namesG.remove(o); if (o.isLine) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); });
  tagItems = roomTags().sort((a, b) => b.area - a.area).map(t => {
    const mk = sub => {
      const tx = nameTexture(t.name, sub);
      const m = new THREE.SpriteMaterial({ map:tx, transparent:true, opacity:.96, depthTest:false, depthWrite:false, sizeAttenuation:false, toneMapped:false });
      const s = new THREE.Sprite(m); s.center.set(0.5, 0); s.position.set(X(t.x), NAME_Y, Z(t.y)); s.renderOrder = 9; s.userData.tex = tx;
      namesG.add(s); return s;
    };
    const full = mk('');      /* solo il nome: la superficie sta nell'elenco accanto */
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X(t.x), 0.1, Z(t.y)), new THREE.Vector3(X(t.x), NAME_Y, Z(t.y))]);
    const l = new THREE.Line(g, leaderMat); l.renderOrder = 8; namesG.add(l);
    const d = new THREE.Mesh(footGeo, footMat); d.position.set(X(t.x), 0.1, Z(t.y)); d.renderOrder = 8; namesG.add(d);
    return { full, l, d, anchor:new THREE.Vector3(X(t.x), NAME_Y, Z(t.y)) };
  });
}

/* dimensione in pixel che dipende dallo schermo: sul telefono cartellini più piccoli e, se lo spazio è poco, senza m².
   Poi, dal più grande al più piccolo, salto quelli che coprirebbero un cartellino già messo. */
let namesSizeKey = '';
const tagNdc = new THREE.Vector3();
function layoutNames(){
  const W = canvas.clientWidth || 1, Hh = canvas.clientHeight || 1;
  const small = W < 600, rowPx = small ? 13 : 17;       /* altezza della riga del nome, in pixel */
  const key = W + 'x' + Hh + '@' + camera.fov.toFixed(2) + amb.quality;     /* in Pianta il campo visivo cambia: senza, i cartellini restano giganti */
  if (key !== namesSizeKey){
    namesSizeKey = key;
    /* in qualità Alta anche i cartellini passano dal tone mapping: un bianco un po' più forte resta bianco */
    const luce = amb.quality === 'alta' ? 1.25 : 1; tagItems.forEach(it => it.full.material.color.setScalar(luce));
    tagItems.forEach(it => [it.full].forEach(s => {
      const tx = s.userData.tex, px = rowPx * tx.userData.h / 60;      /* 60 = riga del nome nella texture (disegnata al doppio) */
      const k = px / Hh * 2 * Math.tan(camera.fov * Math.PI / 360);     /* sizeAttenuation:false: scala in unità a distanza 1 */
      s.scale.set(k * tx.userData.aspect, k, 1);
      s.userData.wpx = px * tx.userData.aspect; s.userData.hpx = px;
    }));
  }
  const placed = [], fits = (x, y, w, h) => !placed.some(r => x < r[0] + r[2] && x + w > r[0] && y < r[1] + r[3] && y + h > r[1]);
  tagItems.forEach(it => {
    tagNdc.copy(it.anchor).project(camera);
    const sx = (tagNdc.x + 1) / 2 * W, sy = (1 - tagNdc.y) / 2 * Hh;
    let pick = null;
    for (const s of [it.full]){
      const w = s.userData.wpx + 4, h = s.userData.hpx + 2, x = sx - w / 2, y = sy - h;
      if (tagNdc.z < 1 && fits(x, y, w, h)){ pick = s; placed.push([x, y, w, h]); break; }
    }
    it.full.visible = pick === it.full;
    it.l.visible = it.d.visible = !!pick && !small;
  });
}

function setNames(on){
  st.namesOn = on;
  try { localStorage.setItem(NAMES_KEY, on ? '1' : '0'); } catch(_){}
  $('optLabels').checked = on;
}
$('optLabels').addEventListener('change', e => setNames(e.target.checked));
setNames(st.namesOn);

function namesFrame(){
  /* con le misure accese parlano le quote; con la scheda di una stanza aperta il nome è già nella scheda */
  const floating = st.namesOn && !st.editing && st.mode !== 'walk' && !st.measOn && !st.cardOpen;
  if (floating && namesRev !== st.rev) buildNames();
  namesG.visible = floating;
  if (floating) layoutNames();
  /* nomi scritti sul pavimento: solo in modifica. Mentre si cammina erano scritte giganti per terra davanti
     ai piedi: il nome della stanza c'è già accanto alla mappa */
  const flat = st.editing && !st.vista3;
  /* in modifica (vista dall’alto) i nomi stanno sopra agli arredi, così non spariscono sotto un divano */
  /* e restano leggibili anche con tutta la casa in vista: sotto una certa misura li ingrandisco; sul telefono girano con la pianta */
  const mpx = flat ? 2 * camera.position.y * Math.tan(camera.fov * Math.PI / 360) / (canvas.clientHeight || 1) : 0, gira = flat && camera.aspect < .8 ? -Math.PI / 2 : 0;
  labelsG.children.forEach((/** @type {any} */ m) => { if (m.userData.street) m.visible = !st.vuoto; else {
    if (flat){ m.rotation.z = gira; m.scale.setScalar(Math.min(4, Math.max(1, 11 * mpx / (m.geometry.parameters.width * .109)))); }
    m.visible = flat; m.material.depthTest = !st.editing; m.renderOrder = st.editing ? 7 : 2; } });
}

export { namesFrame, roomTags };
