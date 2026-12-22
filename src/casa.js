import * as THREE from 'three';
import { $, CX, CY, H, S, X, Z, pointInPoly, polyArea, st } from './core.js';
import { el, typing } from './dom.js';
import { camera, canvas, scene } from './scene.js';
import { FURN } from './furniture.js';
import { floorElev } from './build.js';
import { controls, fitShot, insets, setMode, updateLow } from './views.js';
import { EYE } from './walk.js';
import { amb } from './ambiente.js';
import { OUTDOOR, SKIP, misFmtA, roomInfo, selectRoom, setMeasures } from './misure.js';
import { roomTags } from './nomi.js';
import { LAYERS, SYS } from './catalogo-impianti.js';
import { setLayer } from './impianti.js';

/* Casa: la bussola che riporta la vista su tutta la casa, la scheda di una stanza quando la tocchi,
   e la pagina «Casa» con le stanze e gli impianti, primo passo verso l’app per la domotica. */

/* ---------- bussola: la N segue il nord vero (impostato nel pannello Luce); un tocco inquadra tutta la casa ---------- */
const compassEl = $('bussola'), needle = $('bago');
const cmpV = new THREE.Vector3(), cmpF = new THREE.Vector3();
let compassAng = null;
function compassFrame(){
  compassEl.hidden = st.mode === 'walk' || st.pano || !!st.cmpId;
  if (compassEl.hidden) return;
  /* direzione “verso l’alto dello schermo” sul piano orizzontale */
  const e = camera.matrixWorld.elements;
  cmpV.set(e[4], 0, e[6]); cmpF.set(-e[8], 0, -e[10]);
  cmpV.add(cmpF); if (cmpV.lengthSq() < 1e-8) return;
  const az = Math.atan2(cmpV.x, -cmpV.z);                     /* 0 = alto della piantina */
  const ang = amb.north * Math.PI / 180 - az;
  if (compassAng !== null && Math.abs(ang - compassAng) < 0.002) return;
  compassAng = ang;
  needle.setAttribute('transform', 'rotate(' + (ang * 180 / Math.PI).toFixed(1) + ' 24 24)');
}
compassEl.addEventListener('click', () => { if (st.mode === 'walk') return; closeCard(false); setMode(st.mode); });

/* ---------- scheda della stanza ----------
   Un tocco su una stanza: la vista ci entra (muri a metà altezza), gli altri nomi si spengono e la scheda dice
   quanto è grande, che arredi ci sono e quanto costano, con le versioni di arredo da cambiare al volo
   e le frecce per passare alla stanza vicina. Chiudendo la vista torna dov’era. */
const cardEl = $('rcard'), cardHl = new THREE.Group(); scene.add(cardHl);
const hlMat = new THREE.LineBasicMaterial({ color:'#1f5f8b', depthTest:false, transparent:true, opacity:.6, toneMapped:false });
const pickMat = new THREE.LineBasicMaterial({ color:'#e0457b', depthTest:false, transparent:true, toneMapped:false });
let cardRoom = null, cardRev = -1, cardPick = null, cardBack = null;
/* il nome che si legge in pianta (es. «Letto» al posto di «Camera 1») */
function roomLabel(f){
  const l = st.plan.labels.find(q => !q.g && q.text && pointInPoly(q.x, q.y, f.pts));
  const t = l ? l.text.trim() : '';
  return t && !/\.$/.test(t) ? t : f.name;
}
const inRoom = (f, x, y) => pointInPoly(x, y, f.pts);
function furnIn(f, list){ return (list || st.plan.furniture).filter(o => inRoom(f, o.x, o.y)); }
function sysIn(f){ return (st.plan.sys || []).filter(o => inRoom(f, o.x, o.y)); }
function countBy(list, key){ const m = {}; list.forEach(o => { const k = key(o); m[k] = (m[k] || 0) + 1; }); return m; }
const euro = v => v.toLocaleString('it-IT', { style:'currency', currency:'EUR', maximumFractionDigits:v % 1 ? 2 : 0 });
const furnName = o => (FURN[o.type] && FURN[o.type].n) || o.type;
const toBuy = list => list.reduce((a, o) => a + (!o.own && o.pr > 0 ? o.pr : 0), 0);
const varList = v => v.id === st.plan.active ? st.plan.furniture : (v.furniture || []);

