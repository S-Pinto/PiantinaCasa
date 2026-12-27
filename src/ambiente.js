import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { $, CX, CY, H, HEAD, S, X, Z, clamp, pointInPoly, polyArea, st } from './core.js';
import { MAING, camera, hemi, renderer, resize, scene, stage, sun } from './scene.js';
import { GLOSSY, glassMat } from './materials.js';
import { FURN, GLOW } from './furniture.js';
import { setPbr } from './pbr.js';
import { preparaPavimenti, preparaVicine, riflessi } from './riflessi.js';
import { creaFluidita } from './fluidita.js';
import { stileAttuale } from './stile.js';
import { ctxG } from './contesto.js';

/* Luce e resa: ora del giorno (sole, cielo, stelle, luci di casa), qualità grafica, post-produzione.
   Nord in alto nella piantina: x = est, z = sud. Il sole segue il percorso vero per la latitudine
   di Brindisi; "Orientamento" ruota il nord se la piantina non è allineata. */

const DEG = Math.PI / 180;
const LAT = 40.63 * DEG;            // Brindisi
/* mezzogiorno solare a Brindisi (17,9° E): 11:48 in ora solare, 12:48 con l’ora legale */
const SEASONS = { inverno:{ dec:-20, noon:11.8 }, mezza:{ dec:4, noon:12.8 }, estate:{ dec:22, noon:12.85 } };
const QUALITY = {
  alta:  { pr:2,   map:4096, post:true,  pointShadows:3, winShadow:1024, specchio:.5, rimbalzi:2 },
  media: { pr:1.5, map:2048, post:false, pointShadows:0, winShadow:512, specchio:.4, rimbalzi:2 },
  bassa: { pr:1,   map:1024, post:false, pointShadows:0, winShadow:0, specchio:0, rimbalzi:0 }
};
const AMB_KEY = 'piantina-ambiente';
/* Google Earth: la facciata dei balconi corre a 58° dal nord (misura di Mone), quindi il nord è circa 32°
   a destra dell’alto della piantina e il balcone su Via Mantova guarda a sud-sud-est (148°).
   Prima era 25°, dalla freccia della planimetria catastale. */
const NORTH_PLAN = 32;
const ambState = { night:0, winLit:0, day:1, indoor:0, sonda:0, bounce:/** @type {any} */ (null) };      // letto da contesto.js per accendere le finestre del quartiere
const coarsePointer = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);

const amb = {
  preset: 'giorno', hour: 0, season: 'mezza',
  north: NORTH_PLAN,       // gradi: il nord vero rispetto all’alto della piantina (positivo = verso destra)
  quality: coarsePointer ? 'media' : 'alta',
  lights: 'auto',          // 'auto' | 'on' | 'off'
  context: true
};
try { Object.assign(amb, JSON.parse(localStorage.getItem(AMB_KEY) || '{}')); } catch(_){}
/* salvataggi di prima: il nord era in alto (v1) o a 25° (v2); se non l’avevi cambiato a mano lo porto a quello misurato */
if (amb.v !== 3){ if (amb.v !== 2 || amb.north === 25) amb.north = NORTH_PLAN; amb.v = 3; }
if (!QUALITY[amb.quality]) amb.quality = 'alta';
if (!SEASONS[amb.season]) amb.season = 'mezza';
function saveAmb(){ try { localStorage.setItem(AMB_KEY, JSON.stringify(amb)); } catch(_){} }

