import { $, X, Z, polyArea, st } from './core.js';
import { camera, canvas, renderer } from './scene.js';
import { riassumi } from './fluidita.js';
import { amb, livelloFluidita, setHour } from './ambiente.js';
import { flash, setEditing } from './editor.js';
import { SKIP } from './stanze.js';
import { controls, preset, setMode } from './views.js';
import { setCompare } from './variants.js';
import { closeCard } from './casa.js';
import { aggiorna } from './pannello.js';
import { inViaggio, portami } from './walk.js';

/* Prova velocità: un giro automatico di un minuto (vista dall'alto, passeggiata di giorno, passeggiata di sera) che misura
   quanto dura ogni fotogramma su questo dispositivo. Serve a sapere come va sul telefono vero, che da qui non si può simulare.
   Il risultato resta sullo schermo: non parte nessuna richiesta, lo si copia e basta. */
const TAPPE = [
  { nome:'Casa dall’alto', mode:'orbit', sec:16 },
  { nome:'Passeggiata di giorno', mode:'walk', ora:12, sec:22 },
  { nome:'Passeggiata di sera', mode:'walk', ora:22, sec:22 }
];
const ASSESTA = 1.5;      /* secondi a inizio tappa che non contano: cambio di vista, prime ombre */

/** @type {{ i:number, t:number, tempi:number[], esiti:any[], mete:[number, number][], meta:number, chiamate:number, triangoli:number, prima:any, blocco:any } | null} */
let prova = null;
const metaDi = f => { const b = f.pts.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [1/0, 1/0, -1/0, -1/0]); return /** @type {[number, number]} */ ([X((b[0] + b[2]) / 2), Z((b[1] + b[3]) / 2)]); };

function inizia(){
  if (prova) return;
  if (st.editing) setEditing(false);
  setCompare(null);
  st.extra = null; closeCard(false);
  prova = { i:-1, t:0, tempi:[], esiti:[], chiamate:0, triangoli:0, meta:0, blocco:null,
    mete:st.plan.floors.filter(f => f.name && !SKIP.test(f.name) && polyArea(f.pts) > 1200).map(metaDi).sort((a, b) => a[0] - b[0]),
    prima:{ hour:amb.hour, preset:amb.preset, mode:st.mode, pos:camera.position.clone(), tgt:controls.target.clone(), fov:camera.fov, yaw:st.yaw, pitch:st.pitch } };
  st.velocita = true; $('velo').hidden = false; aggiorna();
  /* il telefono non deve spegnere lo schermo a metà */
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(b => { if (prova) prova.blocco = b; else b.release(); }).catch(() => {});
  renderer.info.autoReset = false; renderer.info.reset();
  tappa(0);
}
function tappa(i){
  const d = TAPPE[i]; prova.i = i; prova.t = 0; prova.tempi = []; prova.chiamate = prova.triangoli = 0;
  if (d.ora){ amb.preset = 'custom'; setHour(d.ora, false); }
  setMode(d.mode);
  if (d.mode === 'orbit'){ const p = preset('orbit'); st.tween = null; camera.position.copy(p.pos); controls.target.copy(p.tgt); }
  $('velot').textContent = `${d.nome} (${i + 1} di ${TAPPE.length})`;
}
/* un fotogramma: chiamata da main.js con i ms passati dal precedente */
function velocitaFrame(ms){
  if (!prova) return;
  const d = TAPPE[prova.i], s = ms / 1000, info = renderer.info.render;
  if (prova.t > ASSESTA){ prova.tempi.push(ms); prova.chiamate = Math.max(prova.chiamate, info.calls); prova.triangoli = Math.max(prova.triangoli, info.triangles); }
  renderer.info.reset();
  /* un blocco lungo (i materiali della sera che si preparano) non deve mangiarsi la tappa: resterebbe senza misure */
  prova.t += Math.min(s, .5);
  $('velob').style.width = Math.round(100 * (TAPPE.slice(0, prova.i).reduce((a, q) => a + q.sec, 0) + Math.min(prova.t, d.sec)) / TAPPE.reduce((a, q) => a + q.sec, 0)) + '%';
  if (prova.t >= d.sec){
    prova.esiti.push({ nome:d.nome, ...riassumi(prova.tempi), chiamate:prova.chiamate, triangoli:prova.triangoli });
    if (prova.i + 1 < TAPPE.length) tappa(prova.i + 1); else fine();
    return;
  }
  if (d.mode === 'orbit'){
    /* un giro intero attorno alla casa, avvicinandosi a metà */
    const p = preset('orbit'), a = prova.t / d.sec * Math.PI * 2, k = 1 - .35 * Math.sin(a / 2), v = p.pos.clone().sub(p.tgt).multiplyScalar(k);
    camera.position.set(p.tgt.x + v.x * Math.cos(a) - v.z * Math.sin(a), p.tgt.y + v.y, p.tgt.z + v.x * Math.sin(a) + v.z * Math.cos(a));
  } else for (let n = 0; n < prova.mete.length && !inViaggio(); n++) portami(prova.mete[prova.meta++ % prova.mete.length]);
}
function smetti(){
  const p = prova; if (!p) return null;
  prova = null; st.velocita = false; $('velo').hidden = true; renderer.info.autoReset = true;
  if (p.blocco) p.blocco.release().catch(() => {});
  amb.preset = p.prima.preset; setHour(p.prima.hour, false);
  setMode(p.prima.mode); st.tween = null; aggiorna();
  camera.position.copy(p.prima.pos); controls.target.copy(p.prima.tgt); camera.fov = p.prima.fov; camera.updateProjectionMatrix();
  if (p.prima.mode === 'walk'){ st.yaw = p.prima.yaw; st.pitch = p.prima.pitch; camera.rotation.set(st.pitch, st.yaw, 0, 'YXZ'); }
  st.redraw = 30;
  return p;
}
const interrompi = perche => { if (smetti()) flash(perche || 'Prova interrotta.', 3500); };

