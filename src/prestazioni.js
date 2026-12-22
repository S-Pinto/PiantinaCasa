import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr } from './pbr.js';

/* Prestazioni: la scena è fatta di centinaia di piccoli pezzi (muri, davanzali, montanti, facciate…).
   Ogni pezzo costa una chiamata di disegno alla scheda video, anche se è fermo.
   Qui unisco i pezzi fissi di un gruppo che hanno lo stesso materiale in un'unica forma:
   l'immagine resta identica, ma la scheda video lavora molto meno. */

/* una faccia (gruppo) di una geometria multi-materiale come geometria a sé */
function subGeometry(g, grp){
  const out = new THREE.BufferGeometry();
  for (const k in g.attributes) out.setAttribute(k, g.attributes[k]);
  const idx = g.index.array.slice(grp.start, grp.start + grp.count);
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function mergeStatic(group){
  const buckets = new Map(), done = [];
  group.children.forEach(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.keep || o.userData.merged || o.children.length) return;
    const g = o.geometry;
    if (!g || !g.attributes.position || g.morphAttributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some(m => !m || m.transparent)) return;      /* il vetro resta a parte: va ordinato per trasparenza */
    if (o.matrixAutoUpdate) o.updateMatrix();
    const parts = [];
    if (Array.isArray(o.material)){
      if (!g.index || !g.groups.length) return;
      g.groups.forEach(grp => parts.push([o.material[grp.materialIndex], subGeometry(g, grp)]));
    } else parts.push([o.material, g]);
    parts.forEach(([m, pg]) => {
      if (!m) return;
      let geo = pg.index ? pg.toNonIndexed() : pg.clone();
      geo.applyMatrix4(o.matrix);
      const keys = Object.keys(geo.attributes).sort().join(',');
      const key = m.uuid + '|' + o.castShadow + '|' + o.receiveShadow + '|' + keys;
      if (!buckets.has(key)) buckets.set(key, { m, cast:o.castShadow, recv:o.receiveShadow, geos:[] });
      buckets.get(key).geos.push(geo);
    });
    done.push(o);
  });
  if (done.length < 2) return 0;
  done.forEach(o => { group.remove(o); o.geometry.dispose(); });
  let n = 0;
  buckets.forEach(b => {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    b.geos.forEach(x => { if (x !== geo) x.dispose(); });
    if (!geo) return;
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, b.m);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.userData.merged = true;
    group.add(mesh); n++;
  });
  return done.length - n;
}

/* Quartiere: ogni facciata, strada o tetto ha la sua copia della texture solo per cambiare quante volte
   si ripete (repeat/offset). Così ogni pezzo aveva un materiale diverso e non si poteva unire.
   Qui sposto la ripetizione dentro le coordinate della forma (uv; uv1 per la texture delle finestre accese)
   e uso un solo materiale per ogni combinazione uguale: l'immagine non cambia, i pezzi si possono unire. */
