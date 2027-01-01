import * as THREE from 'three';
import { versioneVista } from './volume.js';
import { $, st } from './core.js';
import { CMPG, MAING, camera, canvas, cmpVertical, editG, renderer, resize, scene, stage } from './scene.js';
import { componi } from './delta.js';
import { conVersione, normalize } from './model.js';
import { rebuild, rebuildFurn } from './build.js';
import { controls, initTheme, preset, setMode } from './views.js';
import { vel, walk, walkPointerDown, walkPointerMove, walkPointerUp } from './walk.js';
import { buildDock, ditoSposta, editorDown, editorMove, editorUp } from './editor.js';
import { drawOverlay } from './overlay.js';
import { blobOnline, initArtifact, initFileUi, initStorage, ricordaTesto, senzaPrezzi } from './storage.js';
import { initCondividi } from './condividi.js';
import { codiceGit, leggiLink, spacchetta } from './link.js';
import { amb, ambFrame, densita, initAmbiente, preparaIntanto, prewarm, renderView, tempoFotogramma } from './ambiente.js';
import { creaOcclusione } from './fluidita.js';
import { contextFrame } from './contesto.js';
import { initRoof, roofFrame } from './tetto.js';
import { measFrame } from './misure.js';
import { namesFrame } from './nomi.js';
import { sunFrame } from './sole.js';
import { casaFrame } from './casa.js';
import { hoverSys, initImpianti, updSysSprites } from './impianti.js';
import { initPwa } from './pwa.js';
import { aggiorna, tastiStoria } from './pannello.js';
import { initAree } from './aree.js';
import { initRipristina } from './ripristina.js';
import { postoFrame, tornaDovEri } from './posto.js';
import { arredaFrame } from './arreda.js';
import { muriDavanti } from './vista3.js';
import { porteFrame } from './porte.js';
import { quoteFrame } from './quote.js';
import { miniFrame } from './miniature.js';
import { spesaFrame } from './spesa.js';
import './immagine.js';
import './foglio.js';
import { indietroFrame, initIndietro } from './indietro.js';
import { initStile, stileFrame } from './stile.js';
import { velocitaFrame } from './velocita.js';

/* Punto di ingresso: carica la piantina, collega il puntatore e fa girare il ciclo di render. */

/* ------------------------- Caricamento della piantina -------------------------
   Nel sito la piantina sta in data/plan.json più data/modifiche.json (delta.js). Nel file HTML scaricato (tutto in uno)
   è incorporata in <script id="plan-data">, insieme all’eventuale modalità "solo da guardare". */