/* ------------------------- Il sole ------------------------- */
function sunsetHour(season){
  const s = SEASONS[season], d = s.dec * DEG;
  return s.noon + Math.acos(clamp(-Math.tan(LAT) * Math.tan(d), -1, 1)) / DEG / 15;
}
function presetHour(p, season){
  const s = SEASONS[season], set = sunsetHour(season);
  if (p === 'tramonto') return set - 0.3;
  if (p === 'notte') return Math.min(23.6, set + 2.6);
  return s.noon + 1.6;                         // primo pomeriggio: ombre lunghe ma luce piena
}
/* direzione verso il sole (vettore unitario) e altezza sull’orizzonte in gradi */
const sunVec = new THREE.Vector3();
function sunAt(hour, season, north){
  const s = SEASONS[season], d = s.dec * DEG, h = (hour - s.noon) * 15 * DEG;
  const el = Math.asin(Math.sin(LAT)*Math.sin(d) + Math.cos(LAT)*Math.cos(d)*Math.cos(h));
  const az = Math.atan2(Math.sin(h), Math.cos(h)*Math.sin(LAT) - Math.tan(d)*Math.cos(LAT));   // da sud, positivo verso ovest
  const a = az + north * DEG;
  sunVec.set(-Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
  return el / DEG;
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function fmtHour(h){ h = ((h % 24) + 24) % 24; const m = Math.round(h * 60); return String(Math.floor(m/60) % 24).padStart(2,'0') + ':' + String(m % 60).padStart(2,'0'); }

/* ------------------------- Cielo, stelle, nebbia ------------------------- */
const sky = new Sky();
sky.scale.setScalar(1000);          // oltre il piano lontano: invisibile ai passaggi di occlusione, il cielo si disegna comunque all’infinito
sky.frustumCulled = false;
const skyU = sky.material.uniforms;
skyU.turbidity.value = 4; skyU.rayleigh.value = 1.4; skyU.mieCoefficient.value = 0.004; skyU.mieDirectionalG.value = 0.82;
if (skyU.cloudCoverage){ skyU.cloudCoverage.value = 0.32; skyU.cloudDensity.value = 0.35; skyU.cloudScale.value = 0.00025; }
scene.add(sky);

/* Cupola notturna: gradiente blu e stelle disegnate nello shader, dissolta in base all’altezza del sole */
const nightMat = new THREE.ShaderMaterial({
  uniforms: { uFade:{ value:0 }, uTime:{ value:0 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); p.z = p.w; gl_Position = p; }`,
  fragmentShader: `uniform float uFade; uniform float uTime; varying vec3 vDir;
    float hash(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    void main(){
      float y = max(vDir.y, 0.0);
      vec3 col = mix(vec3(0.045,0.07,0.12), vec3(0.006,0.012,0.03), pow(y, 0.45));
      vec3 c = floor(vDir * 260.0);
      float h = hash(c);
      float star = step(0.9965, h) * smoothstep(0.02, 0.18, vDir.y);
      float tw = 0.65 + 0.35 * sin(uTime * 2.0 + h * 80.0);
      col += vec3(0.9,0.93,1.0) * star * tw * (0.6 + 2.4 * fract(h * 37.0));
      gl_FragColor = vec4(col, uFade);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, transparent: true, depthWrite: false, fog: false
});
const nightDome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), nightMat);
nightDome.frustumCulled = false; nightDome.renderOrder = -1;
scene.add(nightDome);

scene.fog = new THREE.Fog(0xcfdbe6, 90, 400);

/* ------------------------- Ambiente riflesso (PMREM dal cielo) ------------------------- */
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new Sky(); envSky.scale.setScalar(100);
envScene.add(envSky);
let envRT = null, envAt = -1, envT = 0;
function refreshEnv(force){
  const now = performance.now();
  if (!force && (Math.abs(envAt - amb.hour) < 0.04 || now - envT < 180)) return;
  envAt = amb.hour; envT = now;
  const u = envSky.material.uniforms;
  ['turbidity','rayleigh','mieCoefficient','mieDirectionalG'].forEach(k => { u[k].value = skyU[k].value; });
  u.sunPosition.value.copy(skyU.sunPosition.value);
  if (u.cloudCoverage) u.cloudCoverage.value = 0;
  const old = envRT;
  envRT = pmrem.fromScene(envScene, 0, 0.1, 200);
  scene.environment = envRT.texture;
  GLOSSY.forEach(m => { m.envMap = envRT.texture; });
  if (old) old.dispose();
}

/* Il cielo di adesso come immagine equirettangolare ad alta dinamica (pixel in memoria), senza il disco del
   sole (il sole è la luce direzionale): serve alla Foto realistica (foto.js), che vuole un ambiente vero e
   non quello prefiltrato del PMREM, e ne legge i pixel per scegliere da dove arriva più luce. */
function skyEquirect(w){
  w = w || 512; const h = w / 2;
  refreshEnv(true);
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type:THREE.HalfFloatType });
  const u = envSky.material.uniforms, disc = u.showSunDisc ? u.showSunDisc.value : 1;
  if (u.showSunDisc) u.showSunDisc.value = 0;
  new THREE.CubeCamera(0.1, 200, cubeRT).update(renderer, envScene);
  if (u.showSunDisc) u.showSunDisc.value = disc;
  /* dalla cube map all'equirettangolare, con la stessa convenzione di three (equirectUv) */
  const rt = new THREE.WebGLRenderTarget(w, h, { type:THREE.FloatType, depthBuffer:false });
  const mat = new THREE.ShaderMaterial({
    uniforms:{ cube:{ value:cubeRT.texture } },
    vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader:`uniform samplerCube cube; varying vec2 vUv;
      void main(){ float phi = (vUv.x - .5) * 6.2831853, th = (vUv.y - .5) * 3.1415927;
        vec3 d = vec3(cos(th) * cos(phi), sin(th), cos(th) * sin(phi));
        gl_FragColor = vec4(textureCube(cube, d).rgb, 1.); }`,
    depthTest:false, depthWrite:false
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), qs = new THREE.Scene(); qs.add(quad);
  const oldRT = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(qs, camera); renderer.setRenderTarget(oldRT);
  const data = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, data);
  rt.dispose(); cubeRT.dispose(); mat.dispose(); quad.geometry.dispose();
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/* ------------------------- Luci di casa ------------------------- */
const roomLights = new THREE.Group();
scene.add(roomLights);
/* Ombre delle lampade. Ognuna è un cubo: sei disegni della casa e quasi 50 MB sulla scheda video. Rifarne tre insieme a ogni cambio di
   stanza bloccava il telefono per un terzo di secondo. Se ne ridisegna una per fotogramma, solo se è cambiato qualcosa, e chi
   smette di fare ombra passa la sua immagine a chi comincia, così non se ne creano di nuove. */
const daRifare = /** @type {Set<any>} */ (new Set());
const ombraInArrivo = () => daRifare.size > 0 || roomLights.children.some((/** @type {any} */ l) => l.castShadow && l.shadow.needsUpdate);
function ombreLampade(){
  if (!roomLights.visible || !daRifare.size || roomLights.children.some((/** @type {any} */ l) => l.castShadow && l.shadow.needsUpdate)) return;
  /* senza immagine non si può disegnare: quelle nuove subito, le altre a turno */
  const nuove = [...daRifare].filter(l => !l.shadow.map), ora = nuove.length ? nuove : [[...daRifare][0]];
  ora.forEach(l => { daRifare.delete(l); l.shadow.needsUpdate = l.castShadow; });
  if (!renderer.shadowMap.needsUpdate){      /* solo la lampada: sole e finestre restano quelli */
    sun.shadow.autoUpdate = !sun.shadow.map; winLights.forEach(l => { l.shadow.autoUpdate = !l.shadow.map; });
    renderer.shadowMap.needsUpdate = true;
  }
  st.redraw = Math.max(st.redraw, 3);
}
/* rifà le ombre delle finestre al prossimo disegno, senza toccare quella del sole se è già a posto */
function rifaiFinestre(){
  if (!renderer.shadowMap.needsUpdate) sun.shadow.autoUpdate = false;
  winLights.forEach(l => { l.shadow.autoUpdate = true; }); renderer.shadowMap.needsUpdate = true;
}
let roomLightsRev = -1, roomLightsQ = '';
const WARM = new THREE.Color('#ffd3a1');   /* circa 2700 K, luce calda da casa */
/* lampadari a soffitto: altezza della luce rispetto alla base della lampada (le campane illuminano da sotto il paralume) */
const LAMPADARI = { nuvola:.2, campana:-.16, globo:.16, lampadageo:.3, plafoniera:-.05 };
function buildRoomLights(){
  roomLightsRev = st.rev; roomLightsQ = amb.quality; nearKey = ''; daRifare.clear();
  roomLights.children.slice().forEach((/** @type {any} */ l) => { roomLights.remove(l); if (l.shadow && l.shadow.map) l.shadow.map.dispose(); if (l.dispose) l.dispose(); });
  const rooms = st.plan.floors.filter(f => f.m !== 'ascensore' && !/scale/i.test(f.name))
    .map(f => {
      const a = polyArea(f.pts) * 0.0016;
      let cx = 0, cy = 0; f.pts.forEach(p => { cx += p[0]; cy += p[1]; }); cx /= f.pts.length; cy /= f.pts.length;
      return { f, a, cx, cy, out: /balcon|veranda|terrazz/i.test(f.name) };
    })
    .filter(r => r.a > 1.2)
    .sort((p, q) => q.a - p.a);
  const nShadow = QUALITY[amb.quality].pointShadows;
  let given = 0;
  rooms.forEach(r => {
    /* nelle stanze lunghe due punti luce */
    const xs = r.f.pts.map(p => p[0]), ys = r.f.pts.map(p => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    /* la luce parte dai lampadari della stanza, se ci sono: ombre e chiarore sul soffitto vengono da dove li vedi */
    const lamp = r.out ? [] : st.plan.furniture.filter(u => LAMPADARI[u.type] && pointInPoly(u.x, u.y, r.f.pts)).slice(0, 2);
    const spots = lamp.length ? lamp.map(u => [u.x, u.y, (u.z ?? FURN[u.type].z) + LAMPADARI[u.type]]) : (!r.out && Math.max(w, d) > 2.6 * Math.min(w, d) && r.a > 6)
      ? (w > d ? [[r.cx - w/4, r.cy], [r.cx + w/4, r.cy]] : [[r.cx, r.cy - d/4], [r.cx, r.cy + d/4]])
      : [[r.cx, r.cy]];
    spots.forEach(s => {
      const l = new THREE.PointLight(WARM, 0, r.out ? 7 : 9, 2);
      l.position.set(X(s[0]), r.out ? 2.2 : s[2] || H - 0.35, Z(s[1]));
      l.userData.out = r.out;
      l.userData.base = (r.out ? 1.2 : 2.2 + Math.min(r.a, 30) * 0.12) / spots.length * (spots.length > 1 ? 1.3 : 1) * (s[2] < 2 ? .6 : 1);      /* lampade basse: vicine al tavolo, ne basta meno */
      if (!r.out && nShadow){
        /* le impostazioni le hanno tutte: in passeggiata l'ombra passa alle lampade più vicine (nearShadowLights) e quelle
           rimaste con i valori di fabbrica disegnavano righe e cerchi sulle superfici vicine */
        l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0015; l.shadow.normalBias = .03; l.shadow.radius = 5;
        l.shadow.camera.near = 0.1; l.shadow.camera.far = 9;
        l.shadow.camera.updateProjectionMatrix();      /* three lo fa solo quando crea l'immagine, che qui spesso è già di un'altra lampada */
        l.castShadow = given++ < nShadow; l.shadow.autoUpdate = false;      /* le ridisegna ombreLampade, una per volta */
      }
      roomLights.add(l);
    });
  });
  st.shadowDirty = true;
}

/* ------------------------- Luce dalle finestre (passeggiata) ------------------------- */
/* Dentro casa, con il soffitto, il sole quasi non entra e restava solo la luce diffusa: stanze piatte, senza ombre.
   In passeggiata metto la luce del cielo che entra dalle due finestre più grandi della stanza in cui sei:
   un faro largo appena fuori da ogni finestra, con l'ombra, che schiarisce il pavimento davanti
   e sfuma verso il fondo della stanza; la luce diffusa in casa scende un po', così si vede da dove arriva la luce.
   Le stesse due luci esistono sempre (accese solo in passeggiata di giorno), così i materiali non si ricompilano. */
const winLights = [0, 1].map(() => {
  const l = new THREE.SpotLight('#eef4ff', 0, 9, Math.PI * .36, .9, 1.4);
  l.castShadow = true; l.shadow.bias = -0.004; l.shadow.normalBias = 0.05; l.shadow.radius = 5;
  l.shadow.camera.near = 0.3; l.shadow.camera.far = 9;
  /* la luce che dalla finestra rimbalza su muri e soffitto: senza ombra, sfuma verso il fondo della stanza.
     È figlia del faro: si accende, si spegne e si prepara (scheduleWarm) insieme a lui */
  const b = new THREE.PointLight('#fdf8f0', 0, 6.5, 1.1); l.add(b); l.userData.bounce = b;
  scene.add(l); scene.add(l.target); l.visible = false; return l;
});
let winKey = '', winF = 0, nearKey = '';
/* stanza (pavimento) in cui sta la camera */
function roomAtCamera(){
  const px = camera.position.x / S + CX, py = camera.position.z / S + CY;
  let best = null;
  st.plan.floors.forEach(f => { if (pointInPoly(px, py, f.pts)){ const a = polyArea(f.pts); if (!best || a < best.a) best = { f, a }; } });
  return best ? best.f : null;
}
/* La stanza che conta per la luce della passeggiata. Sulla soglia fra due pavimenti c'è un tratto che non è di nessuno, e chi
   si ferma lì passava avanti e indietro a ogni passo: si cambia solo dopo un attimo nella stanza nuova. */
const dove = { f:/** @type {any} */ (null), nuova:/** @type {any} */ (null), t:0, x:0, z:0, si:false };
function aggiornaStanza(dt){
  if (st.mode !== 'walk' || st.editing){ dove.si = false; dove.f = null; return; }
  const f = roomAtCamera(), salto = Math.hypot(camera.position.x - dove.x, camera.position.z - dove.z) > 1;
  dove.x = camera.position.x; dove.z = camera.position.z;
  if (!dove.si || salto || (dove.f && f && f.id === dove.f.id) || f === dove.f){ dove.si = true; dove.f = f; dove.nuova = f; dove.t = 0; return; }
  if ((f && f.id) !== (dove.nuova && dove.nuova.id)){ dove.nuova = f; dove.t = 0; }
  dove.t += dt; st.redraw = Math.max(st.redraw, 3);
  if (dove.t > (f ? .1 : .5)) dove.f = f;
}
const fuoriCasa = f => /balcon|terrazz/i.test(f.name);
/* finestre e portefinestre sui muri della stanza, con il verso che entra nella stanza */
function roomWindows(f){
  const out = [];
  st.plan.walls.forEach(w => (w.ops || []).forEach(o => {
    if (o.t !== 'win' && o.t !== 'pf') return;
    const h = Math.abs(w.y2 - w.y1) < 1e-6, cx = h ? o.p : w.x1, cy = h ? w.y1 : o.p;
    [-1, 1].forEach(sg => {
      const nx = h ? 0 : sg, ny = h ? sg : 0;
      if (pointInPoly(cx + nx * 12, cy + ny * 12, f.pts) && !pointInPoly(cx - nx * 12, cy - ny * 12, f.pts))
        out.push({ cx, cy, nx, ny, w:o.w * S, pf:o.t === 'pf' });
    });
  }));
  return out.sort((a, b) => b.w - a.w).slice(0, 2);
}
/* quanto si schiarisce di suo una stanza (tetto.js): di giorno con la luce delle finestre un po' meno, così si vede da dove entra */
const rimbalzo = (indoor, lit) => hemi.intensity * (1.1 + .7 * indoor * ambState.day - .3 * lit);
/* mette le due luci sulle finestre della stanza f. ombreDi: la stanza per cui valgono le loro ombre già disegnate */
let ombreDi = '';
function puntaFinestre(f){
  const finestre = f && !fuoriCasa(f) ? roomWindows(f) : [];      /* sul balcone c'è già la luce del cielo */
  winLights.forEach((l, i) => {
    const r = finestre[i]; l.userData.r = r;
    if (!r) return;
    /* il faro sta 1,3 m fuori dalla finestra, poco sopra l'architrave, e guarda il pavimento 2 m dentro */
    l.position.set(X(r.cx) - r.nx * 1.3, HEAD + .5, Z(r.cy) - r.ny * 1.3);
    l.target.position.set(X(r.cx) + r.nx * 2, 0, Z(r.cy) + r.ny * 2); l.target.updateMatrixWorld();
    l.userData.bounce.position.set(r.nx * 2.1, 1.6 - l.position.y, r.ny * 2.1);      /* 80 cm dentro la stanza */
  });
}
function forzaFinestre(day){
  winLights.forEach(l => { const r = l.userData.r;
    l.userData.piena = r ? day * 90 * clamp(r.w / 1.2, .6, 1.8) * (r.pf ? 1.25 : 1) : 0;
    l.userData.pienaB = r ? day * 1.5 * clamp(r.w / 1.2, .6, 1.5) : 0; });
}
function updateWinLights(day, dt){
  const q = QUALITY[amb.quality], on = st.mode === 'walk' && !st.editing && q.winShadow > 0 && day > 0.02;
  if (!on){ if (winLights[0].visible){ winLights.forEach(l => { l.visible = false; l.intensity = l.userData.bounce.intensity = 0; }); winKey = ''; } winF = 0; ambState.winLit = 0; return; }
  const f = dove.f, key = (f ? f.id : '') + '|' + st.rev + '|' + amb.quality;
  /* cambiando stanza le due luci si spengono piano, si spostano sulle finestre nuove e si riaccendono piano */
  if (key !== winKey && winKey && winF > 0 && winLights.some(l => l.userData.r)) winF = Math.max(0, winF - dt / .3);
  else if (key !== winKey){
    winF = winKey ? 0 : 1;
    winKey = key; puntaFinestre(f); ombreDi = '';
    winLights.forEach(l => { if (l.shadow.mapSize.x !== q.winShadow){ l.shadow.mapSize.set(q.winShadow, q.winShadow); if (l.shadow.map){ l.shadow.map.dispose(); l.shadow.map = null; } } });
    /* senza finestre (corridoi, balcone) le due luci sono spente e le ombre restano quelle; altrimenti si rifanno solo le loro:
       il sole non si è mosso e la sua mappa, la più pesante, resta buona */
    if (winLights.some(l => l.userData.r)) st.shadowDirty = st.shadowDirty || 'finestre';
  } else if (winF < 1) winF = Math.min(1, winF + dt / .9);
  if (winF < 1) st.redraw = Math.max(st.redraw, 3);
  winLights.forEach(l => { if (!l.visible){ l.visible = true; st.shadowDirty = true; } });
  forzaFinestre(day);
  accendiFinestre(winF);
  ambState.winLit = winLights.some(l => l.userData.r) ? day * winF : 0;
}
/* con il cubo la luce parte piano anche per l'occhio: con una salita dritta il primo passo era già un lampo */
function accendiFinestre(t){ const k = t * t * t; winLights.forEach(l => { if (!l.visible) return; l.intensity = l.userData.piena * k; l.userData.bounce.intensity = l.userData.pienaB * k; }); }
/* L'occhio che si abitua: entrando in una stanza di giorno la vista si schiarisce, sul balcone torna normale.
   Dentro, sul parquet lucido si specchiano muri e soffitto e non il cielo: riduco il riflesso azzurro,
   che con il soffitto sopra dava al ciliegio un tono viola. */
let expBase = 1, glossBase = 0, indoorKey = '';
function updateIndoor(dt){
  const f = dove.f;
  const to = f && !fuoriCasa(f) ? 1 : 0, d = to - ambState.indoor;
  if (d) ambState.indoor = Math.abs(d) < .01 ? to : ambState.indoor + d * Math.min(1, dt * 3);
  const k = ambState.indoor * ambState.day, key = k.toFixed(3) + '|' + expBase + '|' + glossBase;
  if (key === indoorKey) return;
  indoorKey = key;
  renderer.toneMappingExposure = expBase * (1 + INDOOR.exposure * k);
  /* la vernice più opaca allarga il riflesso delle due luci di rimbalzo: niente punto luminoso sul pavimento */
  GLOSSY.forEach(m => { m.envMapIntensity = glossBase * (1 - INDOOR.gloss * k); m.clearcoatRoughness = GLOSS_ROUGH + (INDOOR.rough - GLOSS_ROUGH) * k; });
  st.redraw = Math.max(st.redraw, 4);
}
const INDOOR = { exposure:.12, gloss:.65, rough:.6 }, GLOSS_ROUGH = GLOSSY[0] ? GLOSSY[0].clearcoatRoughness : .09;
/* Ombre in passeggiata. Di suo three fa fare l'ombra solo alle facce sul retro: per un muro è quella dentro casa,
   e negli angoli fra due muri (o fra mobile e parete) passava una striscia di luce. Da dentro la fanno tutte le facce,
   con un margine più largo contro le righe sulle superfici al sole. Da fuori resta com'era: lì gli angoli interni
   non si vedono e il margine stretto tiene le ombre attaccate agli oggetti. */
let walkShadowKey = '';
function updateWalkShadows(){
  const on = st.mode === 'walk' && !st.editing, key = (on ? 'in|' + st.rev : 'out') + '|' + (st.matRev || 0);
  if (key === walkShadowKey) return;
  walkShadowKey = key;
  [MAING.f, MAING.w, MAING.u].forEach(g => g.traverse((/** @type {any} */ o) => {
    if (!o.isMesh || !o.castShadow) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.side === THREE.FrontSide) m.shadowSide = on ? THREE.DoubleSide : null; });
  }));
  sun.shadow.normalBias = on ? .07 : .025;
  st.shadowDirty = true;
}
/* In passeggiata le tre luci di casa con l'ombra sono quelle più vicine (prima: le tre stanze più grandi) */
let ombreF = 1;
function nearShadowLights(dt){
  const n = QUALITY[amb.quality].pointShadows;
  if (!n || !roomLights.visible || roomLights.children.length <= n) return;
  const walk = st.mode === 'walk', key = walk ? dove.f?.id || '' : 'big';
  const ls = /** @type {any[]} */ (roomLights.children).filter(l => !l.userData.out);
  if (key === nearKey){
    if (ombreF < 1 && !ombraInArrivo()){ ombreF = Math.min(1, ombreF + dt / .5); ls.forEach(l => { if (l.userData.entra) l.shadow.intensity = ombreF; }); st.redraw = Math.max(st.redraw, 3); }
    return;
  }
  const order = walk ? ls.slice().sort((a, b) => a.position.distanceToSquared(camera.position) - b.position.distanceToSquared(camera.position)) : ls;
  /* le ombre che se ne vanno sfumano, poi passano alle lampade nuove, dove compaiono piano */
  const via = order.filter((l, i) => i >= n && l.castShadow);
  if (walk && nearKey && nearKey !== 'big' && via.some(l => l.shadow.intensity > 0)){
    via.forEach(l => { l.shadow.intensity = Math.max(0, l.shadow.intensity - dt / .3); }); st.redraw = Math.max(st.redraw, 3); return;
  }
  const subito = !walk || !nearKey || nearKey === 'big';
  nearKey = key; ombreF = subito ? 1 : 0;
  order.forEach((l, i) => { const c = i < n; l.userData.entra = c && (!l.castShadow || l.shadow.intensity < 1); l.castShadow = c; l.shadow.intensity = c && l.userData.entra && !subito ? 0 : 1; });
  const libere = ls.filter(l => !l.castShadow && l.shadow.map);
  ls.forEach(l => { if (!l.castShadow){ daRifare.delete(l); l.shadow.needsUpdate = false; return; }
    if (!l.shadow.map && libere.length){ const v = libere.pop(); l.shadow.map = v.shadow.map; v.shadow.map = null; daRifare.add(l); }
    else if (!l.shadow.map || l.userData.entra) daRifare.add(l); });
  st.redraw = Math.max(st.redraw, 3);
}