/* le stanze nell’ordine delle frecce: prima quelle di casa da ovest a est, poi balconi e veranda */
function cardRooms(){
  const out = [];
  roomTags().forEach(t => {
    const f = st.plan.floors.find(q => q.name && !SKIP.test(q.name) && pointInPoly(t.x, t.y, q.pts));
    if (f && !out.some(o => o.f === f)) out.push({ f, x:t.x, out:OUTDOOR.test(t.name) });
  });
  return out.sort((a, b) => a.out - b.out || a.x - b.x).map(o => o.f);
}

function fillCard(f){
  const info = roomInfo().find(r => r.f === f), out = OUTDOOR.test(f.name);
  const net = info ? info.net : polyArea(f.pts) * S * S;
  const fl = furnIn(f), spend = toBuy(fl);
  $('rcname').textContent = roomLabel(f);
  $('rcsub').textContent = [misFmtA(net), fl.length ? fl.length + (fl.length === 1 ? ' arredo' : ' arredi') : 'vuota', spend ? euro(spend) + ' da comprare' : ''].filter(Boolean).join(' · ');
  /* versioni di arredo: un tocco cambia quella attiva, con il costo di questa stanza in ognuna */
  const vb = $('rcvars'); vb.textContent = '';
  const vars = st.plan.variants || [];
  vb.hidden = vars.length < 2;
  vars.forEach(v => {
    const b = el('button', 'rcvar'); b.type = 'button';
    const on = v.id === st.plan.active, c = toBuy(furnIn(f, varList(v)));
    b.setAttribute('aria-pressed', String(on));
    b.append(el('span', 'vn', v.name), el('small', null, c ? euro(c) : furnIn(f, varList(v)).length + ' arredi'));
    b.title = on ? 'Versione attiva' : 'Mostra la versione «' + v.name + '»';
    if (!on) b.addEventListener('click', () => document.dispatchEvent(new CustomEvent('piantina:versione', { detail:v.id })));
    vb.appendChild(b);
  });
  /* arredi raggruppati per tipo, con il prezzo: un tocco li fa lampeggiare nella stanza */
  const fu = $('rcfurn'); fu.textContent = '';
  $('rcfn').textContent = fl.length ? '(' + fl.length + ')' : '';
  const groups = {};
  fl.forEach(o => { const n = furnName(o); (groups[n] || (groups[n] = [])).push(o); });
  Object.keys(groups).sort((x, y) => toBuy(groups[y]) - toBuy(groups[x]) || x.localeCompare(y, 'it')).forEach(n => {
    const g = groups[n], li = el('li'), b = el('button', 'chip'); b.type = 'button';
    const p = toBuy(g), mine = g.every(o => o.own);
    b.append(el('span', null, n + (g.length > 1 ? ' × ' + g.length : '')));
    if (p) b.append(el('small', null, euro(p))); else if (mine) b.append(el('small', null, 'già c’è'));
    b.setAttribute('aria-pressed', String(cardPick === n));
    b.addEventListener('click', () => { cardPick = cardPick === n ? null : n; fillCard(f); });
    li.appendChild(b); fu.appendChild(li);
  });
  if (!fl.length) fu.appendChild(el('li', 'note', st.viewOnlyFile ? 'Nessun arredo in questa stanza.' : 'Nessun arredo in questa stanza: aggiungili da Modifica › Arredi.'));
  /* misure e impianti, piegati sotto */
  const tots = $('rctots'); tots.textContent = '';
  const tile = (k, v) => { const d = el('div'); d.append(el('span', 'k', k), el('b', null, v)); tots.appendChild(d); };
  const fm = v => v.toFixed(2).replace('.', ',') + ' m';
  tile('Superficie', misFmtA(net));
  tile(info && info.rect ? 'Misure' : 'Perimetro', info && info.rect ? (info.w.len.toFixed(2).replace('.', ',') + ' × ' + fm(info.d.len)) : (info && info.rw ? fm(info.rw.per) : '–'));
  tile(out ? 'All’aperto' : 'Volume', out ? 'sì' : (net * H).toFixed(1).replace('.', ',') + ' m³');
  const sl = sysIn(f), su = $('rcsys'); su.textContent = '';
  $('rcsn').textContent = sl.length ? '(' + sl.length + ')' : '';
  Object.keys(LAYERS).forEach(L => {
    const items = sl.filter(o => SYS[o.t] && SYS[o.t].l === L); if (!items.length) return;
    const c = countBy(items, o => SYS[o.t].n);
    const li = el('li'); const dot = el('span', 'sdot'); dot.style.background = LAYERS[L].c;
    li.append(dot, el('span', 'mn', LAYERS[L].n + ': ' + Object.keys(c).map(n => n + (c[n] > 1 ? ' × ' + c[n] : '')).join(', ')));
    su.appendChild(li);
  });
  if (!sl.length) su.appendChild(el('li', 'note', 'Ancora nessuna presa, luce o sensore: aggiungili da Modifica › Impianti.'));
  const rooms = cardRooms();
  $('rcprev').disabled = $('rcnext').disabled = rooms.length < 2;
  cardRev = st.rev;
  drawHl(f, fl);
}

