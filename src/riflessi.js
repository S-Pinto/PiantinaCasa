import * as THREE from 'three';
import { H, X, Z, st } from './core.js';
import { MAING, camera, editG, labelsG, renderer, scene, sun } from './scene.js';
import { GLOSSY, floorMatFor } from './materials.js';
import { colliders } from './build.js';

/* Riflessi, luce rimbalzata e ombre sfumate della passeggiata.

   1. Sonda della stanza: dal centro della stanza fotografo tutto intorno (muri, mobili, finestre) e uso quell'immagine
      come ambiente al posto del cielo. Vetri, acciaio, laccati e specchi riflettono la stanza vera, e la luce diffusa
      prende il colore di quello che c'è intorno (il ciliegio scalda le pareti vicine). Ogni stanza ha la sua, si rifà
      solo quando cambia la luce o l'arredo. Passando da una stanza all'altra, o sul balcone, la luce si scioglie in
      quella nuova (vedi "Dissolvenza"): di netto sembrava che cambiasse il motore grafico.
   2. Pavimento lucido: la stanza ridisegnata allo specchio sotto il pavimento, sfocata quanto la vernice.
      È il riflesso esatto, non un'approssimazione, perché i pavimenti sono tutti alla stessa quota.
   3. Ombre: nette dove l'oggetto tocca, più sfumate dove chi fa ombra è lontano.

   I pezzi di shader di three si cambiano qui, al caricamento, prima che qualunque materiale sia compilato. */

const PIANO = 0.04;                       /* quota dei pavimenti interni: spessore .06 da −.02 (buildFloor in build.js) */
const coarse = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);

/* ------------------------- Shader ------------------------- */
/* Valori comuni a tutti i materiali: oggetti semplici e non Vector3, perché three copia i Vector3 per ogni materiale
   mentre questi li passa per riferimento, e basta cambiarli in un posto solo. */
const box = { min:{ x:0, y:0, z:0 }, max:{ x:0, y:0, z:0 }, pos:{ x:0, y:0, z:0 }, on:{ x:0, y:0, z:0 } };
const phys = /** @type {any} */ (THREE.ShaderLib.physical.uniforms);
phys.rfMin = { value:box.min }; phys.rfMax = { value:box.max }; phys.rfPos = { value:box.pos }; phys.rfOn = { value:box.on };

const chunk = /** @type {any} */ (THREE.ShaderChunk);
function sostituisci(nome, da, a){
  if (!chunk[nome].includes(da)){ console.warn('riflessi: ' + nome + ' è cambiato in three'); return; }
  chunk[nome] = chunk[nome].replace(da, a);
}
/* la sonda è scattata dal centro: correggo la direzione del riflesso per il punto della stanza in cui ci si specchia */
sostituisci('envmap_physical_pars_fragment', '#ifdef USE_ENVMAP', `#ifdef USE_ENVMAP
  #ifdef STANDARD
  uniform vec3 rfMin, rfMax, rfPos, rfOn;
  vec3 rfStanza( vec3 dir ) {
    if ( rfOn.x < .001 ) return dir;
    vec3 fuori = ( vec4( - vViewPosition, 0. ) * viewMatrix ).xyz + cameraPosition, p = clamp( fuori, rfMin + .01, rfMax - .01 );
    /* fuori dalla stanza la correzione sfuma: con un taglio netto a 6 cm, proprio dove stanno i telai di finestre e vetrate,
       bastava un errore di arrotondamento per farli lampeggiare */
    float quanto = rfOn.x * ( 1. - smoothstep( .1, .7, distance( fuori, p ) ) );
    if ( quanto <= 0. ) return dir;
    vec3 d = mix( dir, vec3( 1e-4 ), lessThan( abs( dir ), vec3( 1e-4 ) ) );
    vec3 t = max( ( rfMin - p ) / d, ( rfMax - p ) / d );
    return normalize( mix( dir, normalize( p + d * min( t.x, min( t.y, t.z ) ) - rfPos ), quanto ) );
  }
  #else
  vec3 rfStanza( vec3 dir ) { return dir; }
  #endif`);
