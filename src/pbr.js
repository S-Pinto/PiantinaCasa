import * as THREE from 'three';
import { st } from './core.js';

/* Materiali fotografici (PBR): colore, rilievo (normal map) e ruvidità da foto vere di Poly Haven (CC0),
   preparate da tools/texture.py in textures/ (WebP) con la loro misura reale in textures/indice.json.

   I materiali nascono subito con le trame disegnate a codice (textures.js); pbr() li segna e, appena le foto
   sono scaricate, le mette sullo stesso materiale. Così la piantina si vede subito, funziona anche dove le
   foto non ci sono (il file HTML scaricato, senza rete) e i materiali già uniti da prestazioni.js si
   aggiornano da soli, perché è lo stesso oggetto.

   uv: quanti metri vale un’unità di UV sulla geometria (1 = coordinate in metri, come pavimenti e muri).
   Livelli (setPbr, da ambiente.js secondo la qualità grafica): 'alta' colore + rilievo + ruvidità;
   'media' (telefono) solo le foto del colore, meno dati e memoria; false (Leggera) nessuna foto. */

const DIR = 'textures/';
const loader = new THREE.TextureLoader();
const imgCache = {};          /* nome_suffisso → Promise<Texture> (immagine scaricata una volta sola) */
const reg = [];               /* materiali segnati: { m, key, o, orig } */
let indice = null;
/* con la qualità Leggera già salvata non scarico nemmeno le foto (ambiente.js poi chiama setPbr) */
/** @type {false | 'alta' | 'media'} */
let attivo = (() => {
  let q = '';
  try { q = JSON.parse(localStorage.getItem('piantina-ambiente') || '{}').quality || ''; } catch(_){}
  if (!q) q = (window.matchMedia && matchMedia('(pointer:coarse)').matches) ? 'media' : 'alta';      /* come ambiente.js */
  return q === 'bassa' ? false : q === 'media' ? 'media' : 'alta';
})();

function leggiIndice(){
  if (!indice) indice = fetch(new URL(DIR + 'indice.json', document.baseURI)).then(r => r.ok ? r.json() : null).catch(() => null);
  return indice;
}
function immagine(nome, suff, srgb){
  const k = nome + '_' + suff;
  if (!imgCache[k]) imgCache[k] = new Promise(res => {
    loader.load(new URL(DIR + k + '.webp', document.baseURI).href, t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;            /* three lo limita da solo a quello che la scheda video permette */
      res(t);
    }, undefined, () => res(null));
  });
  return imgCache[k];
}
/* stessa immagine, ripetuta alla scala giusta per questo materiale */
function ripetuta(t, rep){
  const c = t.clone(); c.repeat.set(rep, rep); c.needsUpdate = true; return c;
}

async function applica(e){
  const idx = await leggiIndice();
  const info = idx && idx[e.key];
  if (!info || !attivo || e.fatto) return;
  const o = e.o, rep = (o.uv || 1) / info.m, tutto = attivo === 'alta';
  if (!o.col && !tutto) return;                          /* solo rilievo (intonaco, tessuto): non sul telefono */
  const [col, nrm, rgh] = await Promise.all([o.col ? immagine(e.key, 'col', true) : null,
    tutto ? immagine(e.key, 'nrm', false) : null, tutto ? immagine(e.key, 'rgh', false) : null]);
  if (!attivo || e.fatto || (tutto ? !nrm : !col)) return;
  const m = e.m;
  e.orig = { map:m.map, normalMap:m.normalMap, roughnessMap:m.roughnessMap, roughness:m.roughness, ns:m.normalScale.clone() };
  if (col) m.map = ripetuta(col, rep);
  if (nrm){ m.normalMap = ripetuta(nrm, rep); const ns = o.rilievo ?? 1; m.normalScale.set(ns, ns); }
  if (rgh){ m.roughnessMap = ripetuta(rgh, rep); m.roughness = o.ruvido ?? 1; }
  m.needsUpdate = true; e.fatto = true;
  st.redraw = Math.max(st.redraw, 20); st.shadowDirty = true;
}

/** segna un materiale da rendere fotografico; restituisce il materiale stesso
    @template {THREE.MeshStandardMaterial} M
    @param {M} m
    @param {string} key nome in textures/indice.json
    @param {{ col?: boolean, uv?: number, rilievo?: number, ruvido?: number }} [o]
      col: usa anche la foto del colore (altrimenti solo rilievo e ruvidità sul colore che c’è);
      rilievo: forza della normal map; ruvido: moltiplica la mappa di ruvidità
    @returns {M} */
function pbr(m, key, o){
  const e = { m, key, o:o || {}, orig:null, fatto:false };
  reg.push(e);
  if (attivo) applica(e);
  return m;
}

/** livello delle foto: 'alta', 'media' o false (qualità Leggera: spente)
    @param {false | 'alta' | 'media'} on */
function setPbr(on){
  if (on === attivo) return;
  attivo = on;
  reg.forEach(e => {
    togli(e);
    if (on) applica(e);
  });
  st.redraw = Math.max(st.redraw, 20); st.shadowDirty = true;
}
function togli(e){
  if (!e.fatto) return;
  const m = e.m, g = e.orig;
  [m.map, m.normalMap, m.roughnessMap].forEach(t => { if (t && t !== g.map && t !== g.normalMap && t !== g.roughnessMap) t.dispose(); });
  m.map = g.map; m.normalMap = g.normalMap; m.roughnessMap = g.roughnessMap; m.roughness = g.roughness; m.normalScale.copy(g.ns);
  m.needsUpdate = true; e.fatto = false;
}
/** indirizzo della foto del colore, per le miniature del catalogo; null se le foto non si usano
    (qualità Leggera, o il file HTML scaricato, accanto al quale non ci sono) */
function fotoUrl(key){
  if (!attivo || document.getElementById('plan-data')) return null;
  return new URL(DIR + key + '_col.webp', document.baseURI).href;
}
/** quante foto sono già sui materiali (per le prove) */
const pbrPronti = () => reg.filter(e => e.fatto).length;

export { fotoUrl, pbr, pbrPronti, setPbr };