/* contorno della stanza sul pavimento e, se scelto un tipo di arredo, le sue scatole */
const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
function drawHl(f, fl){
  cardHl.children.slice().forEach((/** @type {any} */ o) => { cardHl.remove(o); if (o.geometry !== boxGeo) o.geometry.dispose(); });
  const p = f.pts.map(q => new THREE.Vector3(X(q[0]), 0.14, Z(q[1]))); p.push(p[0].clone());
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), hlMat); ln.renderOrder = 12; cardHl.add(ln);
  if (cardPick) fl.filter(o => furnName(o) === cardPick).forEach(o => {
    const d = FURN[o.type] || {}, b = new THREE.LineSegments(boxGeo, pickMat);
    b.scale.set(o.w + .06, Math.max(o.h, .05) + .06, o.d + .06);
    b.position.set(X(o.x), floorElev(o.x, o.y) + (d.z || 0) + o.h / 2, Z(o.y)); b.rotation.y = -o.rot * Math.PI / 180;
    b.renderOrder = 12; cardHl.add(b);
  });
  st.redraw = Math.max(st.redraw, 10);
}

/* la vista entra nella stanza: stessa direzione di adesso (niente giravolte), più dall’alto, nella parte di schermo
   che la scheda lascia libera */
function focusRoom(f){
  if (st.mode === 'walk' || st.cmpId) return;
  const xs = f.pts.map(p => X(p[0])), zs = f.pts.map(p => Z(p[1]));
  /* un po’ di margine intorno: nelle stanze piccole (cucina, bagno) la camera non finisce dentro ai pensili */
  const mx = Math.max(.8, (Math.max(...xs) - Math.min(...xs)) * .12), mz = Math.max(.8, (Math.max(...zs) - Math.min(...zs)) * .12);
  const box = { x0:Math.min(...xs) - mx, x1:Math.max(...xs) + mx, z0:Math.min(...zs) - mz, z1:Math.max(...zs) + mz };
  const ins = insets(), cr = canvas.getBoundingClientRect(), pr = cardEl.getBoundingClientRect();
  if (pr.width && pr.width < cr.width * .6) ins.l = Math.max(ins.l, pr.right - cr.left + 10);
  else if (pr.height) ins.b = Math.max(ins.b, cr.bottom - pr.top + 10);
  ins.t += 6;
  const cur = camera.position.clone().sub(controls.target);
  let dir, fov = camera.fov, top = st.mode === 'plan';
  if (top) dir = cur.normalize();
  else {
    const az = Math.atan2(cur.x, cur.z), elv = 52 * Math.PI / 180;
    dir = new THREE.Vector3(Math.sin(az) * Math.cos(elv), Math.sin(elv), Math.cos(az) * Math.cos(elv));
  }
  const p = fitShot(dir, fov, top, box, ins, H * .45), MIN = top ? 10 : 9;
  if (p.dist < MIN) p.pos.sub(p.tgt).multiplyScalar(MIN / p.dist).add(p.tgt);
  st.tween = { t:0, dur:.8, fp:camera.position.clone(), ft:controls.target.clone(), tp:p.pos, tt:p.tgt, ff:camera.fov, tf:fov };
}