sostituisci('envmap_physical_pars_fragment', 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
  'reflectVec = rfStanza( transformDirectionByInverseViewMatrix( reflectVec, viewMatrix ) );');
/* la luce diffusa della sonda è presa in un punto solo: con il ciliegio il soffitto diventava rosa. La stempero un po' */
sostituisci('envmap_physical_pars_fragment', 'return PI * envMapColor.rgb * envMapIntensity;', `#ifdef STANDARD
				envMapColor.rgb = mix( envMapColor.rgb, vec3( luminance( envMapColor.rgb ) ), .65 * rfOn.x );
			#endif
			return PI * envMapColor.rgb * envMapIntensity;`);

/* Ombre. La mappa delle ombre risponde solo "in ombra / alla luce": per sapere quanto è lontano chi fa ombra guardo
   quanta ombra resta spostando il punto verso la luce (di circa mezzo metro e due metri). shadowRadius sopra 50 = sole, con quella sfumatura
   (la parte oltre 50 è il raggio massimo in pixel della mappa); sotto, raggio fisso.
   I campioni sono fitti quanto basta perché il filtro della scheda video li unisca: niente rotazione casuale per pixel,
   che con il sole (molto più forte della luce diffusa) lasciava una grana di puntini. Dove i primi 8 campioni sono d'accordo
   (quasi tutta l'immagine) mi fermo lì. */
const N = coarse ? 12 : 32, NF = coarse ? 8 : 20, NP = coarse ? 5 : 12;
{
  const src = chunk.shadowmap_pars_fragment, i = src.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;'), j = src.indexOf('* 0.2;', i);
  if (i < 0 || j < 0) console.warn('riflessi: le ombre di three sono cambiate');
  else chunk.shadowmap_pars_fragment = src.slice(0, i) + `
        vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
        float r = shadowRadius;
        if ( r > 50. ) {
          float rMax = r - 50.;
          shadow = 0.;
          for ( int k = 0; k < 8; k ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, 8, 0. ) * rMax * 1.15 * texelSize, shadowCoord.z ) );
          if ( shadow > .001 && shadow < 7.999 ) {
            float vicino = 0., lontano = 0.;
            for ( int k = 0; k < 8; k ++ ) {
              vec2 o = shadowCoord.xy + vogelDiskSample( k, 8, 0. ) * rMax * texelSize;
              vicino += 1. - texture( shadowMap, vec3( o, shadowCoord.z - .0056 ) );
              lontano += 1. - texture( shadowMap, vec3( o, shadowCoord.z - .0225 ) );
            }
            r = mix( 1.3, rMax * .45, smoothstep( 0., 4., vicino ) );
            r = mix( r, rMax, smoothstep( 0., 4., lontano ) );
            shadow = 0.;
            for ( int k = 0; k < ${N}; k ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, ${N}, 0. ) * r * texelSize, shadowCoord.z ) );
            shadow /= ${N}.;
          } else shadow /= 8.;
        } else {
          shadow = 0.;
          for ( int k = 0; k < ${NF}; k ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, ${NF}, 0. ) * r * texelSize, shadowCoord.z ) );
          shadow /= ${NF}.;
        }` + src.slice(j + '* 0.2;'.length);
}
/* stesse ombre senza grana per le lampade */
sostituisci('shadowmap_pars_fragment', 'for ( int i = 0; i < 5; i ++ ) {', `for ( int i = 0; i < ${NP}; i ++ ) {`);
sostituisci('shadowmap_pars_fragment', 'vogelDiskSample( i, 5, phi );', `vogelDiskSample( i, ${NP}, 0. );`);
{ const s = chunk.shadowmap_pars_fragment, k = s.lastIndexOf('shadow *= 0.2;'); if (k > 0) chunk.shadowmap_pars_fragment = s.slice(0, k) + `shadow /= ${NP}.;` + s.slice(k + 14); }
sun.shadow.radius = 50 + (coarse ? 3.5 : 8);