function scheda(){
  try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch(_){ return 'sconosciuta'; }
}
const giudizio = m => m <= 20 ? 'fluida' : m <= 34 ? 'discreta' : 'a scatti';
function fine(){
  const r = smetti().esiti, corpo = $('velorr'); corpo.replaceChildren();
  const n = v => Math.round(v) + ' ms';
  r.forEach(e => {
    const tr = document.createElement('tr');
    [[e.nome], [giudizio(e.p95), 'n'], [Math.round(e.fps) + ' al secondo', 'n']].forEach(([t, c]) => { const td = document.createElement('td'); td.textContent = t; if (c) td.className = c; tr.appendChild(td); });
    corpo.appendChild(tr);
  });
  $('velotesto').value = ['Prova velocità PiantinaCasa',
    ...r.map(e => `${e.nome}: ${Math.round(e.fps)} fps, mediana ${n(e.mediana)}, 95% ${n(e.p95)}, peggiore ${n(e.peggiore)}, sopra 50 ms ${e.lenti} su ${e.n}, ${e.chiamate} chiamate, ${Math.round(e.triangoli / 1000)}k triangoli`),
    `Schermo ${innerWidth}×${innerHeight} ×${devicePixelRatio}, qualità ${amb.quality}, luci ${{ on:'accese', off:'spente' }[amb.lights] || 'automatiche'}, livello risoluzione ${livelloFluidita()}, disegnati ${canvas.width}×${canvas.height}`,
    `Scheda video: ${scheda()}`, `Browser: ${navigator.userAgent}`].join('\n');
  $('velor').hidden = false; $('velocopia').focus();
}
$('btnVelo').addEventListener('click', inizia);
$('velostop').addEventListener('click', () => interrompi());
$('velochiudi').addEventListener('click', () => { $('velor').hidden = true; });
$('velocopia').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('velotesto').value); flash('Risultato copiato: incollalo nella chat del progetto.', 4000); }
  catch(_){ $('velotesto').select(); flash('Tieni premuto sul testo e scegli Copia.', 4000); }
});
/* in sottofondo il browser ferma i fotogrammi: la misura non varrebbe niente */
document.addEventListener('visibilitychange', () => { if (document.hidden) interrompi('Prova interrotta: la pagina deve restare aperta in primo piano.'); });
window.addEventListener('keydown', e => {
  if (prova){ e.stopImmediatePropagation(); if (e.key === 'Escape') interrompi(); }
  else if (e.key === 'Escape' && !$('velor').hidden) $('velor').hidden = true;
}, true);

export { interrompi, velocitaFrame };
