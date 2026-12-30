import * as THREE from 'three';
import { $, CX, CY, H, S, X, Z, pointInPoly, polyArea, st } from './core.js';
import { btn, el, typing } from './dom.js';
import { camera, canvas, scene } from './scene.js';
import { FURN } from './furniture.js';
import { floorElev } from './build.js';
import { casaIntera, controls, dirPianta, fitShot, insets, preset, setMode, updateLow } from './views.js';
import { EYE } from './walk.js';
import { amb } from './ambiente.js';
import { toccaPorta } from './porte.js';
import { OUTDOOR, SKIP, misFmtA, roomInfo, selectRoom, setMeasures } from './misure.js';
import { nomeDi as roomLabel } from './stanze.js';
import { revealSel, setSel } from './editor.js';
import { setCompare } from './variants.js';
import { roomTags } from './nomi.js';
import { LAYERS, SYS } from './catalogo-impianti.js';
import { activeVar } from './model.js';
import { spesaSum } from './spesa.js';
import { daComprare, eur, gruppi, quanti, riga, rigaArredi } from './elenchi.js';
import { aggiorna, coperto, registra } from './pannello.js';
import { vaiArea } from './aree.js';
import { coloraStanza } from './gruppi.js';

/* Casa: la bussola che riporta la vista su tutta la casa, l’elenco delle stanze
   e la scheda di una stanza quando la tocchi. */

/* ---------- bussola: la N segue il nord vero (impostato nel pannello Luce); un tocco inquadra tutta la casa ---------- */
const compassEl = $('bussola'), needle = $('bago');
const cmpV = new THREE.Vector3(), cmpF = new THREE.Vector3();
let compassAng = null;
function compassFrame(){
  compassEl.hidden = st.mode === 'walk' || !!st.cmpId;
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
compassEl.addEventListener('click', () => { if (st.mode === 'walk') return; closeCard(false); if (st.editing) inquadra(null); else setMode(st.mode); });

/* ---------- scheda della stanza ----------
   Un tocco su una stanza: la vista ci entra (muri a metà altezza), gli altri nomi si spengono e la scheda dice
   quanto è grande, che arredi ci sono e quanto costano, con le versioni di arredo da cambiare al volo
   e le frecce per passare alla stanza vicina. Chiudendo la vista torna dov’era. */
const cardEl = $('rcard'), cardHl = new THREE.Group(); scene.add(cardHl);
const hlMat = new THREE.LineBasicMaterial({ color:'#14563f', depthTest:false, transparent:true, opacity:.6, toneMapped:false });
const pickMat = new THREE.LineBasicMaterial({ color:'#e0457b', depthTest:false, transparent:true, toneMapped:false });
let cardRoom = null, cardRev = -1, cardPick = null, cardBack = null;
const inRoom = (f, x, y) => pointInPoly(x, y, f.pts);
function furnIn(f, list){ return (list || st.plan.furniture).filter(o => inRoom(f, o.x, o.y)); }
function sysIn(f){ return (st.plan.sys || []).filter(o => inRoom(f, o.x, o.y)); }
function countBy(list, key){ const m = {}; list.forEach(o => { const k = key(o); m[k] = (m[k] || 0) + 1; }); return m; }
const chiaveGruppo = g => g.map(o => o.id).join();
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
  const fl = furnIn(f), spend = daComprare(fl);
  $('rcname').textContent = roomLabel(f);
  $('rcsub').textContent = [misFmtA(net), quanti(fl.length), spend ? eur(spend) : ''].filter(Boolean).join(' · ');
  /* versioni di arredo: un tocco cambia quella attiva, con il costo di questa stanza in ognuna */
  const vb = $('rcvars'); vb.textContent = '';
  const vars = st.plan.variants || [];
  vb.hidden = vars.length < 2;
  vars.forEach(v => {
    const b = el('button', 'rcvar'); b.type = 'button';
    const on = v.id === st.plan.active, c = daComprare(furnIn(f, varList(v)));
    b.setAttribute('aria-pressed', String(on));
    b.append(el('span', 'vn', v.name), el('small', null, c ? eur(c) : quanti(furnIn(f, varList(v)).length)));
    b.title = on ? 'Versione attiva' : 'Mostra la versione «' + v.name + '»';
    if (!on) b.addEventListener('click', () => document.dispatchEvent(new CustomEvent('piantina:versione', { detail:v.id })));
    vb.appendChild(b);
  });
  $('rccmp').hidden = vars.length < 2;
  /* arredi uguali su una riga sola, con il prezzo: un tocco li fa vedere nella stanza */
  const fu = $('rcfurn'); fu.textContent = '';
  gruppi(fl).forEach(g => {
    const k = chiaveGruppo(g), r = rigaArredi(g, () => { cardPick = cardPick === k ? null : k; fillCard(f); });
    r.firstElementChild.setAttribute('aria-pressed', String(cardPick === k)); fu.append(r);
    if (cardPick !== k) return;
    /* scelto: dalla scheda si va a modificarlo o alla pagina del prodotto */
    const az = el('li', 'azioni');
    if (!st.viewOnlyFile) az.append(btn(g.length > 1 ? 'Modifica il primo' : 'Modifica', () => { vaiArea('arreda'); setSel({ type:'furn', id:g[0].id }); revealSel(); }, 'sm'));
    if (g[0].url){ const a = el('a', 'btn sm', 'Apri il prodotto'); a.href = g[0].url; a.target = '_blank'; a.rel = 'noopener'; az.append(a); }
    if (az.childElementCount) fu.append(az);
  });
  if (!fl.length) fu.appendChild(el('li', 'note', st.viewOnlyFile ? 'Nessun arredo in questa stanza.' : 'Nessun arredo in questa stanza: con Arreda ne aggiungi dal catalogo.'));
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
  if (!sl.length) su.appendChild(el('li', 'note', 'Ancora nessuna presa, luce o sensore' + (st.viewOnlyFile ? '.' : ': si mettono da Progetta › Impianti.')));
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
  if (cardPick) fl.filter(o => cardPick.split(',').includes(o.id)).forEach(o => {
    const d = FURN[o.type] || {}, b = new THREE.LineSegments(boxGeo, pickMat);
    b.scale.set(o.w + .06, Math.max(o.h, .05) + .06, o.d + .06);
    b.position.set(X(o.x), floorElev(o.x, o.y) + (d.z || 0) + o.h / 2, Z(o.y)); b.rotation.y = -o.rot * Math.PI / 180;
    b.renderOrder = 12; cardHl.add(b);
  });
  st.redraw = Math.max(st.redraw, 10);
}