/* ------------------------- Pavimento lucido ------------------------- */
const U = { rfTex:{ value:/** @type {any} */ (null) }, rfMat:{ value:new THREE.Matrix4() }, rfForza:{ value:0 }, rfScala:{ value:1 } };
/** @param {THREE.MeshStandardMaterial} m  @param {number} lod sfocatura del riflesso (0 = specchio)  @param {number} rilievo quanto il disegno del legno muove il riflesso */
function lucida(m, lod, rilievo){
  if (m.userData.riflette) return;
  m.userData.riflette = true;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D rfTex; uniform mat4 rfMat; uniform float rfForza, rfScala;
        vec3 rfPavimento( vec3 p, vec2 mossa, float lod ) {
          lod = max( 0., lod + rfScala );      /* specchio disegnato più piccolo (mentre ci si muove): stessa sfocatura a vista */
          vec4 q = rfMat * vec4( p.x, p.y + .05, p.z, 1. );      /* poco sopra: contro i muri la sfocatura non pesca il vuoto sotto il pavimento */
          vec2 c = q.xy / q.w + mossa;
          float a = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) * 6.2831853;
          vec2 px = exp2( lod ) / vec2( textureSize( rfTex, 0 ) ); vec3 s = vec3( 0. );
          for ( int k = 0; k < 8; k ++ ) { float f = float( k ), r = sqrt( ( f + .5 ) / 8. ) * 1.1;
            vec3 t = min( textureLod( rfTex, c + vec2( cos( a + f * 2.4 ), sin( a + f * 2.4 ) ) * r * px, lod ).rgb, vec3( 3. ) );
            s += t / ( 1. + luminance( t ) ); }      /* media compressa: una finestra al sole non lascia puntini */
          s /= 8.; return s / ( 1. - min( .8, luminance( s ) ) );
        }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef USE_ENVMAP
        if ( rfForza > 0. ) {
          vec3 rfN = transformNormalByInverseViewMatrix( normal, viewMatrix ), rfG = transformNormalByInverseViewMatrix( nonPerturbedNormal, viewMatrix );
          if ( rfG.y > .9 ) {
            vec3 rfP = ( vec4( - vViewPosition, 0. ) * viewMatrix ).xyz + cameraPosition;
            vec3 rfC = rfPavimento( rfP, rfN.xz * ${rilievo.toFixed(4)}, ${lod.toFixed(2)} );
            #ifdef USE_CLEARCOAT
              /* anche il legno sotto la vernice prende la luce dallo specchio, molto sfocata: con la sonda si vedeva una riga
                 sul pavimento dove finisce la stanza */
              radiance = mix( radiance, rfPavimento( rfP, vec2( 0. ), 5. ), rfForza );
              clearcoatRadiance = mix( clearcoatRadiance, rfC * 1.8, rfForza );      /* cera e vernice nuove: un po' più del vetro */
            #else
              radiance = mix( radiance, rfC, rfForza );
            #endif
          }
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'riflette' + lod + '|' + rilievo;
  m.needsUpdate = true;
}