function openCard(f){
  if (!cardRoom) cardBack = st.mode === 'walk' ? null : { pos:camera.position.clone(), tgt:controls.target.clone(), fov:camera.fov, mode:st.mode };
  if (cardRoom !== f) cardPick = null;
  cardRoom = f; st.cardOpen = true;
  cardEl.hidden = false; document.body.dataset.card = '1';
  fillCard(f);
  st.roomFocus = true; updateLow();
  focusRoom(f);
}
function closeCard(back){
  const was = !!cardRoom;
  cardEl.hidden = true; cardRoom = null; cardPick = null; st.cardOpen = false; document.body.dataset.card = '0';
  cardHl.children.slice().forEach((/** @type {any} */ o) => { cardHl.remove(o); if (o.geometry !== boxGeo) o.geometry.dispose(); });
  if (st.roomFocus){ st.roomFocus = false; updateLow(); }
  /* la vista torna dov’era prima di entrare nella stanza */
  if (was && back !== false && cardBack && cardBack.mode === st.mode && !st.editing && !st.cmpId && st.mode !== 'walk')
    st.tween = { t:0, dur:.7, fp:camera.position.clone(), ft:controls.target.clone(), tp:cardBack.pos, tt:cardBack.tgt, ff:camera.fov, tf:cardBack.fov };
  cardBack = null;
  st.redraw = Math.max(st.redraw, 4);
}
function stepCard(k){
  if (!cardRoom) return;
  const rooms = cardRooms(), i = rooms.indexOf(cardRoom);
  if (rooms.length < 2) return;
  openCard(rooms[(i + k + rooms.length) % rooms.length]);
}
$('rcclose').addEventListener('click', () => closeCard());
$('rcprev').addEventListener('click', () => stepCard(-1));
$('rcnext').addEventListener('click', () => stepCard(1));
$('rcmis').addEventListener('click', () => { const f = cardRoom; closeCard(false); if (!f) return; setMeasures(true); selectRoom(f.id); });
$('rcwalk').addEventListener('click', () => {
  const f = cardRoom; closeCard(false); if (!f) return;
  let x = 0, y = 0; f.pts.forEach(p => { x += p[0]; y += p[1]; }); x /= f.pts.length; y /= f.pts.length;
  setMode('walk'); camera.position.set(X(x), EYE, Z(y));
});
window.addEventListener('keydown', e => {
  if (!cardRoom || typing(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight'){ e.preventDefault(); stepCard(e.key === 'ArrowLeft' ? -1 : 1); }
});
/* sul telefono: scorrendo la scheda di lato si passa alla stanza vicina */
let swipe = null;
cardEl.addEventListener('touchstart', e => { const t = e.touches[0]; swipe = e.touches.length === 1 && !e.target.closest('.rcfurn,.rcvars') ? [t.clientX, t.clientY] : null; }, { passive:true });
cardEl.addEventListener('touchend', e => {
  if (!swipe) return; const t = e.changedTouches[0], dx = t.clientX - swipe[0], dy = t.clientY - swipe[1]; swipe = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) stepCard(dx < 0 ? 1 : -1);
}, { passive:true });

/* un tocco breve su una stanza (non in modifica, né con le misure o il panorama) apre la scheda */
const cardRay = new THREE.Raycaster(), cardNdc = new THREE.Vector2(), cardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.06), cardHit = new THREE.Vector3();
let cardDown = null;
canvas.addEventListener('pointerdown', e => { cardDown = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, performance.now()] : null; });
canvas.addEventListener('pointerup', e => {
  if (!cardDown || !st.plan || st.editing || st.measOn || st.pano || st.mode === 'walk' || st.cmpId) return;
  if (Math.hypot(e.clientX - cardDown[0], e.clientY - cardDown[1]) > 6 || performance.now() - cardDown[2] > 600) return;
  const r = canvas.getBoundingClientRect();
  cardNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  cardRay.setFromCamera(cardNdc, camera);
  if (!cardRay.ray.intersectPlane(cardPlane, cardHit)) return;
  const px = cardHit.x / S + CX, py = cardHit.z / S + CY;
  let best = null, ba = Infinity;
  st.plan.floors.forEach(f => { if (!f.name || SKIP.test(f.name) || !pointInPoly(px, py, f.pts)) return; const a = polyArea(f.pts); if (a < ba){ ba = a; best = f; } });
  /* tocco sulla stessa stanza o fuori casa: si esce; su un’altra stanza: si passa a quella */
  if (!best || best === cardRoom) closeCard(); else openCard(best);
});