const TEX_KEYS = ['map', 'emissiveMap'];
function texKey(t){ return t ? [t.source.uuid, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.flipY].join(',') : '-'; }
function matKey(m){
  const c = x => x ? x.getHexString() : '';
  return [m.type, c(m.emissive), m.emissiveIntensity, m.roughness, m.metalness, m.side, m.transparent, m.opacity, m.alphaTest,
    m.depthWrite, m.depthTest, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.flatShading, m.fog, m.vertexColors,
    m.toneMapped, m.envMapIntensity, m.normalMap ? 'n' : '', m.roughnessMap ? 'r' : '', m.aoMap ? 'a' : '', m.alphaMap ? 'al' : '',
    texKey(m.map), texKey(m.emissiveMap)].join('|');
}
function bakeUvTransforms(group){
  const shared = new Map(), swap = new Map();
  group.children.forEach(o => {
    const m = o.material;
    if (!o.isMesh || o.isInstancedMesh || o.children.length || o.userData.keep || Array.isArray(m) || !m || !m.isMeshStandardMaterial) return;
    if (!m.map && !m.emissiveMap) return;
    if (m.normalMap || m.roughnessMap || m.aoMap || m.alphaMap || m.lightMap || m.metalnessMap || m.bumpMap) return;
    const g = o.geometry; if (!g || !g.attributes.uv) return;
    if (m.vertexColors || g.attributes.color || TEX_KEYS.some(k => m[k] && (m[k].channel !== 0 || m[k].isRenderTargetTexture || !m[k].source))) return;
    const key = matKey(m);
    let sm = shared.get(key);
    if (!sm){
      sm = m.clone(); sm.color.setRGB(1, 1, 1); sm.vertexColors = true;     /* la tinta passa sui vertici: edifici di colori diversi, un solo materiale */
      TEX_KEYS.forEach((k, i) => { if (!m[k]) return; const t = m[k].clone(); t.offset.set(0, 0); t.repeat.set(1, 1); t.rotation = 0; t.center.set(0, 0); t.channel = i; sm[k] = t; });
      shared.set(key, sm);
    }
    const ng = g.clone();
    TEX_KEYS.forEach((k, i) => {
      const t = m[k]; if (!t) return;
      t.updateMatrix();
      const e = t.matrix.elements, src = g.attributes.uv, n = src.count, a = new Float32Array(n * 2);
      for (let j = 0; j < n; j++){ const u = src.getX(j), v = src.getY(j); a[2*j] = e[0]*u + e[3]*v + e[6]; a[2*j+1] = e[1]*u + e[4]*v + e[7]; }
      ng.setAttribute(i ? 'uv1' : 'uv', new THREE.BufferAttribute(a, 2));
    });
    const n = g.attributes.position.count, ca = new Float32Array(n * 3), col = m.color;
    for (let j = 0; j < n; j++){ ca[3*j] = col.r; ca[3*j+1] = col.g; ca[3*j+2] = col.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    o.geometry = ng; g.dispose();
    swap.set(m, sm); o.material = sm;
  });
  return swap;     /* vecchio materiale -> materiale condiviso */
}

/* Arredi: ogni mobile è un gruppo di tanti pezzetti (gambe, ante, maniglie, cuscini…), quasi 500 in tutta la casa.
   I materiali sono condivisi fra i mobili (stessa tinta = stesso materiale), quindi a scena ferma
   unisco tutti i pezzi di tutti i mobili per materiale: da ~480 chiamate di disegno a qualche decina,
   e lo stesso nel calcolo delle ombre. Mentre trascini un mobile gli arredi restano separati
   (si ricostruiscono a ogni movimento); al rilascio tutto si riunisce. */
/* Molti mobili differiscono solo per la tinta (legno, tessuto, laccato…): per unirli lo stesso
   sposto il colore del materiale sui vertici e uso un solo materiale "bianco" per ogni combinazione
   di ruvidità, metallo e lati. L'aspetto non cambia: è lo stesso calcolo della luce, col colore letto dal vertice. */
const tintCache = new Map();
function tintable(m){
  return m && m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.map && !m.normalMap && !m.roughnessMap
    && !m.vertexColors && !m.userData.glow && m.emissiveIntensity * (m.emissive.r + m.emissive.g + m.emissive.b) === 0
    && m.opacity === 1 && !m.alphaTest;
}
function tintMat(m){
  const fp = m.userData.pbr;
  const k = [m.roughness, m.metalness, m.side, m.flatShading, m.envMapIntensity, m.wireframe, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.depthWrite, m.colorWrite, fp ? fp.key : ''].join('|');
  let t = tintCache.get(k);
  if (!t){
    t = m.clone(); t.color.setRGB(1, 1, 1); t.vertexColors = true; t.name = 'tinta';
    t.userData = {};
    if (fp) pbr(t, fp.key, fp.o);          /* tessuto: rilievo e ruvidità della foto, il colore resta sui vertici */
    tintCache.set(k, t);
  }
  return t;
}
/* UV in metri proiettate dal lato che la faccia guarda (come worldUV in build.js): la trama del tessuto ha la
   stessa grandezza su un cuscino e su un divano lungo, invece di allungarsi con la faccia */
function metricUV(g, sc){
  const p = g.attributes.position, n = g.attributes.normal; if (!n) return;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++){
    const x = p.getX(i) * sc.x, y = p.getY(i) * sc.y, z = p.getZ(i) * sc.z;
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az){ uv[2*i] = x; uv[2*i+1] = z; }
    else if (ax >= az){ uv[2*i] = z; uv[2*i+1] = y; }
    else { uv[2*i] = x; uv[2*i+1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function tintMesh(o){
  if (Array.isArray(o.material) || !tintable(o.material)) return;
  const g = o.geometry.clone(), n = g.attributes.position.count, c = o.material.color;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++){ a[3*i] = c.r; a[3*i+1] = c.g; a[3*i+2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (o.material.userData.pbr) metricUV(g, o.scale);
  o.geometry = g; o.material = tintMat(o.material);
}

function mergeDeep(group){
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const flat = new THREE.Group(), moved = [];
  group.traverse(o => {
    if (o === group || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.keep) return;
    const m = new THREE.Mesh(o.geometry, o.material);
    m.matrixAutoUpdate = false;
    m.matrix.multiplyMatrices(inv, o.matrixWorld);
    m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder;
    tintMesh(m);
    flat.add(m); moved.push(o);
  });
  if (moved.length < 2) return 0;
  moved.forEach(o => { o.parent.remove(o); });
  /* i gruppi rimasti vuoti se ne vanno */
  group.children.slice().forEach(c => { let any = false; c.traverse(x => { if (x !== c && (x.isMesh || x.isLine || x.isPoints || x.isSprite)) any = true; }); if (!any && !c.isMesh) group.remove(c); });
  const saved = mergeStatic(flat);
  /* i pezzi non uniti (vetri trasparenti) tengono la loro matrice già calcolata */
  flat.children.slice().forEach(m => group.add(m));
  return saved;
}

export { bakeUvTransforms, mergeDeep, mergeStatic };