const mCam = new THREE.PerspectiveCamera();
const piano = new THREE.Plane(), clipP = new THREE.Vector4(), qv = new THREE.Vector4();
const vN = new THREE.Vector3(0, 1, 0), vP = new THREE.Vector3(0, PIANO, 0), vT = new THREE.Vector3(), rot = new THREE.Matrix4();
let mRT = null;
const dim = new THREE.Vector2();
function disegnaSpecchio(scala, piena, forza, nascosti){
  U.rfScala.value = Math.log2(scala / piena);
  renderer.getDrawingBufferSize(dim);
  const w = Math.max(64, Math.round(dim.x * scala)), h = Math.max(64, Math.round(dim.y * scala));
  if (!mRT) mRT = new THREE.WebGLRenderTarget(w, h, { type:THREE.HalfFloatType, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter, magFilter:THREE.LinearFilter });
  else if (mRT.width !== w || mRT.height !== h) mRT.setSize(w, h);
  /* camera specchiata rispetto al pavimento */
  camera.updateMatrixWorld();
  rot.extractRotation(camera.matrixWorld);
  mCam.position.setFromMatrixPosition(camera.matrixWorld); mCam.position.y = 2 * PIANO - mCam.position.y;
  vT.set(0, 0, -1).applyMatrix4(rot); vT.y = -vT.y; vT.add(mCam.position);
  mCam.up.set(0, 1, 0).applyMatrix4(rot); mCam.up.y = -mCam.up.y;
  mCam.lookAt(vT);
  mCam.near = camera.near; mCam.far = camera.far;
  mCam.updateMatrixWorld();
  mCam.projectionMatrix.copy(camera.projectionMatrix);
  U.rfMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mCam.projectionMatrix).multiply(mCam.matrixWorldInverse);
  /* il piano vicino della camera diventa il pavimento: quello che sta sotto non si vede (Lengyel, proiezione obliqua) */
  piano.setFromNormalAndCoplanarPoint(vN, vP).applyMatrix4(mCam.matrixWorldInverse);
  clipP.set(piano.normal.x, piano.normal.y, piano.normal.z, piano.constant);
  const e = mCam.projectionMatrix.elements;
  qv.set((Math.sign(clipP.x) + e[8]) / e[0], (Math.sign(clipP.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  clipP.multiplyScalar(2 / clipP.dot(qv));
  e[2] = clipP.x; e[6] = clipP.y; e[10] = clipP.z + 1; e[14] = clipP.w;
  mCam.projectionMatrixInverse.copy(mCam.projectionMatrix).invert();
  const era = renderer.getRenderTarget(), via = [labelsG, editG, MAING.f, ...nascosti].filter(g => g.visible);
  via.forEach(g => { g.visible = false; });
  U.rfForza.value = 0; U.rfTex.value = null;      /* non si legge l'immagine mentre la si disegna */
  try { renderer.setRenderTarget(mRT); renderer.clear(); renderer.render(scene, mCam); }
  finally { renderer.setRenderTarget(era); via.forEach(g => { g.visible = true; }); }
  U.rfTex.value = mRT.texture; U.rfForza.value = forza;
}

/* ------------------------- Sonda della stanza ------------------------- */
/** @type {Map<string, { rt:THREE.WebGLCubeRenderTarget, box:any }>} */
const sonde = new Map();
const MAX_SONDE = 14;      /* tutte le stanze di casa: circa 4 MB l'una, e rifarle era il lavoro più pesante della passeggiata */
let luceKey = '', sondaT = 0;
/* la sonda in uso resta viva finché non ce n'è un'altra pronta, anche se non è più fra quelle conservate */
let inUso = /** @type {any} */ (null);
function vuotaSonde(tieni){
  scarta();
  sonde.forEach(s => { if (!tieni || s !== inUso) s.rt.dispose(); }); sonde.clear();
  if (!tieni){
    if (inUso) inUso.rt.dispose(); inUso = null; box.on.x = 0;
    misti.forEach(r => r.dispose()); misti = []; meta = null; fonte = null; forzaS = -1;
    /* anche le immagini di lavoro dello scatto graduale: fuori dalla passeggiata non servono */
    if (cubo){ cubo.renderTarget.dispose(); cubo = null; }
    if (pmremG._sourceTarget){ pmremG._sourceTarget.dispose(); pmremG._sourceTarget = null; }
  }
}
/* punto libero più vicino al centro della stanza (non dentro un pilastro o un mobile alto) */
function centro(b){
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, dx = (b.x1 - b.x0) / 2, dz = (b.z1 - b.z0) / 2;
  const libero = (x, z) => !colliders.some(c => x > c.x0 - .3 && x < c.x1 + .3 && z > c.z0 - .3 && z < c.z1 + .3);
  for (const k of [0, .3, .55]) for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]])
    if (libero(cx + i * k * dx, cz + j * k * dz)) return [cx + i * k * dx, cz + j * k * dz];
  return [cx, cz];
}
function inquadra(f){
  const xs = f.pts.map(p => X(p[0])), zs = f.pts.map(p => Z(p[1]));
  const b = { x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs) }, c = centro(b);
  return { pos:new THREE.Vector3(c[0], 1.5, c[1]), box:{ min:[b.x0, PIANO, b.z0], max:[b.x1, H, b.z1], pos:[c[0], 1.5, c[1]] } };
}

/* Scatto graduale: una faccia del cubo per fotogramma, invece di 12 disegni della casa tutti nello stesso
   fotogramma, che bloccavano la passeggiata a ogni porta. Nel frattempo si vede con la sonda della stanza di prima
   (o, appena si entra in passeggiata, con la luce del cielo). */