function hashText(s){ let h = 5381; for (let i=0; i<s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const entro = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('troppo tempo')), ms))]);
async function loadPlan(){
  let pd = null, key = '', testo = '';
  const embedded = document.getElementById('plan-data');
  try {
    if (embedded) pd = JSON.parse(embedded.textContent);
    else {
      const modifiche = fetch(new URL('data/modifiche.json', document.baseURI), { cache:'no-cache' }).then(r => {
        if (r.ok) return r.text();
        if (r.status === 404) return '';
        throw new Error('HTTP ' + r.status);
      });
      modifiche.catch(() => {});
      const r = await fetch(new URL('data/plan.json', document.baseURI), { cache:'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = await r.text();
      pd = JSON.parse(text); key = hashText(text); testo = text;
      try {
        const sha = await codiceGit(text); ricordaTesto(sha, text);
        const m = await modifiche;
        pd = (await componi({ sha, testo:text }, m, sha => entro(blobOnline(sha), 5000))).pianta;
      } catch(e){ console.warn('Ultime modifiche non lette: le chiedo fra poco a GitHub', e); st.pubIncerta = true; }
    }
  } catch(e){ console.error('Piantina non caricata', e); }
  const ospite = embedded ? null : leggiLink(location.hash);
  if (ospite && ospite.casa){
    try {
      /* la base del link di solito è proprio la piantina del sito, che ho già: se non lo è la chiedo a GitHub */
      const r = await spacchetta(ospite.casa, async sha => testo && await codiceGit(testo) === sha ? testo : blobOnline(sha));
      const p = JSON.parse(r.testo); if (!normalize(p).walls.length) throw new Error('piantina vuota');
      pd = p; ospite.quando = r.quando;
    } catch(e){ console.warn('Link da guardare non letto', e); ospite.guasto = ospite.viva = true; }
  }
  const raw = pd && pd.plan ? pd.plan : pd;          /* formato {ts, plan, view} oppure la piantina da sola */
  let n = raw ? normalize(raw) : null;
  if (n && ospite) n = conVersione(ospite.prezzi ? n : normalize(senzaPrezzi(n)), ospite.v);
  if (!n || !n.walls.length) return false;
  st.plan = n;
  st.ospite = ospite;
  st.viewOnlyFile = !!(ospite || pd && pd.view);
  st.publishedTs = (pd && pd.ts) || 0;
  st.planKey = st.publishedTs ? String(st.publishedTs) : key;
  st.publishedJson = JSON.stringify(st.plan);
  return true;
}

/* ------------------------- Puntatore: passeggiata o editor ------------------------- */
/* finché la piantina non è caricata il puntatore non fa nulla (prima un mouse fermo sulla scena dava errore) */
/* prima dei comandi della vista: decide se il dito sposta la vista o l'elemento scelto */
canvas.addEventListener('pointerdown', e => { if (st.plan) ditoSposta(e); }, true);
canvas.addEventListener('pointerdown', e => { if (!st.plan) return; if (st.mode === 'walk') walkPointerDown(e); else editorDown(e); });
canvas.addEventListener('pointermove', e => { if (!st.plan) return; hoverSys(e); if (st.mode === 'walk') walkPointerMove(e); else editorMove(e); });
canvas.addEventListener('pointerup', e => { if (!st.plan) return; walkPointerUp(e); editorUp(e, false); });
canvas.addEventListener('pointercancel', e => { if (!st.plan) return; walkPointerUp(e); editorUp(e, true); });

/* ------------------------- Ciclo di render ------------------------- */

const timer = new THREE.Timer();
timer.connect(document);      /* niente salto di tempo quando la scheda torna visibile */
/* Il quartiere serve a capire luce e vista: in passeggiata e, se lo si accende da Mostra, in 3D.
   In Pianta e in Modifica coprirebbe solo la lettura della casa, e pesa tre quarti dei triangoli. */
const conQuartiere = () => st.mode === 'walk' || st.mode === 'orbit' && !st.editing && st.quartiere;
function ease(t){ return t<.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2; }
function frame(time){
  timer.update(time);
  const passato = timer.getDelta(), dt = Math.min(passato, .05);
  if (st.velocita) velocitaFrame(passato * 1000);
  if (st.tween){
    st.tween.t += dt / st.tween.dur;
    const k = ease(Math.min(1, st.tween.t));
    camera.position.lerpVectors(st.tween.fp, st.tween.tp, k);
    controls.target.lerpVectors(st.tween.ft, st.tween.tt, k);
    if (st.tween.tf && st.tween.ff !== st.tween.tf){ camera.fov = st.tween.ff + (st.tween.tf - st.tween.ff) * k; camera.updateProjectionMatrix(); }
    if (st.tween.t >= 1) st.tween = null;
  }
  if (st.mode === 'walk') walk(Math.min(passato, .12)); else controls.update();
  if (st.needRebuild){ if (st.needRebuild === 'furn' || st.needRebuild === 'arredi') rebuildFurn(st.needRebuild === 'arredi' && !st.drag); else rebuild(); st.needRebuild = false; }
  porteFrame(dt, vel);
  muriDavanti();
  if (st.overlayDirty){ drawOverlay(); st.overlayDirty = false; }
  updSysSprites();
  if (st.editing){
    const ks = Math.max(.6, camera.position.distanceTo(controls.target) / 26);
    editG.children.forEach(o => { if (o.userData.handle) o.scale.set(ks, 1, ks); });
  }
  const walls = MAING.w, cur = walls.scale.y;
  if (Math.abs(cur - st.lowTarget) > 0.002) walls.scale.y = cur + (st.lowTarget - cur) * Math.min(1, dt*8);
  else walls.scale.y = st.lowTarget;
  CMPG.w.scale.y = walls.scale.y;
  ambFrame(dt);
  contextFrame(conQuartiere());
  roofFrame();
  measFrame();
  namesFrame();
  sunFrame();
  casaFrame();
  arredaFrame();
  quoteFrame();
  spesaFrame();
  stileFrame();
  indietroFrame();
  postoFrame();
  /* Piano vicino della camera: da lontano (prospettiva, pianta) lo allontano insieme alla camera.
     La precisione della profondità dipende da lui: con 20 cm fisso, a 60 m di distanza due facce a 1 mm
     non si distinguevano più e sul telefono mobili e muri «farfallavano». In passeggiata resta vicino. */
  const nearT = st.mode === 'walk' ? .2 : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * .04, .2, 3);
  if (Math.abs(camera.near - nearT) > camera.near * .1){ camera.near = nearT; camera.updateProjectionMatrix(); }
  /* Disegno solo se qualcosa è cambiato: a scena ferma la scheda video riposa e l’immagine resta identica */
  const moved = cameraMoved();
  const wallsMoving = walls.scale.y !== st.lowTarget;
  if (moved || st.tween || wallsMoving || renderer.shadowMap.needsUpdate || st.editing) st.redraw = Math.max(st.redraw, 2);
  if (moved){
    /* se la scheda video fatica, mentre ci si muove salto l’occlusione ambientale; da fermi torna */
    if (lastMoveT){ if (amb.quality === 'alta') occlusione.tempo(st.mode, time - lastMoveT); tempoFotogramma(time - lastMoveT); }
    lastMoveT = time;
  } else { lastMoveT = 0; }
  st.fastMotion = moved && occlusione.salta(st.mode);
  if (st.redraw > 0){
    st.redraw--;
    if (moved || st.tween || wallsMoving){ densita(true); mossoT = time; }
    if (st.cmpId) renderSplit(); else renderView();
  } else if (time - mossoT > 200 && densita(false)){
    /* fermi: un ultimo fotogramma a risoluzione piena */
    if (st.cmpId) renderSplit(); else renderView();
  } else if (time - mossoT > 350) preparaIntanto();
  if (time - mossoT > 200) miniFrame();
  requestAnimationFrame(frame);
}
let mossoT = 0, lastMoveT = 0, occlusione = creaOcclusione(), lastQ = '';
const camKey = new Float64Array(32);
/* guardando dall'alto i conti dell'orbita ballano sull'ultima cifra: senza una tolleranza la vista non risultava mai ferma e le
   miniature non arrivavano */
function cameraMoved(){
  camera.updateMatrixWorld();
  const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements;
  let ch = false;
  for (let i = 0; i < 16; i++){
    if (Math.abs(camKey[i] - a[i]) > 1e-9){ camKey[i] = a[i]; ch = true; }
    if (Math.abs(camKey[16 + i] - b[i]) > 1e-9){ camKey[16 + i] = b[i]; ch = true; }
  }
  if (amb.quality !== lastQ){ lastQ = amb.quality; occlusione = creaOcclusione(); }
  return ch;
}
/* ogni gesto o comando può cambiare la scena: ridisegno per un po’ */
const wake = n => () => { st.redraw = Math.max(st.redraw, n); };
['pointerdown','pointerup','wheel','keydown','keyup','input','change','click'].forEach(t => window.addEventListener(t, wake(30), { capture:true, passive:true }));
canvas.addEventListener('pointermove', wake(4), { passive:true });
window.addEventListener('resize', wake(10));
document.addEventListener('visibilitychange', wake(4));
document.fonts && document.fonts.ready.then(wake(10));

/* Confronto: la stessa inquadratura disegnata due volte, una per metà schermo */
function renderSplit(){
  const w = stage.clientWidth, h = stage.clientHeight, v = cmpVertical();
  const hw = v ? w : Math.floor(w/2), hh = v ? Math.floor(h/2) : h;
  const halves = [ v ? [0, h - hh] : [0, 0], v ? [0, 0] : [w - hw, 0] ];
  camera.aspect = hw / Math.max(1, hh); camera.updateProjectionMatrix();
  renderer.setScissorTest(true);
  halves.forEach((o, i) => {
    const a = i === 0; versioneVista(i);
    MAING.f.visible = MAING.w.visible = a; MAING.u.visible = a && st.showFurn;
    CMPG.f.visible = CMPG.w.visible = !a; CMPG.u.visible = !a && st.showFurn;
    renderer.setViewport(o[0], o[1], hw, hh); renderer.setScissor(o[0], o[1], hw, hh);
    renderer.render(scene, camera);
  });
  versioneVista(0);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
  MAING.f.visible = MAING.w.visible = true; MAING.u.visible = st.showFurn;
  CMPG.f.visible = CMPG.w.visible = CMPG.u.visible = false;
  camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  $('cmpui').dataset.dir = v ? 'v' : 'h';
}

/* ------------------------- Avvio ------------------------- */
function start(){
  /* per le prove automatiche e per curiosare dalla console: lo stato della piantina (funziona anche nel sito costruito) */
  window.__piantina = st;
  initTheme();
  buildDock();
  initFileUi();
  initImpianti();
  new ResizeObserver(resize).observe(stage);
  resize();
  rebuild();
  setMode('orbit');
  const p0 = preset('orbit');
  camera.position.copy(p0.pos); controls.target.copy(p0.tgt);
  st.tween = null; controls.update();
  tastiStoria();
  initAmbiente();
  initStile();
  initRoof();
  /* tutto quello che il primo fotogramma costruirebbe (luci di casa, quartiere, tetto) lo preparo subito,
     poi compilo i materiali in sottofondo e solo allora parto a disegnare */
  ambFrame(0); contextFrame(true); roofFrame();
  prewarm().then(() => frame());
  initStorage();
  initIndietro();
  initAree();
  tornaDovEri();
  aggiorna();
  initArtifact();
  if (!st.ospite) initPwa();
  initCondividi();
  initRipristina();
}
async function boot(){
  /* attendo il font per le etichette (con tempo massimo) mentre carico la piantina */
  const font = (document.fonts && document.fonts.load)
    ? Promise.race([ document.fonts.load('600 84px Archivo'), new Promise(r => setTimeout(r, 1500)) ]).catch(() => {})
    : Promise.resolve();
  const ok = await loadPlan();
  await font;
  if (!ok){
    const h = $('hint'); h.hidden = false;
    h.textContent = 'Non riesco a caricare la piantina (data/plan.json). Apri il sito da un server web, non come file.';
    return;
  }
  start();
}
boot();