/* ------------------------- Qualità e post-produzione ------------------------- */
let composer = null, aoPass = null, bloomPass = null;
function buildComposer(){
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  /* i tipi di three dichiarano solo 5 argomenti, ma il costruttore accetta anche aoParameters e pdParameters */
  aoPass = new /** @type {any} */ (GTAOPass)(scene, camera, w, h, undefined, { radius:0.45, distanceExponent:1.6, thickness:1.2, scale:1.1, samples:16 }, { lumaPhi:10, depthPhi:2, normalPhi:3, radius:4, rings:2, samples:16 });
  aoPass.blendIntensity = 0.9;
  /* Sugli schermi ad alta densità (Retina, telefoni) l’occlusione ambientale si calcola a metà risoluzione:
     è un’ombra morbida e non si vede la differenza, ma costa un quarto (prima era il passaggio più pesante). */
  const aoSetSize = aoPass.setSize.bind(aoPass);
  aoPass.setSize = (sw, sh) => { const k = renderer.getPixelRatio() > 1.25 ? 0.5 : 1; aoSetSize(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k))); };
  composer.addPass(aoPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.25, 0.55, 0.9);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  composer.setPixelRatio(pr); composer.setSize(w, h);
}
function applyQuality(){
  const q = QUALITY[amb.quality];
  setPbr(amb.quality === 'bassa' ? false : amb.quality === 'media' ? 'media' : 'alta');    /* foto dei materiali (pbr.js) */
  leggiFluidita(); scalaOra = 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  sun.shadow.mapSize.set(q.map, q.map);
  if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; }
  if (q.post && !composer) buildComposer();
  resize(); sizeComposer();
  roomLightsRev = -1;                // ricostruisco le luci: cambiano le ombre
  st.shadowDirty = true;
  scheduleWarm();
}
/* Quando si accendono le luci di casa (sera) cambia il numero di luci, e la scheda video deve ricompilare
   tutti i materiali: prima la casa si bloccava 1-2 secondi al primo passaggio a "Notte" o "Tramonto".
   Poco dopo l'avvio (e dopo un cambio di qualità) preparo in sottofondo anche i materiali dell'altro stato. */