let lavoro = /** @type {any} */ (null), cubo = null;
function scarta(){ if (lavoro){ if (lavoro.rt) lavoro.rt.dispose(); if (lavoro.filtro) lavoro.filtro.rt.dispose(); } lavoro = null; }
/* Anche il filtro del PMREM (centinaia di campioni per punto) costa quanto vari fotogrammi: lo faccio a pezzi. three lo esegue
   tutto di fila chiamando _renderCube per ogni livello di sfocatura; qui segno le chiamate e poi ne faccio una parte per volta.
   Se in una versione futura _renderCube non c'è più, il filtro torna a farsi tutto insieme. */
const pmremG = /** @type {any} */ (new THREE.PMREMGenerator(renderer));
const TANTI = 'GGX_SAMPLES 256u';
function preparaFiltro(tex){
  const pezzi = [];
  if (typeof pmremG._renderCube === 'function'){
    pmremG._renderCube = (target, lod, mat) => {
      /* 64 campioni invece di 256, presi da livelli un po' più sfocati: l'immagine è la stessa e il filtro costa un quarto */
      if (mat.uniforms.lodBias && mat.fragmentShader.includes(TANTI)){ mat.fragmentShader = mat.fragmentShader.replace(TANTI, 'GGX_SAMPLES 64u'); mat.needsUpdate = true; mat.userData.pochi = true; }
      const u = {}; for (const k in mat.uniforms) u[k] = mat.uniforms[k].value;
      if (mat.userData.pochi && u.roughness > 0) u.lodBias += 1;
      const usa = () => { for (const k in u) mat.uniforms[k].value = u[k]; };
      if (target === pmremG._sourceTarget || lod !== 1){
        pezzi.push([() => { usa(); pmremG._renderCube(target, lod, mat); }]);
      } else for (let f = 0; f < 6; f += 2) pezzi.push([() => {      /* il livello più pesante, due facce per volta */
        usa(); pmremG._boxMesh.material = mat;
        const n = target.width >> lod; target.viewport.set(0, 0, n, n);
        for (const g of [f, f + 1]){ renderer.setRenderTarget(target, g, lod); renderer.render(pmremG._boxMesh, pmremG._cubeCamera.children[g]); }
        target.viewport.set(0, 0, target.width, target.height);
      }]);
    };
  }
  let rt;
  try { rt = pmremG.fromCubemap(tex); } finally { delete pmremG._renderCube; }
  return { rt, pezzi };
}
/** un pezzo di scatto; restituisce la sonda quando è pronta */
function scattaUnPezzo(f, passate, cattura, vicina = false){
  if (!lavoro || lavoro.id !== f.id){ scarta(); lavoro = { id:f.id, ...inquadra(f), giro:0, faccia:0, rt:null }; }
  const L = lavoro; L.vicina = vicina;
  if (L.faccia === 6){      /* le sei facce ci sono: le filtro */
    if (!L.filtro) L.filtro = preparaFiltro(cubo.renderTarget.texture);
    const era = renderer.getRenderTarget(), pezzo = L.filtro.pezzi.shift();
    if (pezzo){ try { pezzo.forEach(p => p()); } finally { renderer.setRenderTarget(era); } }
    if (L.filtro.pezzi.length) return null;
    if (L.rt) L.rt.dispose();
    L.rt = L.filtro.rt; L.filtro = null; L.giro++; L.faccia = 0;
    if (L.giro < passate) return null;
    lavoro = null; return { rt:L.rt, box:L.box };
  }
  if (!cubo){
    cubo = new THREE.CubeCamera(.05, 200, new THREE.WebGLCubeRenderTarget(256, { type:THREE.HalfFloatType, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter }));
    cubo.coordinateSystem = renderer.coordinateSystem; cubo.updateCoordinateSystem();
  }
  cubo.position.copy(L.pos); cubo.updateMatrixWorld();
  const via = [labelsG, editG].filter(g => g.visible); via.forEach(g => { g.visible = false; });
  const env = scene.environment, envI = scene.environmentIntensity, gl = GLOSSY.map(m => [m, m.envMap, m.envMapIntensity]), era = renderer.getRenderTarget(), tono = renderer.toneMapping;
  const eraForza = U.rfForza.value, eraBox = box.on.x;
  U.rfForza.value = 0; box.on.x = 0;
  cattura(true, false);
  try {
    scene.environmentIntensity = L.giro ? .8 : 0; if (L.rt) scene.environment = L.rt.texture;
    gl.forEach(([m]) => { m.envMap = scene.environment; m.envMapIntensity = L.giro ? .8 : 0; });
    renderer.setRenderTarget(cubo.renderTarget, L.faccia); renderer.clear();
    cubo.renderTarget.texture.generateMipmaps = L.faccia === 5;
    renderer.render(scene, cubo.children[L.faccia]);
    L.faccia++;
  } finally {
    cattura(false);
    renderer.setRenderTarget(era); renderer.toneMapping = tono;
    scene.environment = env; scene.environmentIntensity = envI; gl.forEach(([m, e, k]) => { m.envMap = e; m.envMapIntensity = k; });
    U.rfForza.value = eraForza; box.on.x = eraBox;
    via.forEach(g => { g.visible = true; });
  }
  return null;
}

