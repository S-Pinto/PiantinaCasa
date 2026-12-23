import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { $, st } from './core.js';
import { camera, canvas, renderer, scene } from './scene.js';
import { controls } from './views.js';
import { setEditing } from './editor.js';
import { skyEquirect } from './ambiente.js';

/* Foto realistica: la vista di adesso calcolata in path tracing (three-gpu-pathtracer), cioè seguendo
   la luce che rimbalza su pareti, pavimenti e mobili: ombre morbide, luce riflessa, colori che si
   tingono a vicenda, riflessi veri del parquet lucido. L'immagine migliora a ogni passata (campione):
   dopo qualche decina è già bella, poi si salva in PNG.

   La libreria si scarica solo la prima volta che si usa (import dinamico). La scena è la stessa del
   disegno normale, con qualche aggiustamento finché la foto è aperta:
   - il cielo diventa un'immagine equirettangolare (skyEquirect) e fa da sfondo e da luce d'ambiente;
   - restano solo le superfici "vere" (MeshStandard/Physical/Basic): niente cielo disegnato, scritte,
     guide dell'editor, misure;
   - gli oggetti ripetuti (alberi, auto, lampioni: InstancedMesh) diventano mesh normali, perché il
     path tracer li vedrebbe tutti nello stesso punto.
   Spostare la camera ricomincia la foto. */

const PASSATE = 400;            /* campioni per pixel dopo i quali la foto è finita */
let pt = null, cielo = null, attiva = false, preparo = false;
let nascosti = [], aggiunti = [], prima = null;

const vera = m => m && (m.isMeshStandardMaterial || m.isMeshBasicMaterial);

/* tolgo dalla foto quello che non è una superficie della casa, e srotolo gli oggetti ripetuti */
function preparaScena(){
  nascosti = []; aggiunti = [];
  scene.updateMatrixWorld(true);
  scene.traverseVisible((/** @type {any} */ o) => {
    if (o.isSprite || o.isLine || o.isPoints){ nascosti.push(o); return; }
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (!ms.every(vera) || o.userData.noFoto){ nascosti.push(o); return; }
    if (o.isInstancedMesh && o.count > 0){
      const parts = [], m4 = new THREE.Matrix4(), col = new THREE.Color();
      for (let i = 0; i < o.count; i++){
        o.getMatrixAt(i, m4);
        const g = o.geometry.clone().applyMatrix4(m4);
        if (o.instanceColor){
          o.getColorAt(i, col);
          const n = g.attributes.position.count, a = new Float32Array(n * 3);
          const base = g.attributes.color;
          for (let k = 0; k < n; k++){
            a[3*k] = col.r * (base ? base.getX(k) : 1); a[3*k+1] = col.g * (base ? base.getY(k) : 1); a[3*k+2] = col.b * (base ? base.getZ(k) : 1);
          }
          g.setAttribute('color', new THREE.BufferAttribute(a, 3));
        }
        parts.push(g);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach(g => g.dispose());
      if (merged){
        let mat = o.material;
        if (o.instanceColor && !mat.vertexColors){ mat = mat.clone(); mat.vertexColors = true; }
        const m = new THREE.Mesh(merged, mat);
        m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld);
        scene.add(m); m.updateMatrixWorld(true); aggiunti.push(m);
      }
      nascosti.push(o);
    }
  });
  /* Le luci spente: il path tracer le conta lo stesso (non guarda se il gruppo che le contiene è nascosto) e a ogni raggio ne
     sceglie una a caso. Con una ventina di lampade spente, di giorno il sole toccava a un raggio su venti: tanta grana. */
  scene.traverse((/** @type {any} */ o) => {
    if (!o.isLight || !o.visible) return;
    let accesa = o.intensity > 0;
    for (let p = o.parent; p && accesa; p = p.parent) accesa = p.visible;
    if (!accesa) nascosti.push(o);
  });
  nascosti.forEach(o => { o.userData.fotoVis = o.visible; o.visible = false; });
  prima = { env:scene.environment, bg:scene.background, envI:scene.environmentIntensity, fog:scene.fog };
  if (cielo) cielo.dispose();
  cielo = skyEquirect(512);
  scene.environment = cielo; scene.background = cielo; scene.fog = null;
  scene.backgroundIntensity = 1;
}
/* Il path tracer unisce tutte le forme in una. Se i colori dei vertici sono a volte a 3 e a volte a 4 numeri, la libreria
   (0.0.28, mergeGeometries.js) li copia nel verso sbagliato: alberi, palazzi e mobili tinti uscivano neri, oppure no,
   secondo quale forma capitava per prima. Glieli do tutti a 4, solo mentre li legge; la funzione restituita li rimette com'erano. */