let warmTimer = 0, warmRT = null;
function scheduleWarm(){
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => {
    if (!st.plan || !renderer.compileAsync) return;
    if (roomLightsRev !== st.rev || roomLightsQ !== amb.quality) return scheduleWarm();     /* luci non ancora pronte */
    const was = roomLights.visible, dome = nightDome.visible, wl = winLights[0].visible;
    roomLights.visible = !was; nightDome.visible = true;
    /* con la post-produzione la scena si disegna in un’immagine intermedia (senza tone mapping): i materiali sono altri */
    const post = composer && QUALITY[amb.quality].post, prevRT = renderer.getRenderTarget();
    try {
      if (post) renderer.setRenderTarget(composer.readBuffer);
      renderer.compileAsync(scene, camera).catch(() => {});
      /* e quelli della passeggiata di giorno, con la luce delle finestre */
      if (QUALITY[amb.quality].winShadow){ roomLights.visible = amb.lights === 'on'; winLights.forEach(l => { l.visible = true; }); renderer.compileAsync(scene, camera).catch(() => {});
        /* senza post-produzione (telefono) lo specchio del pavimento si disegna comunque in un'immagine a parte, con materiali suoi */
        if (!post){ renderer.setRenderTarget(warmRT || (warmRT = new THREE.WebGLRenderTarget(4, 4, { type:THREE.HalfFloatType }))); renderer.compileAsync(scene, camera).catch(() => {}); } }
    }
    catch(_){}
    finally { renderer.setRenderTarget(prevRT); roomLights.visible = was; nightDome.visible = dome; winLights.forEach(l => { l.visible = wl; }); }
  }, 2500);
}
/* All’apertura: preparo tutti i materiali della scena prima del primo disegno. Con compileAsync la scheda video
   li compila in parallelo, senza bloccare la pagina; prima il primo fotogramma li compilava tutti di fila
   (una sessantina) e la piantina restava ferma per qualche secondo appena aperta. */