/* ------------------------- Dissolvenza ------------------------- */
/* L'ambiente usato in passeggiata è sempre un'immagine sola, "misti[0]", in cui il cielo o la sonda della stanza nuova prendono
   piano il posto di quello che si vedeva prima (copiato in "misti[1]", così va bene anche se si cambia di nuovo a metà).
   Mescolo le immagini già filtrate, tutte della stessa misura: i materiali non se ne accorgono e non costa niente in più. */
const DISSOLVE = 1.4;      /* secondi */
/** @type {THREE.WebGLCubeRenderTarget[]} */
let misti = [];
/* verso cosa si va (chi: oggetto o nome; k: intensità; dentro: 1 = sonda di una stanza, 0 = cielo) e da dove si è partiti */
let meta = /** @type {any} */ (null), fonte = /** @type {any} */ (null), avanti = 1, oraPrima = 0, forzaS = -1, scalaS = 0;
const mescola = new THREE.ShaderMaterial({
  uniforms:{ da:{ value:/** @type {any} */ (null) }, a:{ value:/** @type {any} */ (null) }, k:{ value:1 }, t:{ value:1 }, lod:{ value:0 } },
  vertexShader:chunk.cube_vert,
  fragmentShader:`varying vec3 vWorldDirection; uniform samplerCube da, a; uniform float k, t, lod;
    void main(){ vec3 d = normalize( vWorldDirection ), c = textureLod( a, d, lod ).rgb * k;
      gl_FragColor = vec4( t < 1. ? mix( textureLod( da, d, lod ).rgb, c, t ) : c, 1. ); }`,
  side:THREE.BackSide, depthTest:false, depthWrite:false, blending:THREE.NoBlending, toneMapped:false });
const scatola = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), mescola);
let occhi = /** @type {any} */ (null);
/* un'immagine come quelle del PMREM di three: un cubo con i livelli di sfocatura già pronti */
function nuovoMisto(tex){
  const r = new THREE.WebGLCubeRenderTarget(tex.mipmaps[0].width, { type:THREE.HalfFloatType, minFilter:THREE.LinearMipmapLinearFilter, generateMipmaps:false, colorSpace:THREE.LinearSRGBColorSpace, depthBuffer:false });
  const t = /** @type {any} */ (r.texture); tex.mipmaps.forEach(l => t.mipmaps.push({ width:l.width, height:l.height })); t.isPMREMTexture = true;
  return r;
}
/* Rifare tutto a ogni fotogramma costava un terzo in più per tutta la dissolvenza: i livelli sfocati, che sono la luce diffusa,
   si aggiornano un fotogramma sì e uno no; quelli nitidi, più grandi e visibili solo negli specchi, a turno negli altri. */
