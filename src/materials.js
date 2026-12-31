import * as THREE from 'three';
import { S, X, Z } from './core.js';
import { pbr } from './pbr.js';
import { TEXDEF, baseTex, cherryBase, gresBase, liftBase, makeHerringbone, makeMosaicParquet, makeTerracotta, makeVena, normalFromCanvas, pietraPav, toTex } from './textures.js';

/* ------------------------- Materiali ------------------------- */
const mat = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color:c, roughness:.9, metalness:0 }, o||{}));
/* intonaco: rilievo leggero della pittura sui muri (le UV dei muri sono in metri, vedi worldUV in build.js) */
const wallSide = pbr(mat('#efede8'), 'intonaco', { rilievo:.35, ruvido:1 }), wallTop = mat('#2b323a', {roughness:.7});
const wallMats = [wallSide, wallSide, wallTop, wallSide, wallSide, wallSide];
const parSide = mat('#e4e1da'), parTop = mat('#cbc7be');
const parMats = [parSide, parSide, parTop, parSide, parSide, parSide];
const frameMat = mat('#39414a', {roughness:.5, metalness:.3});
/* colore degli infissi scelto per finestra o vetrata (se non c’è, il grigio antracite di sempre) */
const frameCols = {};
const frameMatFor = c => c ? (frameCols[c] || (frameCols[c] = mat(c, { roughness:.5, metalness:.2 }))) : frameMat;
const glassMat = new THREE.MeshStandardMaterial({ color:0x9ec3d6, transparent:true, opacity:.28, roughness:.1, metalness:.1, depthWrite:false });
/* Il vetro sfuma negli ultimi 80 cm davanti agli occhi: attraversando una portafinestra spariva di colpo, e con lui il velo
   azzurro su tutta la vista */
glassMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= smoothstep( .22, .8, length( vViewPosition ) );\n#include <opaque_fragment>'); };
const doorMat = mat('#b99d7b', {roughness:.7});
const doorCols = {};
const doorColorMat = c => doorCols[c] || (doorCols[c] = mat(c, { roughness:.6 }));
/* essenze per porte e infissi: la stessa venatura, tinta in modo diverso (le UV sono in metri, vedi maglia() in porte.js) */
const LEGNI = { rovere:{ n:'Rovere', c:'#cfa56f' }, frassino:{ n:'Frassino', c:'#e6d6b8' }, ciliegio:{ n:'Ciliegio', c:'#a65c37' }, noce:{ n:'Noce', c:'#7d5234' }, wenge:{ n:'Wengé', c:'#4b3830' }, fume:{ n:'Rovere fumé', c:'#6b5140' } };
const legnoCache = {}; let vena = null;
function legnoMat(k){
  if (!vena) vena = tiled(toTex(makeVena()), .8, 1.6);
  const m = legnoCache[k] || (legnoCache[k] = mat(LEGNI[k].c, { map:vena, roughness:.55 })); m.userData.legno = true; return m;
}
/* anta e telaio di una porta, telaio di una finestra o di una vetrata: prima l'essenza, poi il colore */
const antaMat = o => o.fn ? legnoMat(o.fn) : o.col ? doorColorMat(o.col) : doorMat;
const telaioMat = o => o.tc ? doorColorMat(o.tc) : antaMat(o);
const infissoMat = o => o.fn ? legnoMat(o.fn) : frameMatFor(o.col || o.fc);
const stairMat = mat('#c6c9cd');

function tiled(base, tw, th, ox, oy){
  const t = base.clone(); t.needsUpdate = true; t.repeat.set(1/tw, 1/th);
  if (ox !== undefined) t.offset.set(ox, oy);
  return t;
}
/* Parquet verniciato lucido: sotto il legno, sopra uno strato trasparente che riflette luce e cielo
   (ambiente.js gli dà il riflesso del cielo un po' più forte che al resto della scena) */