function prewarm(){
  if (!renderer.compileAsync) return Promise.resolve();
  preparaPavimenti();
  const post = composer && QUALITY[amb.quality].post, prevRT = renderer.getRenderTarget();
  let p;
  try {
    if (post) renderer.setRenderTarget(composer.readBuffer);
    p = renderer.compileAsync(scene, camera);
  } catch(_){ p = Promise.resolve(); }
  finally { renderer.setRenderTarget(prevRT); }
  /* in ogni caso non aspetto più di qualche secondo */
  return Promise.race([ p.catch(() => {}), new Promise(r => setTimeout(r, 4000)) ]);
}
function sizeComposer(){
  if (!composer) return;
  const w = stage.clientWidth, h = stage.clientHeight;
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
}
new ResizeObserver(sizeComposer).observe(stage);

/* ------------------------- Ora del giorno: transizioni ------------------------- */
let hourTarget = presetHour(amb.preset, amb.season), hourFrom = hourTarget, hourT = 1, lastLook = '';
amb.hour = typeof amb.hour === 'number' && amb.hour > 4 ? amb.hour : hourTarget;
hourFrom = amb.hour; hourTarget = amb.hour;
const listeners = [];
function onAmbChange(fn){ listeners.push(fn); }
function setHour(h, animate){
  h = clamp(h, 5, 23.99);
  if (animate){ hourFrom = amb.hour; hourTarget = h; hourT = 0; }
  else { amb.hour = hourTarget = hourFrom = h; hourT = 1; }
  saveAmb();
  listeners.forEach(f => f());
}
function setPreset(p){
  amb.preset = p;
  setHour(presetHour(p, amb.season), true);
}
function setSeason(s){
  if (!SEASONS[s]) return;
  amb.season = s;
  if (amb.preset !== 'custom') setHour(presetHour(amb.preset, s), true); else { saveAmb(); listeners.forEach(f => f()); }
}
function setQuality(q){ if (!QUALITY[q]) return; amb.quality = q; saveAmb(); applyQuality(); listeners.forEach(f => f()); }
function setLights(v){ amb.lights = v; saveAmb(); lastLook = ''; scheduleWarm(); listeners.forEach(f => f()); }
function setNorth(v){ amb.north = v; saveAmb(); lastLook = ''; listeners.forEach(f => f()); }
function presetOf(h){
  const set = sunsetHour(amb.season);
  if (h >= set + 0.9 || h < 5.8) return 'notte';
  if (h >= set - 1.2) return 'tramonto';
  return 'giorno';
}