const TURNI = [[2, 9, 0, 6], [1, 1, 0, 6], [2, 9, 0, 6], [0, 0, 0, 3], [2, 9, 0, 6], [0, 0, 3, 6]];      /* livelli da, a; facce da, a (escluse) */
let turno = 0;
function mescolaIn(rt, da, m, t, tutto){
  if (!occhi){ occhi = new THREE.CubeCamera(1, 10, rt); occhi.coordinateSystem = renderer.coordinateSystem; occhi.updateCoordinateSystem(); occhi.updateMatrixWorld(); }
  const u = mescola.uniforms, era = renderer.getRenderTarget();
  u.da.value = da; u.a.value = m.tex; u.k.value = m.k; u.t.value = t;
  const [l0, l1, f0, f1] = tutto ? [0, 9, 0, 6] : TURNI[turno++ % TURNI.length];
  m.tex.mipmaps.forEach((l, lod) => {
    if (lod < l0 || lod > l1) return;
    u.lod.value = lod; rt.viewport.set(0, 0, l.width, l.height);
    for (let f = f0; f < f1; f++){ renderer.setRenderTarget(rt, f, lod); renderer.render(/** @type {any} */ (scatola), occhi.children[f]); }
  });
  rt.viewport.set(0, 0, rt.width, rt.height); renderer.setRenderTarget(era);
}
const morbido = t => t * t * (3 - 2 * t);
/** porta l'ambiente verso m = { chi, tex, k, dentro, box } e restituisce quanto si è dentro una stanza (0-1) */
function dissolvi(m, dt){
  if (!misti.length) misti = [nuovoMisto(m.tex), nuovoMisto(m.tex)];      /* cielo e stanze hanno la stessa misura (256) */
  const adesso = { dentro:box.on.x, min:{ ...box.min }, max:{ ...box.max }, pos:{ ...box.pos } };
  let rifai = false, tutto = true;
  if (!meta){ avanti = 1; fonte = null; rifai = true; }
  else if (meta.chi !== m.chi){ misti.reverse(); fonte = adesso; avanti = 0; rifai = true; }
  else if (meta.tex !== m.tex || meta.k !== m.k) rifai = true;      /* il cielo che cambia con l'ora si segue subito */
  meta = m;
  if (avanti < 1){ avanti = Math.min(1, avanti + dt / DISSOLVE); tutto = rifai || avanti === 1; rifai = true; st.redraw = Math.max(st.redraw, 3); }
  const t = morbido(avanti);
  if (rifai) mescolaIn(misti[0], misti[1].texture, m, t, tutto);
  /* anche le misure della stanza passano piano da una all'altra; verso il cielo restano quelle di prima */
  box.on.x = fonte ? fonte.dentro + (m.dentro - fonte.dentro) * t : m.dentro;
  if (m.box) ['min', 'max', 'pos'].forEach(n => ['x', 'y', 'z'].forEach((c, i) => {
    const da = fonte && fonte.dentro > .001 ? fonte[n][c] : m.box[n][i]; box[n][c] = da + (m.box[n][i] - da) * t; }));
  scene.environment = misti[0].texture;
  return box.on.x;
}

/* pavimenti della piantina che riflettono: vanno segnati prima di compilare i materiali (prewarm in ambiente.js) */
function preparaPavimenti(){
  st.plan.floors.forEach(f => { const m = /** @type {any} */ (floorMatFor(f));
    if (GLOSSY.includes(m)) lucida(m, 1.3, .012); else if (f.m === 'gres') lucida(m, 3.2, .01); else if (f.m === 'marmo') lucida(m, 1, 0); });
}

function conserva(k, s){
  sonde.set(k, s);
  if (sonde.size > MAX_SONDE){ const [vk, v] = [...sonde].find(([, v]) => v !== inUso); v.rt.dispose(); sonde.delete(vk); }
}
/** Mentre si sta fermi: un pezzo della sonda di una stanza vicina, così quando ci si entra è già pronta e camminando non si
    prepara niente. stanze: dalla più vicina; luce: quella di adesso, come in riflessi. true finché c'è da fare.
    @param {{ stanze:any[], luce:string, passate:number, cattura:(f:any) => (on:boolean) => void }} o */
function preparaVicine(o){
  if (!inUso || luceKey !== o.luce || avanti < 1 || (lavoro && !lavoro.vicina)) return false;
  const f = o.stanze.slice(0, MAX_SONDE).find(f => !sonde.has(f.id));
  if (!f) return false;
  const s = scattaUnPezzo(f, o.passate, o.cattura(f), true);
  if (s) conserva(f.id, s);
  return true;
}