/* la vista entra nella stanza: stessa direzione di adesso (niente giravolte), più dall’alto, nella parte di schermo
   che la scheda lascia libera */
function focusRoom(f, da){
  if (st.mode === 'walk' || st.cmpId) return;
  const p = suStanza(f, da);
  st.tween = suQuesta = { t:0, dur:.8, fp:camera.position.clone(), ft:controls.target.clone(), tp:p.pos, tt:p.tgt, ff:camera.fov, tf:p.fov };
}
/* sul telefono, arredando in 3D, il foglio cambia altezza: se nessuno ha mosso la vista reinquadro la stanza nello spazio che resta */
let suQuesta = null;
document.addEventListener('piantina:spazio', () => {
  const f = st.stanza && st.plan.floors.find(q => q.id === st.stanza), q = suQuesta; if (!f || !q || coperto() > canvas.clientHeight * .7) return;
  if (st.tween ? st.tween !== q : camera.position.distanceTo(q.tp) > .05 || controls.target.distanceTo(q.tt) > .05) return;
  const vera = camera.position.clone(), mira = controls.target.clone(); camera.position.copy(q.tp); controls.target.copy(q.tt);      /* la direzione è quella d'arrivo */
  const p = suStanza(f); camera.position.copy(vera); controls.target.copy(mira);
  if (p.pos.distanceTo(q.tp) > .3) st.tween = suQuesta = { t:0, dur:.45, fp:vera, ft:mira, tp:p.pos, tt:p.tgt, ff:camera.fov, tf:p.fov };
});
/* da quale angolo guardare una stanza: quello con meno mobili alti davanti, che la coprirebbero */
function angoloMigliore(f){
  const cx = f.pts.reduce((a, p) => a + p[0], 0) / f.pts.length, cy = f.pts.reduce((a, p) => a + p[1], 0) / f.pts.length;
  const peso = az => furnIn(f).reduce((a, o) => a + Math.max(0, o.h + ((FURN[o.type] || {}).z || 0) - .9) * o.w * Math.max(0, ((o.x - cx) * Math.sin(az) + (o.y - cy) * Math.cos(az)) * S), 0);
  return [35, -35, 145, -145].map(g => g * Math.PI / 180).reduce((m, az) => peso(az) < peso(m) - .3 ? az : m);
}
/* la camera che inquadra una stanza, tenendo la direzione di adesso */
function suStanza(f, da){
  /* colorando le pareti si inquadrano tutti i pezzi della stanza */
  const pts = st.wset && st.wset.floors.includes(f) ? st.wset.floors.flatMap(p => p.pts) : f.pts, xs = pts.map(p => X(p[0])), zs = pts.map(p => Z(p[1]));
  /* un po’ di margine intorno: nelle stanze piccole (cucina, bagno) la camera non finisce dentro ai pensili */
  const marg = v => st.wset && st.wset.membri ? 2.5 : st.vista3 ? .1 : Math.max(.8, (Math.max(...v) - Math.min(...v)) * .12), mx = marg(xs), mz = marg(zs);
  const box = { x0:Math.min(...xs) - mx, x1:Math.max(...xs) + mx, z0:Math.min(...zs) - mz, z1:Math.max(...zs) + mz };
  const ins = insets(); ins.t += 6;
  const cur = camera.position.clone().sub(controls.target);
  let dir, fov = st.vista3 ? 45 : camera.fov, top = st.mode === 'plan';
  if (top) dir = dirPianta();
  else {
    /* arrivando dall'alto non c'è una direzione da tenere: guardo dall'angolo da cui si vede meglio la stanza */
    const alto = Math.hypot(cur.x, cur.z) < cur.y * .2, az = da !== undefined ? da : alto ? angoloMigliore(f) : Math.atan2(cur.x, cur.z), elv = 52 * Math.PI / 180;
    dir = new THREE.Vector3(Math.sin(az) * Math.cos(elv), Math.sin(elv), Math.cos(az) * Math.cos(elv));
  }
  const p = fitShot(dir, fov, top, box, ins, H * (da !== undefined ? .9 : st.vista3 ? .3 : .45)), MIN = top ? 10 : st.vista3 ? 6.5 : 9;
  if (p.dist < MIN) p.pos.sub(p.tgt).multiplyScalar(MIN / p.dist).add(p.tgt);
  return p;
}