const C1 = new THREE.Color(), C2 = new THREE.Color(), FOGC = new THREE.Color();
function applyAmbLook(){
  const el = sunAt(amb.hour, amb.season, amb.north);
  const day = smooth(-4, 8, el);                     // 0 notte, 1 giorno
  const low = 1 - smooth(2, 28, el);                 // luce radente e calda
  /* sole o luna */
  if (el > -3){
    sun.position.copy(sunVec).multiplyScalar(40);
    C1.set('#fff4e3'); C2.set('#ff9a52'); sun.color.copy(C1).lerp(C2, low * 0.85);
    sun.intensity = 5.2 * smooth(-3, 6, el);
  } else {
    sun.position.set(-14, 30, -12);
    sun.color.set('#9db4ff'); sun.intensity = 0.45;
  }
  sun.target.position.set(0, 0, 0);
  /* cielo diurno */
  skyU.sunPosition.value.copy(sunVec);
  skyU.rayleigh.value = 1.2 + low * 2.4;
  skyU.turbidity.value = 3.5 + low * 7;
  skyU.mieCoefficient.value = 0.004 + low * 0.006;
  sky.visible = el > -10;
  nightMat.uniforms.uFade.value = 1 - smooth(-9, 1, el);
  /* di giorno la cupola delle stelle è trasparente: non la disegno (era uno shader su ogni pixel dello sfondo) */
  nightDome.visible = nightMat.uniforms.uFade.value > 0.001;
  /* luce diffusa */
  C1.set('#dce8f6'); C2.set('#ffd0a8');
  hemi.color.copy(C1).lerp(C2, low * 0.6).lerp(new THREE.Color('#3a4f7a'), 1 - day);
  /* dal basso arriva la luce rimbalzata da pavimenti e muri chiari: senza, le stanze in ombra diventano blu notte */
  hemi.groundColor.set('#a8957c').lerp(new THREE.Color('#151a24'), 1 - day);
  hemi.intensity = 0.1 + 0.62 * day + 0.2 * low * day;
  scene.environmentIntensity = 0.006 + 0.016 * day;     /* il cielo di Sky è in HDR: ne basta poco */
  /* il parquet verniciato riflette di più (la vernice lucida); di notte quasi niente */
  GLOSSY.forEach(m => { if (m.envMap !== scene.environment){ m.envMap = scene.environment; } });
  glossBase = scene.environmentIntensity * 1.3; expBase = 0.9 + (1 - day) * 0.5 + low * 0.15 * day;
  ambState.night = 1 - day; ambState.day = day;
  /* nebbia del colore dell’orizzonte */
  C1.set('#c9d8e6'); C2.set('#e7b48c'); FOGC.copy(C1).lerp(C2, low * day).lerp(new THREE.Color('#0b111d'), 1 - day);
  scene.fog.color.copy(FOGC);
  /* luci di casa */
  const k = amb.lights === 'on' ? 1 : amb.lights === 'off' ? 0 : 1 - smooth(-3, 7, el);
  roomLights.children.forEach((/** @type {any} */ l) => { l.intensity = l.userData.base * k; });
  /* di giorno le luci di casa sono spente: le tolgo del tutto, così ogni pixel non le calcola a vuoto */
  roomLights.visible = k > 0.001;
  glassMat.emissive.copy(WARM); glassMat.emissiveIntensity = 0.35 * k;
  /* lampade degli arredi accese con le luci di casa; schermi e strisce LED sempre accesi, più vivi di sera */
  GLOW.forEach(m => { const gl = m.userData.glow; m.emissiveIntensity = gl.base * (gl.night ? k : .55 + .45 * k); });
  /* il bagliore serve alle luci accese la sera; di giorno (soglia alta, forza 0,1) quasi non si vede
     ma costava un quarto del tempo di ogni fotogramma: lo accendo solo quando fa buio o le luci sono accese */
  if (bloomPass){ bloomPass.strength = 0.06 + 0.06 * (1 - day); bloomPass.threshold = 1.15; bloomPass.enabled = day < 0.9 || k > 0.05; }
  st.shadowDirty = true;
  refreshEnv(hourT >= 1);
  return el;
}