/** Prima di disegnare un fotogramma. Restituisce quanto la luce e i riflessi vengono dalla stanza (1) invece che dal cielo (0),
    o null se non è una passeggiata (o in qualità Leggera): lì vale l'ambiente normale.
    @param {{ stanza:any, cielo:{ tex:THREE.Texture, k:number }, luce:string, ferma:boolean, pronta:boolean, scala:number, scalaPiena:number, passate:number, cattura:(on:boolean, ombre?:boolean) => void,
      applica:(dentro:number) => void, attiva:boolean, nascosti:THREE.Object3D[] }} o
      stanza: pavimento in cui sta la camera (null = fuori); cielo: ambiente del cielo e sua intensità; luce: tutto ciò che cambia la luce;
      ferma: l'ora non sta cambiando; pronta: le luci delle finestre sono già quelle di questa stanza; scala: misura dello specchio rispetto allo schermo (0 = spento), scalaPiena: quella da fermi;
      cattura: luci da usare durante lo scatto (ombre false: non ricalcolarle); applica: mette le luci della vista, prima dello specchio;
      attiva: false = si può liberare la memoria; nascosti: gruppi che lo specchio non disegna */
function riflessi(o){
  if (!o.attiva){
    if (sonde.size || inUso || misti.length) vuotaSonde();
    if (mRT){ U.rfTex.value = null; mRT.dispose(); mRT = null; }
    U.rfForza.value = 0; return null;
  }
  preparaPavimenti();
  const now = performance.now(), dt = Math.min(.1, Math.max(0, (now - oraPrima) / 1000)); oraPrima = now;
  let s = null;
  if (o.stanza){
    if (luceKey !== o.luce && o.ferma && now - sondaT > 250){ luceKey = o.luce; vuotaSonde(true); }
    else if (luceKey !== o.luce) st.redraw = Math.max(st.redraw, 20);      /* appena la luce si ferma la rifaccio */
    const k = o.stanza.id;
    s = sonde.get(k);
    if (!s){
      if (o.pronta) s = scattaUnPezzo(o.stanza, o.passate, o.cattura);
      if (s){ sondaT = performance.now(); conserva(k, s); } else st.redraw = Math.max(st.redraw, 3);
    } else if (lavoro && !lavoro.vicina) scarta();      /* tornati in una stanza già pronta */
    if (s && s !== inUso){
      if (inUso && ![...sonde.values()].includes(inUso)) inUso.rt.dispose();
      inUso = s;
      sonde.delete(k); sonde.set(k, s);                       /* usata adesso: è l'ultima da buttare */
    }
  } else if (lavoro && !lavoro.vicina) scarta();
  /* finché la sonda nuova non è pronta resta quello che si vedeva */
  const m = s ? { chi:s, tex:s.rt.texture, k:1, dentro:1, box:s.box } : !o.stanza || !meta || meta.chi === 'cielo' ? { chi:'cielo', tex:o.cielo.tex, k:o.cielo.k, dentro:0, box:null } : meta;
  const dentro = dissolvi(m, dt);
  o.applica(dentro);
  /* anche lo specchio compare e sparisce piano */
  const f = o.scala ? 1 : 0;
  if (forzaS < 0) forzaS = f;
  if (forzaS !== f){ forzaS = f > forzaS ? Math.min(f, forzaS + dt / .5) : Math.max(f, forzaS - dt / .5); st.redraw = Math.max(st.redraw, 3); }
  if (o.scala) scalaS = o.scala;
  if (forzaS > 0) disegnaSpecchio(scalaS, o.scalaPiena, morbido(forzaS), o.nascosti); else U.rfForza.value = 0;
  return dentro;
}

/* per il collaudo: di quante stanze i riflessi sono già pronti, e se se ne sta preparando una e se la stanza in cui si è ha già la sua luce */
const statoRiflessi = () => ({ pronte:sonde.size, inCorso:!!lavoro, assestata:!!inUso && avanti >= 1 });

export { preparaPavimenti, preparaVicine, riflessi, statoRiflessi };