/* ---------- pagina «Casa» ---------- */
const homeEl = $('home');
const HOME_TILES = [
  { n:'Luci', t:['luce_soff', 'luce_par', 'rele'], l:'el', d:'punti luce e relè' },
  { n:'Prese', t:['presa', 'schuko', 'presa_usb', 'presa_ded', 'presa_tv', 'presa_lan'], l:'el', d:'prese' },
  { n:'Telecamere', t:['cam', 'citofono'], l:'dom', d:'telecamere e videocitofono' },
  { n:'Sicurezza', t:['pir', 'contatto', 'fumo', 'gas', 'allag', 'sirena'], l:'dom', d:'sensori e sirena' },
  { n:'Clima', t:['clima', 'radiatore', 'caldaia'], l:'h2o', d:'termostati, radiatori, caldaia' },
  { n:'Tapparelle', t:['tapparella'], l:'dom', d:'attuatori' },
  { n:'Consumi', t:['energia', 'quadro'], l:'el', d:'misuratori e quadro' },
  { n:'Rete', t:['hub', 'ap'], l:'dom', d:'hub e Wi-Fi' }
];
function fillHome(){
  const rooms = roomInfo(), tin = rooms.filter(r => !r.out).reduce((a, r) => a + r.net, 0), tout = rooms.filter(r => r.out).reduce((a, r) => a + r.net, 0);
  const tags = roomTags();
  const stats = $('hstats'); stats.textContent = '';
  const stat = (k, v) => { const d = el('div'); d.append(el('span', 'k', k), el('b', null, v)); stats.appendChild(d); };
  stat('Superficie interna', misFmtA(tin)); stat('Balconi e veranda', misFmtA(tout));
  stat('Stanze', String(tags.filter(t => !OUTDOOR.test(t.name)).length)); stat('Arredi', String(st.plan.furniture.length));
  const grid = $('hrooms'); grid.textContent = '';
  tags.slice().sort((a, b) => Number(OUTDOOR.test(a.name)) - Number(OUTDOOR.test(b.name)) || b.area - a.area).forEach(t => {
    const f = st.plan.floors.find(q => q.name && !SKIP.test(q.name) && pointInPoly(t.x, t.y, q.pts)); if (!f) return;
    const b = el('button', 'hroom'); b.type = 'button';
    b.append(el('b', null, t.name), el('span', null, t.sub || ''));
    const nf = furnIn(f).length; if (nf) b.appendChild(el('small', null, nf + (nf === 1 ? ' arredo' : ' arredi')));
    b.addEventListener('click', () => { showHome(false); if (st.mode === 'walk') setMode('orbit'); openCard(f); });
    grid.appendChild(b);
  });
  const sys = st.plan.sys || [], tiles = $('htiles'); tiles.textContent = '';
  HOME_TILES.forEach(T => {
    const n = sys.filter(o => T.t.includes(o.t)).length;
    const b = el('button', 'htile'); b.type = 'button';
    const dot = el('span', 'sdot'); dot.style.background = LAYERS[T.l].c;
    const head = el('div', 'hth'); head.append(dot, el('b', null, T.n));
    b.append(head, el('span', 'hn', n ? n + ' nel progetto' : 'Da progettare'), el('small', null, n ? T.d : 'Aggiungili da Modifica › Impianti'), el('span', 'hst', 'Non ancora collegato'));
    b.addEventListener('click', () => { showHome(false); setLayer(T.l, true); });
    tiles.appendChild(b);
  });
}
function showHome(on){
  homeEl.hidden = !on; $('btnHome').setAttribute('aria-pressed', String(on));
  if (on){ closeCard(); fillHome(); $('hclose').focus(); }
}
$('btnHome').addEventListener('click', () => showHome(homeEl.hidden));
$('hclose').addEventListener('click', () => showHome(false));
homeEl.addEventListener('click', e => { if (e.target === homeEl) showHome(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape'){ if (!homeEl.hidden) showHome(false); else if (!cardEl.hidden) closeCard(); } });

function casaFrame(){
  compassFrame();
  if (!cardEl.hidden && (st.editing || st.measOn || st.mode === 'walk' || st.pano || st.cmpId)) closeCard(false);
  if (cardRoom && !st.plan.floors.includes(cardRoom)) closeCard(false);
  if (cardRoom && cardBack && cardBack.mode !== st.mode) closeCard(false);     /* Prospettiva ↔ Pianta: la nuova vista inquadra tutta la casa */
  if (cardRoom && cardRev !== st.rev) fillCard(cardRoom);     /* cambio di versione o arredi spostati: la scheda si aggiorna */
  cardHl.visible = !cardEl.hidden;
}

export { casaFrame, roomLabel };