/* ------------------------- Un fotogramma ------------------------- */
let wallsScale = 1, wasEditing = false, confronto = false;
function ambFrame(dt){
  if (!st.plan) return;
  if (roomLightsRev !== st.rev || roomLightsQ !== amb.quality){ buildRoomLights(); lastLook = ''; }
  if (hourT < 1){
    hourT = Math.min(1, hourT + dt / 2.2);
    const k = hourT < .5 ? 4*hourT*hourT*hourT : 1 - Math.pow(-2*hourT+2, 3)/2;
    amb.hour = hourFrom + (hourTarget - hourFrom) * k;
    listeners.forEach(f => f());
  }
  const look = amb.hour.toFixed(3) + amb.season + amb.north + amb.lights + amb.quality;
  if (look !== lastLook){ lastLook = look; applyAmbLook(); }      /* applyAmbLook aggiorna già i riflessi del cielo */
  aggiornaStanza(dt); updateWinLights(ambState.day, dt); nearShadowLights(dt); updateIndoor(dt); updateWalkShadows();
  nightMat.uniforms.uTime.value += dt;
  if (skyU.time) skyU.time.value += dt;
  /* ombre: ricalcolo solo se qualcosa si muove */
  const ws = MAING.w.scale.y;
  /* in modifica le ombre si ricalcolano solo quando cambia qualcosa (rebuild e trascinamenti lo segnalano),
     non a ogni fotogramma: prima il sole e le luci con ombra ridisegnavano la casa 20 volte per fotogramma */
  if (ws !== wallsScale || st.editing !== wasEditing){ st.shadowDirty = true; wallsScale = ws; }
  wasEditing = st.editing;
  if (!!st.cmpId !== confronto){ confronto = !!st.cmpId; st.shadowDirty = true; }
  roomLights.children.forEach((/** @type {any} */ l) => { l.shadow.autoUpdate = confronto; });
  if (confronto){ renderer.shadowMap.autoUpdate = true; sun.shadow.autoUpdate = true; winLights.forEach(l => { l.shadow.autoUpdate = true; }); return; }
  renderer.shadowMap.autoUpdate = false;
  if (st.shadowDirty === true) roomLights.children.forEach((/** @type {any} */ l) => { if (l.castShadow && !l.shadow.needsUpdate) daRifare.add(l); });
  if (st.shadowDirty){
    if (!renderer.shadowMap.needsUpdate || st.shadowDirty === true) sun.shadow.autoUpdate = st.shadowDirty === true || !sun.shadow.map;
    winLights.forEach(l => { l.shadow.autoUpdate = true; });
    renderer.shadowMap.needsUpdate = true; st.shadowDirty = false;
  }
  ombreLampade();
}
/* In passeggiata, con il soffitto, la stanza si illumina e si riflette con la sua sonda (riflessi.js) e il pavimento
   lucido fa da specchio. Vale solo mentre disegno: subito dopo torna l'ambiente del cielo, quello che usano le altre viste
   e la Foto realistica. */
const SONDA = { soffusa:.1, cielo:.45 };      /* quanta luce diffusa finta resta in casa (del soffitto e del cielo): il resto lo dà la sonda */
const chiaveLuce = () => [st.rev, st.matRev || 0, amb.hour.toFixed(2), amb.season, amb.north, amb.lights, amb.quality, st.showFurn, amb.context].join('|');
/* Fermi in passeggiata, senza niente da ridisegnare: preparo un pezzo per volta i riflessi delle stanze vicine. Le luci delle
   finestre vanno un momento in quella stanza, con le loro ombre, e tornano subito dove erano; le ombre della stanza in cui si
   sta si rifanno solo se serve disegnare di nuovo (renderView). true finché c'è da fare. */