function coloriA4(){
  const era = new Map();
  scene.traverseVisible((/** @type {any} */ o) => {
    const g = o.isMesh && o.geometry, c = g && g.attributes.color;
    if (!c || c.itemSize === 4 || era.has(g)) return;
    const a = new Float32Array(c.count * 4);
    for (let i = 0; i < c.count; i++){ a[4*i] = c.getX(i); a[4*i+1] = c.getY(i); a[4*i+2] = c.getZ(i); a[4*i+3] = 1; }
    era.set(g, c); g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  });
  return () => era.forEach((c, g) => g.setAttribute('color', c));
}
function ripristinaScena(){
  nascosti.forEach(o => { o.visible = o.userData.fotoVis !== false; delete o.userData.fotoVis; });
  aggiunti.forEach(m => { scene.remove(m); m.geometry.dispose(); });
  nascosti = []; aggiunti = [];
  if (prima){ scene.environment = prima.env; scene.background = prima.bg; scene.environmentIntensity = prima.envI; scene.fog = prima.fog; scene.backgroundIntensity = 1; prima = null; }
  if (cielo){ cielo.dispose(); cielo = null; }
}

function stato(t){ $('fotoStato').textContent = t; }
function barra(k){ $('fotoBar').style.transform = 'scaleX(' + Math.max(0, Math.min(1, k)) + ')'; }

async function apri(){
  if (attiva || preparo) return;
  if (st.editing) setEditing(false);
  preparo = true; attiva = true; st.foto = true;
  document.body.dataset.foto = '1';
  $('fotoui').hidden = false; $('fotoSave').disabled = true;
  stato('Preparo la foto…'); barra(0);
  controls.enabled = false;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));     /* il messaggio si vede prima del lavoro pesante */
  try {
    const { WebGLPathTracer } = await import('three-gpu-pathtracer');
    if (!attiva) return;
    if (!pt){
      pt = new WebGLPathTracer(renderer);
      pt.tiles.set(2, 2);                 /* a pezzi: la pagina resta reattiva anche su schede video lente */
      pt.minSamples = 1; pt.renderDelay = 0; pt.fadeDuration = 300;
      pt.bounces = 6; pt.transmissiveBounces = 4; pt.filterGlossyFactor = .5;
      pt.multipleImportanceSampling = true;
    }
    preparaScena();
    stato('Calcolo la geometria…');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const rimetti = coloriA4();
    try { pt.setScene(scene, camera); } finally { rimetti(); }            /* qualche secondo di calcolo: la scritta sopra è già visibile */
    if (!attiva) return;
    stato('Calcolo la luce…');
  } catch(e){
    console.error('Foto realistica non disponibile', e);
    stato('Foto realistica non disponibile su questo dispositivo.');
    ripristinaScena();
  } finally { preparo = false; }
}
function chiudi(){
  if (!attiva) return;
  attiva = false; st.foto = false;
  delete document.body.dataset.foto;
  $('fotoui').hidden = true;
  controls.enabled = true;
  if (st.pano && !$('panoPlay').dataset.paused) controls.autoRotate = true;     /* tornando al Panorama riparte la rotazione */
  if (!preparo) ripristinaScena();
  if (pt) pt.reset();
  st.redraw = Math.max(st.redraw, 20); st.shadowDirty = true;
}

/* un passo della foto: chiamato dal ciclo di disegno (main.js) al posto del disegno normale */
function fotoFrame(){
  if (!attiva || preparo || !pt || !prima) return;
  pt.renderSample();
  const n = Math.floor(pt.samples);
  barra(n / PASSATE);
  if (n >= 3) $('fotoSave').disabled = false;
  stato(n >= PASSATE ? 'Foto pronta' : 'Calcolo la luce… ' + n + ' / ' + PASSATE);
  if (n >= PASSATE) pt.pausePathTracing = true;
}

async function salva(){
  if (!attiva || !pt || !prima) return;
  /* il browser svuota la tela dopo averla mostrata: la ridisegno e la leggo nello stesso istante, altrimenti il PNG è vuoto */
  fotoFrame();
  const url = canvas.toDataURL('image/png');
  const name = 'via-verona-foto-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png';
  try {
    const dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null;
    if (dl){ await dl.save({ filename:name, data:await (await fetch(url)).blob() }); return; }
  } catch(e){ if (e && e.code === 'declined') return; }
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

function initFoto(){
  $('btnFoto').addEventListener('click', () => { if (attiva) chiudi(); else apri(); });
  /* dal Panorama: ferma la rotazione e fa la foto di quella inquadratura */
  $('panoFoto').addEventListener('click', () => { controls.autoRotate = false; apri(); });
  $('fotoExit').addEventListener('click', chiudi);
  $('fotoSave').addEventListener('click', salva);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && attiva) chiudi(); });
  /* se la finestra cambia misura la foto ricomincia (il path tracer segue da solo la grandezza della tela) */
  window.addEventListener('resize', () => { if (attiva && pt){ pt.pausePathTracing = false; pt.reset(); } });
}
/** per le prove: quanti campioni ha la foto */
const fotoCampioni = () => pt ? pt.samples : 0;

export { fotoCampioni, fotoFrame, initFoto };
