import * as THREE from 'three';
import { $, st } from './core.js';
import { scene, sun } from './scene.js';

/* Stile della casa: «Realistico» (materiali, colori e foto dei materiali) oppure «Plastico», come il modellino
   bianco di un architetto: tutto in bianco opaco, pavimenti appena più scuri, vetri e luci come sono.
   Serve a leggere spazi e volumi senza distrarsi con colori e trame.

   Non tocco i materiali: a ogni mesh metto da parte il suo (userData.stileOrig) e le do uno dei tre bianchi.
   Dopo ogni ricostruzione della scena (st.rev cambia) o quando arriva il quartiere riapplico. */

const KEY = 'piantina-stile';
const BIANCO = new THREE.MeshStandardMaterial({ color:'#f3f1ec', roughness:.92, metalness:0 });
const PAVIMENTO = new THREE.MeshStandardMaterial({ color:'#dcd7ce', roughness:.95, metalness:0 });
const TERRENO = new THREE.MeshStandardMaterial({ color:'#e6e3dc', roughness:1, metalness:0 });
[BIANCO, PAVIMENTO, TERRENO].forEach(m => { m.userData.plastico = true; });
let stile = 'realistico';
try { if (localStorage.getItem(KEY) === 'plastico') stile = 'plastico'; } catch(_){}
let fatto = -1, nObj = -1;

/* quale bianco: le superfici quasi orizzontali in basso (pavimenti, strade) un po' più scure */
function biancoPer(o){
  const g = o.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox, alto = (b.max.y - b.min.y) * o.matrixWorld.elements[5];
  if (alto < .06) return o.matrixWorld.elements[13] + b.min.y < -5 ? TERRENO : PAVIMENTO;
  return BIANCO;
}
const tenere = m => !m || m.userData.plastico || m.transparent || m.isMeshBasicMaterial || m.isShaderMaterial || !m.isMeshStandardMaterial
  || m.userData.glow || (m.emissiveIntensity * (m.emissive.r + m.emissive.g + m.emissive.b) > 0);

function applica(){
  let n = 0;
  scene.traverse((/** @type {any} */ o) => {
    if (!o.isMesh || o.isSprite) return; n++;
    if (stile === 'plastico'){
      if (o.userData.stileOrig) return;
      if (Array.isArray(o.material)){
        if (o.material.every(tenere)) return;
        o.userData.stileOrig = o.material;
        const w = biancoPer(o);
        o.material = o.material.map(m => tenere(m) ? m : w);
      } else {
        if (tenere(o.material)) return;
        o.userData.stileOrig = o.material;
        o.material = biancoPer(o);
      }
    } else if (o.userData.stileOrig){
      o.material = o.userData.stileOrig; delete o.userData.stileOrig;
    }
  });
  /* sul bianco le ombre del sole sembrano macchie: nel plastico le schiarisco, come una luce diffusa da studio */
  sun.shadow.intensity = stile === 'plastico' ? .45 : 1;
  fatto = st.rev; nObj = n; st.matRev = (st.matRev || 0) + 1;      /* ambiente.js: le ombre della passeggiata dipendono dai materiali */
  st.redraw = Math.max(st.redraw, 4); st.shadowDirty = true;
}

/* nel ciclo di disegno: riapplico se la scena è cambiata (ricostruzione, quartiere caricato, tetto…) */
let conta = 0;
function stileFrame(){
  if (stile !== 'plastico') return;
  if (fatto !== st.rev){ applica(); return; }
  if (++conta % 30) return;                 /* ogni mezzo secondo circa controllo se sono comparsi oggetti nuovi */
  let n = 0; scene.traverse((/** @type {any} */ o) => { if (o.isMesh && !o.isSprite) n++; });
  if (n !== nObj) applica();
}
function setStile(s){
  stile = s === 'plastico' ? 'plastico' : 'realistico';
  try { localStorage.setItem(KEY, stile); } catch(_){}
  document.querySelectorAll('#ambStile button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.stile === stile)));
  applica();
}
function initStile(){
  document.querySelectorAll('#ambStile button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => setStile(b.dataset.stile)));
  setStile(stile);
}
const stileAttuale = () => stile;

export { initStile, setStile, stileAttuale, stileFrame };