function preparaIntanto(){
  const q = QUALITY[amb.quality], b = ambState.bounce;
  if (st.mode !== 'walk' || st.editing || st.cmpId || !q.specchio || stileAttuale() === 'plastico' || !envRT || !b || !b.parent.visible || !dove.f || hourT < 1 || st.shadowDirty || renderer.shadowMap.needsUpdate) return false;
  const diGiorno = winLights[0].visible;
  if (diGiorno ? winF < 1 : q.pointShadows > 0) return false;      /* di sera in Alta le ombre delle lampade seguono la stanza in cui si è */
  const d2 = f => { let m = Infinity; f.pts.forEach(p => { m = Math.min(m, Math.hypot(X(p[0]) - camera.position.x, Z(p[1]) - camera.position.z)); }); return m; };
  const stanze = st.plan.floors.filter(f => !/ascensore|scale/i.test(f.name) && !fuoriCasa(f)).map(f => ({ f, d:d2(f) })).sort((a, c) => a.d - c.d).map(o => o.f);
  return preparaVicine({ stanze, luce:chiaveLuce(), passate:q.rimbalzi, cattura:f => on => {
    if (diGiorno){
      puntaFinestre(on ? f : dove.f); forzaFinestre(ambState.day); accendiFinestre(on ? 1 : winF);
      const accese = winLights.some(l => l.userData.r);
      if (on && accese && ombreDi !== f.id){ rifaiFinestre(); ombreDi = f.id; }
    }
    if (on){ preparaIntanto.b = b.intensity; b.intensity = rimbalzo(1, diGiorno && winLights.some(l => l.userData.r) ? ambState.day : 0); } else b.intensity = preparaIntanto.b;
  } });
}
preparaIntanto.b = 0;
function preparaRiflessi(){
  if (ombreDi && ombreDi !== (dove.f && dove.f.id)){      /* le ombre delle finestre sono rimaste a una stanza vicina */
    rifaiFinestre(); ombreDi = '';
  }
  const q = QUALITY[amb.quality], b = ambState.bounce, attiva = st.mode === 'walk' && !st.editing && !st.cmpId && q.specchio > 0 && stileAttuale() !== 'plastico' && !!envRT;
  const f = attiva && b && b.parent.visible ? dove.f : null, stanza = f && !fuoriCasa(f) ? f : null;
  const era = { e:scene.environment, k:scene.environmentIntensity, b:b ? b.intensity : 0, h:hemi.intensity, g:GLOSSY.map(m => m.envMapIntensity) };
  const mescola = (da, a, t) => da + (a - da) * t;
  /* lo specchio: sul telefono solo in casa e senza il quartiere */
  const leggero = !q.post, piena = Math.min(1, scalaOra), sp = q.specchio * (leggero ? fluidita.valori.specchio : st.fastMotion ? .6 : 1);
  const dentro = riflessi({ stanza, cielo:{ tex:envRT && envRT.texture, k:era.k }, scala:attiva && !(leggero && !stanza) ? sp : 0, scalaPiena:q.specchio / piena, passate:q.rimbalzi, ferma:hourT >= 1, attiva,
    pronta:!(roomLights.visible && ombraInArrivo()) && (!winLights[0].visible || winKey.split('|')[0] === (stanza ? stanza.id : '')),
    nascosti:leggero ? [ctxG] : [],
    luce:chiaveLuce(),
    /* lo scatto si fa con la luce che la stanza avrà a regime, non con quella a metà di un passaggio */
    cattura:(on, ombre) => {
      scene.environmentIntensity = era.k; hemi.intensity = era.h; b.intensity = on ? rimbalzo(1, winLights.some(l => l.visible && l.userData.r) ? ambState.day : 0) : era.b;
      accendiFinestre(on ? 1 : winF); if (on && ombre !== false) rifaiFinestre(); },
    applica:d => {      /* l'intensità del cielo è già dentro l'immagine */
      scene.environmentIntensity = 1;
      GLOSSY.forEach((m, i) => { m.envMap = scene.environment; m.envMapIntensity = mescola(era.g[i] / era.k, 1, d); });
      b.intensity = era.b * mescola(1, SONDA.soffusa, d); hemi.intensity = era.h * mescola(1, SONDA.cielo, d);
    } });
  if (dentro === null) return null;
  return () => { scene.environment = era.e; scene.environmentIntensity = era.k; b.intensity = era.b; hemi.intensity = era.h; GLOSSY.forEach((m, i) => { m.envMap = era.e; m.envMapIntensity = era.g[i]; }); };
}
/* ------------------------- Fluidità (fluidita.js) ------------------------- */
const FL_KEY = 'piantina-fluidita';
let fluidita = creaFluidita(null), scalaOra = 1;
function leggiFluidita(){
  let r = null; try { r = JSON.parse(localStorage.getItem(FL_KEY) || 'null'); } catch(_){}
  fluidita = creaFluidita(r && r.q === amb.quality ? r : null);
}
/* densità di punti adesso: ridotta mentre ci si muove. Con la post-produzione (qualità Alta) cambiarla a ogni sosta costa
   troppo (tutte le immagini intermedie da rifare): lì resta ridotta anche da fermi */
function densita(inMoto){
  const q = QUALITY[amb.quality], k = inMoto || q.post ? fluidita.valori.pixel : 1;
  if (k === scalaOra) return false;
  scalaOra = k;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr) * k);
  if (q.post) sizeComposer();
  return true;
}
function tempoFotogramma(ms){
  if (!coarsePointer || !fluidita.tempo(ms)) return;
  try { localStorage.setItem(FL_KEY, JSON.stringify({ q:amb.quality, ...fluidita.ricordo() })); } catch(_){}
}

const livelloFluidita = () => fluidita.livello;

function renderView(){
  const torna = preparaRiflessi();
  if (composer && QUALITY[amb.quality].post && !st.editing){ aoPass.enabled = !st.fastMotion; composer.render(); }
  else renderer.render(scene, camera);
  if (torna) torna();
}

/* ------------------------- Pannello "Luce" ------------------------- */
const apanel = $('apanel'), btnAmb = $('btnAmb');
function toggleAmb(open){
  apanel.hidden = !open; btnAmb.setAttribute('aria-expanded', String(open));
  if (open){ const mp = $('menu'); if (mp && !mp.hidden) $('btnMenu').click(); }
}
btnAmb.addEventListener('click', e => { e.stopPropagation(); toggleAmb(apanel.hidden); });
document.addEventListener('pointerdown', e => {
  if (!apanel.hidden && !apanel.contains(e.target) && !btnAmb.contains(e.target)) toggleAmb(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !apanel.hidden) toggleAmb(false); });
function bindSeg(id, attr, fn){
  $(id).querySelectorAll('button').forEach(b => b.addEventListener('click', () => fn(b.dataset[attr])));
}
document.querySelectorAll('[data-tod]').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => setPreset(b.dataset.tod)));
bindSeg('ambSeason', 'season', setSeason);
bindSeg('ambQ', 'q', setQuality);
bindSeg('ambLights', 'lights', setLights);
$('ambRange').addEventListener('input', e => { amb.preset = 'custom'; setHour(+e.target.value, false); });
$('ambNorth').addEventListener('input', e => setNorth(+e.target.value));
const TOD_ICON = { giorno:'#i-sun', tramonto:'#i-sunset', notte:'#i-moon' };
function syncAmbUi(){
  const p = presetOf(hourT < 1 ? hourTarget : amb.hour);
  document.querySelectorAll('[data-tod]').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.tod === p)));
  $('ambSeason').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.season === amb.season)));
  $('ambQ').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === amb.quality)));
  $('ambLights').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lights === amb.lights)));
  const r = $('ambRange'); if (document.activeElement !== r) r.value = amb.hour.toFixed(2);
  $('ambHour').textContent = fmtHour(amb.hour);
  $('ambNorth').value = amb.north; $('ambNorthV').textContent = (amb.north > 0 ? '+' : '') + amb.north + '°';
  $('ambSunset').textContent = 'Tramonto alle ' + fmtHour(sunsetHour(amb.season));
  btnAmb.querySelector('use').setAttribute('href', TOD_ICON[p]);
  btnAmb.querySelector('.vl').textContent = p === 'giorno' ? 'Giorno' : p === 'tramonto' ? 'Tramonto' : 'Notte';
}
onAmbChange(syncAmbUi);

function initAmbiente(){
  applyQuality();
  syncAmbUi();
}

export { SEASONS, amb, ambFrame, ambState, densita, initAmbiente, livelloFluidita, preparaIntanto, prewarm, renderView, rimbalzo, setHour, skyEquirect, sunAt, sunVec, sunsetHour, tempoFotogramma };