/* in modifica: inquadra la stanza scelta, o tutta la casa */
function inquadra(id){
  const f = id && st.plan.floors.find(q => q.id === id);
  if (f){ focusRoom(f); return; }
  casaIntera(st.mode === 'orbit' ? 'orbit' : 'plan', .7);
}
/* tornando in Casa: di nuovo la scheda della stanza che si stava arredando */
function riapri(id){
  const f = st.plan.floors.find(q => q.id === id); if (!f) return;
  openCard(f);
  const p = preset(st.mode); cardBack = { pos:p.pos, tgt:p.tgt, fov:p.fov, mode:st.mode };
}
function openCard(f){
  if (!cardRoom) cardBack = st.mode === 'walk' ? null : { pos:camera.position.clone(), tgt:controls.target.clone(), fov:camera.fov, mode:st.mode };
  if (cardRoom !== f) cardPick = null;
  cardRoom = f; st.cardOpen = true; st.stanza = f.id; st.extra = null; st.area = 'casa'; aggiorna();
  document.body.dataset.card = '1'; cardEl.querySelector('.pcorpo').scrollTop = 0;
  fillCard(f);
  st.roomFocus = true; updateLow();
  focusRoom(f);
}
/* tieni: la stanza resta scelta anche a scheda chiusa (si va ad arredarla) */
function closeCard(back, tieni){
  const was = !!cardRoom;
  if (was && !tieni && !st.editing) st.stanza = null;
  cardRoom = null; cardPick = null; st.cardOpen = false; aggiorna(); document.body.dataset.card = '0';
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
$('rcarreda').addEventListener('click', () => vaiArea('arreda'));
$('rcpareti').addEventListener('click', () => { if (cardRoom) coloraStanza(cardRoom, 'casa'); });
/* questa stanza in due versioni, fianco a fianco: quella attiva e un'altra che qui abbia arredi */
$('rccmp').addEventListener('click', () => {
  const f = cardRoom, altre = st.plan.variants.filter(v => v.id !== st.plan.active); if (!f || !altre.length) return;
  const v = altre.find(x => furnIn(f, varList(x)).length) || altre[0];
  closeCard(false); setCompare(v.id, f.id);
});
/* dalla lista della spesa: la stanza in 3D con quegli arredi in evidenza */
function vediArredi(g){
  const f = st.plan.floors.filter(q => q.name && inRoom(q, g[0].x, g[0].y)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts))[0];
  if (f) st.stanza = f.id;
  vaiArea('casa'); if (!f || cardRoom !== f) return;
  const suo = gruppi(furnIn(f)).find(x => x.some(o => o.id === g[0].id)); cardPick = suo ? chiaveGruppo(suo) : null; fillCard(f);
}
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
cardEl.addEventListener('touchstart', e => { const t = e.touches[0]; swipe = e.touches.length === 1 && !e.target.closest('.rcvars') ? [t.clientX, t.clientY] : null; }, { passive:true });
cardEl.addEventListener('touchend', e => {
  if (!swipe) return; const t = e.changedTouches[0], dx = t.clientX - swipe[0], dy = t.clientY - swipe[1]; swipe = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) stepCard(dx < 0 ? 1 : -1);
}, { passive:true });