const GLOSSY = [];
const varnished = (map, rough) => {
  const m = new THREE.MeshPhysicalMaterial({ color:'#ffffff', map, roughness:rough, metalness:0, clearcoat:1, clearcoatRoughness:.09 });
  GLOSSY.push(m); return m;
};
/* legno con il rilievo ricavato dal suo stesso disegno (fughe e venature), sotto la vernice liscia */
const varnishedWood = (cv, tile, rough) => {
  const m = varnished(tiled(toTex(cv), tile, tile), rough);
  m.normalMap = tiled(normalFromCanvas(cv, 3), tile, tile); m.normalScale.set(.6, .6);
  return m;
};
const FLOORS = {
  parquet:   { name:'Parquet ciliegio',      mk:() => varnishedWood(cherryBase.image, 1, .5) },
  gres:      { name:'Gres effetto legno',    mk:() => pbr(mat('#ffffff', { map:tiled(gresBase,1.8,1.8), roughness:.42 }), 'gres', { col:true, rilievo:.7, ruvido:.7 }) },
  pietra:    { name:'Piastrelle di pietra',  mk:() => pbr(mat('#ffffff', { map:tiled(pietraPav(),.8,.8), roughness:.75 }), 'pietra', { col:true }) },
  marmo:     { name:'Marmo',                 mk:() => mat('#ffffff', { map:tiled(baseTex('marmo'),1.6,1.6), roughness:.2 }) },
  parquet2:  { name:'Parquet a mosaico',     mk:() => varnishedWood(makeMosaicParquet(), 1, .5) },
  /* il ciliegio a spina come quello di casa (disegnato su misura in textures.js), verniciato lucido */
  spina:     { name:'Parquet a spina di pesce', mk:() => varnishedWood(makeHerringbone(), 0.96, .45) },
  cemento:   { name:'Cemento',               mk:() => pbr(mat('#c3c6ca', { roughness:.9 }), 'cemento', { col:true, rilievo:.7 }) },
  balcone:   { name:'Gres da esterno',       mk:() => pbr(mat('#b7a595', { roughness:.9 }), 'esterno', { col:true, rilievo:.8 }), top:.02 },
  cotto:     { name:'Cotto da terrazzo',     mk:() => pbr(mat('#ffffff', { map:tiled(toTex(makeTerracotta()),1.2,1.2), roughness:.8 }), 'cotto', { col:true, ruvido:1 }), top:.02 },
  ascensore: { name:'Ascensore',             mk:() => mat('#ffffff', { map:tiled(liftBase, 39.4*S, 32.9*S, -X(293.8)/(39.4*S), Z(167.1)/(32.9*S)), roughness:.6 }), top:.07 }
};
const floorMatCache = {}, flatCache = {};
function flatMat(c, r){ return flatCache[c] || (flatCache[c] = mat(c, { roughness:r || .8 })); }
function floorMat(k){ if (!FLOORS[k]) k = 'parquet'; return floorMatCache[k] || (floorMatCache[k] = FLOORS[k].mk()); }
function floorMatFor(f){ return f.m === 'colore' ? flatMat(f.col || '#cccccc') : floorMat(f.m); }

/* Materiali dei muri: colore piatto e/o texture (il colore fa da tinta) */
const fmCache = {}, wmCache = {};
function finishMat(col, tx){
  if (!col && !tx) return wallSide;
  const key = (col || '') + '|' + (tx || '');
  if (fmCache[key]) return fmCache[key];
  const d = tx ? TEXDEF[tx] : null;
  const m = mat(col || (tx ? '#ffffff' : '#efede8'), { map: d ? baseTex(tx) : null, roughness: d ? d.rough : .9 });
  /* foto dove c’è (le UV di queste facce valgono d.tile metri), altrimenti il rilievo dell’intonaco */
  const foto = PBR_TX[tx || 'stucco'];
  if (foto) pbr(m, foto.key, { col:foto.col, uv: d ? d.tile : 1, rilievo:foto.rilievo });
  return (fmCache[key] = m);
}
/* trame dei muri che hanno una foto: chiave in textures/indice.json, se usare anche il colore della foto */
const PBR_TX = {
  stucco:  { key:'intonaco', col:false, rilievo:.35 },
  pietra:  { key:'blocchi',  col:true },
  spacco:  { key:'spacco',   col:true },
  mattoni: { key:'mattoni',  col:true },
  mosaico: { key:'mosaico',  col:true }
};
/* metri per unità di UV sulle facce dei muri: tutti i muri hanno UV in metri, anche quelli solo dipinti (intonaco) */
const tileOf = tx => tx ? TEXDEF[tx].tile : 1;
const finishMatD = (col, tx, def) => (!col && !tx) ? def : finishMat(col, tx);
function wallMatsFor(col, tx){
  if (!col && !tx) return wallMats;
  const key = (col || '') + '|' + (tx || '');
  if (wmCache[key]) return wmCache[key];
  const side = finishMat(col, tx);
  return (wmCache[key] = [side, side, wallTop, side, side, side]);
}

export { FLOORS, GLOSSY, LEGNI, antaMat, doorColorMat, finishMat, finishMatD, flatMat, floorMatFor, frameMatFor, glassMat, infissoMat, legnoMat, mat, parSide, parTop, stairMat, telaioMat, tileOf, tiled, wallMatsFor, wallTop };