/* un tocco breve su una stanza (non in modifica, né con le misure) apre la scheda */
const cardRay = new THREE.Raycaster(), cardNdc = new THREE.Vector2(), cardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.06), cardHit = new THREE.Vector3();
let cardDown = null;
canvas.addEventListener('pointerdown', e => { cardDown = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, e.timeStamp] : null; });
canvas.addEventListener('pointerup', e => {
  if (!cardDown || !st.plan || st.editing || st.measOn || st.mode === 'walk' || st.cmpId) return;
  if (Math.hypot(e.clientX - cardDown[0], e.clientY - cardDown[1]) > 6 || e.timeStamp - cardDown[2] > 600) return;
  const r = canvas.getBoundingClientRect();
  cardNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  cardRay.setFromCamera(cardNdc, camera);
  if (toccaPorta(cardRay)) return;
  if (!cardRay.ray.intersectPlane(cardPlane, cardHit)) return;
  const px = cardHit.x / S + CX, py = cardHit.z / S + CY;
  let best = null, ba = Infinity;
  st.plan.floors.forEach(f => { if (!f.name || SKIP.test(f.name) || !pointInPoly(px, py, f.pts)) return; const a = polyArea(f.pts); if (a < ba){ ba = a; best = f; } });
  /* tocco sulla stessa stanza o fuori casa: si esce; su un’altra stanza: si passa a quella */
  if (!best || best === cardRoom) closeCard(); else openCard(best);
});

/* ---------- «Le stanze»: l'elenco da cui si comincia ---------- */
let elencoRev = -1;
function fillStanze(){
  elencoRev = st.rev;
  const info = roomInfo(), somma = out => info.filter(r => r.out === out).reduce((a, r) => a + r.net, 0);
  $('stsub').textContent = misFmtA(somma(false)) + ' interni, ' + misFmtA(somma(true)) + ' di balconi e veranda';
  const ul = $('stlista'); ul.textContent = '';
  cardRooms().forEach(f => {
    const i = info.find(r => r.f === f), fl = furnIn(f), buy = fl.filter(o => !o.own), con = buy.filter(o => o.pr > 0).length, p = daComprare(fl);
    ul.append(riga({ nome:roomLabel(f), sotto:misFmtA(i ? i.net : 0) + ' · ' + quanti(fl.length), valore:p ? eur(p) : '',
      nota:!fl.length ? '' : !buy.length ? 'C’è già tutto' : con ? con + ' di ' + buy.length + ' con prezzo' : '', ok:!!con, freccia:true, fn:() => openCard(f) }));
  });
  const s = spesaSum(activeVar(st.plan));
  $('sttot').textContent = s.tot ? eur(s.tot) : '';
  $('stnota').textContent = s.priced ? s.priced + ' arredi su ' + s.buy + ' con il prezzo' : 'Nessun prezzo ancora inserito';
}
$('stspesa').addEventListener('click', () => vaiArea('spesa'));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && cardRoom && !st.extra) closeCard(); });

function casaFrame(){
  compassFrame();
  if (cardRoom && st.measOn){ const id = cardRoom.id; closeCard(false); selectRoom(id); }      /* Misure dalla scheda: i muri di quella stanza */
  if (cardRoom && (st.editing || st.mode === 'walk' || st.cmpId)) closeCard(false);
  if (cardRoom && !st.plan.floors.includes(cardRoom)) closeCard(false);
  if (cardRoom && cardBack && cardBack.mode !== st.mode) closeCard(false);     /* Prospettiva ↔ Pianta: la nuova vista inquadra tutta la casa */
  if (cardRoom && cardRev !== st.rev) fillCard(cardRoom);     /* cambio di versione o arredi spostati: la scheda si aggiorna */
  cardHl.visible = !!cardRoom;
  if (elencoRev !== st.rev && !st.drag && !$('stanze').hidden) fillStanze();
}
registra('stanze', { apri:() => { if (st.plan) fillStanze(); } });

export { cardRooms, casaFrame, closeCard, focusRoom, furnIn, inquadra, riapri, roomLabel, suStanza, vediArredi };
