import * as THREE from 'three';
import { $, CX, CY, S, byId, clamp, clone, isRectPts, pointInPoly, polyArea, segDist, st } from './core.js';
import { el, typing } from './dom.js';
import { camera, canvas } from './scene.js';
import { FURN } from './furniture.js';
import { copiaFinitura } from './cucina.js';
import { continua, isH, normalize, snapWallEnds, uid, wallJoin, wallT } from './model.js';
import { alternative, cidDi, componi, famiglia, firma } from './alternative.js';
import { labelWpx, rebuild } from './build.js';
import { controls, hintEl, setEditLow, setHint, setMode, updateLow } from './views.js';
import { refreshProps } from './props.js';
import { aggiorna, coperto, narrowUI, tastiStoria as histBtns } from './pannello.js';
import { setCompare } from './variants.js';
import { flushSave, scheduleSave } from './storage.js';
import { storia } from './storia.js';
import { RUNK, SYS } from './catalogo-impianti.js';
import { fmtM, layerOn, placeSys, runKind, runLen, setLayer, sysHit, sysType, wallSnap } from './impianti.js';
import { indietroPareti, iniziaPareti, pickFaces } from './gruppi.js';
import { asseDivano, postoCompagno, postoLibero } from './agganci.js';
import { chiudiVista, scegliVista, sottoPuntatore, stanzaDi, suPiano, vistaArredi } from './vista3.js';
import { mostraAnteprima } from './quote.js';
import { chiudiScalini, dividi, incroci, tagliabile } from './tratti.js';
import { corsaMuro, dilloScontri, ingombranti, limitiMuro, postoApertura, scontri, trattoDi, urtiPorta } from './spazio.js';

/* =========================================================================
   EDITOR
   Lavora a livelli: Pareti, Pavimenti, Arredi, Impianti. In ogni livello si possono
   toccare e spostare solo gli elementi di quel livello, gli altri restano bloccati.
   ========================================================================= */
const opt = { snap:true, link:true };
const GRID = 2.5;                                  // 10 cm
const pointers = new Set();
const DRAG_PX = 6;                                 // sotto questi pixel un clic non sposta niente

const NAMES = { wall:'un muro', op:'una porta o finestra', column:'una colonna', rail:'un parapetto o una vetrata',
  floor:'un pavimento', label:'il nome di una stanza', furn:'un arredo', sys:'un punto degli impianti', run:'un tracciato degli impianti' };
const LEVELS = {
  pareti:    { n:'Pareti',    types:['wall','op','column','rail'], tools:['select','groups','cut','#Muri','wallE','wallI','#Porte e finestre','door','win','pf','open','#Balconi e altro','rail','glazed','fence','column'] },
  pavimenti: { n:'Pavimenti', types:['floor','label'],             tools:['select','floor','label'] },
  arredi:    { n:'Arredi',    types:['furn'],                      tools:['select','furn'] },
  impianti:  { n:'Impianti',  types:['sys','run'],                 tools:['select','sys','run'] }
};
const LEVEL_KEY = 'piantina-livello-modifica';
const levelOf = type => Object.keys(LEVELS).find(k => LEVELS[k].types.indexOf(type) >= 0);
const LEVEL_TIPS = {
  pareti:'Pareti: muri, porte, finestre e vetrate. Gli arredi sono nascosti.',
  pavimenti:'Pavimenti: stanze e nomi. Muri e arredi sono bloccati.',
  arredi:'Tocca un arredo per sceglierlo, poi trascinalo. Con una stanza scelta si lavora in 3D.',
  impianti:'Impianti: prese, luci, tubi e sensori. Il resto della casa è bloccato.'
};
const TIPS = {
  wallE:'Trascina per disegnare un muro esterno. Puoi disegnarne quanti vuoi di fila; Esc per finire.',
  wallI:'Trascina per disegnare un muro interno. Puoi disegnarne quanti vuoi di fila; Esc per finire.',
  door:'Tocca un muro per mettere una porta: si apre dalla parte in cui tocchi.',
  win:'Clicca su un muro per inserire una finestra.',
  pf:'Clicca su un muro per inserire una porta-finestra.',
  open:'Clicca su un muro per aprire un varco senza porta.',
  column:'Clicca per posizionare una colonna.',
  floor:'Trascina per disegnare un pavimento rettangolare.',
  rail:'Trascina per disegnare un parapetto.',
  glazed:'Trascina per disegnare una vetrata.',
  fence:'Trascina per disegnare una ringhiera.',
  groups:'Tocca una parete per cambiare solo quella, il pavimento per tutte.',
  cut:'Tocca un muro, un parapetto o una vetrata dove vuoi dividerlo: ogni pezzo si modifica da solo.',
  furn:'Scegli un arredo dall’elenco: si vede dove finirebbe, poi lo posi.',
  label:'Clicca per aggiungere il nome di una stanza.',
  sys:'Scegli un elemento e tocca la pianta. Quelli a parete si agganciano al muro più vicino, dal lato dove tocchi.',
  run:'Scegli il tipo di linea e trascina sulla pianta per tracciare un tratto. Puoi tracciarne quanti vuoi, uno dopo l’altro.'
};
/* arredi che si appoggiano al muro con lo schienale (si girano da soli quando li avvicini a un muro) */
const WALLBACK = new Set(['divano','mobiletv','libreria','vetrina','cucina','pensile','frigo','lavatrice','letto2','letto1','comodino','armadio','cassettiera','scrivania','lavabo','wc','bidet','vasca',
  'tvparete','colonnaforno','mobilealto','cassettone','scaffale','lavabososp','specchio','postazionepc','listelli','mensoleled','gradinigatto','tende',
  'quadri','armadiospecchi','paretetv','mobileled','pensilevetro','pensilegiorno','barbecue','scaffalescala','ledparete',
  'divanoang','panca','madia','scarpiera','consolle','tvpiedistallo','asciugatrice','colonnabucato','lavastoviglie','frigoamericano','robot','aspirapolvere',
  'divanocomp','divanoletto','lettobald','lettocastello','scorrevole','cabina','credenzapaglia','toeletta','ingresso','camino',
  'dispensa','colonnapiccoli','baseangolo','mensolacucina','cucinagas','cappa','soprafrigo','colonnaforni','basecassetti','baselavello','basecottura','frigoincasso','cantinetta','split','unitaesterna','termoarredo','radiatoreart','applique','mobilebagno','divanoesterno','docciaesterna','lavatoio','specchioterra','orologio','lettiera',
  'conchiglia','suegiu','segnapasso','ledzoccolo']);

/* ---------- puntatore sulla pianta ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), gplane = new THREE.Plane(new THREE.Vector3(0,1,0),0), hitV = new THREE.Vector3();
function ground(e){
  if (st.drag && st.drag.quota !== undefined) return suPiano(e, st.drag.quota);      /* in 3D il mobile segue il punto toccato, non la sua ombra a terra */
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left)/r.width)*2 - 1, -((e.clientY - r.top)/r.height)*2 + 1);
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(gplane, hitV)) return null;
  return [hitV.x/S + CX, hitV.z/S + CY];
}
/* dito o mouse: col dito le zone da toccare sono più grandi */
let touchPtr = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const TOUCH_K = 1.8;
const hitTol = () => tolPx() * (touchPtr ? TOUCH_K : 1);
function tolPx(){
  const d = Math.max(2, camera.position.distanceTo(controls.target));
  const wpp = 2*d*Math.tan(camera.fov*Math.PI/360) / Math.max(1, canvas.clientHeight);
  return clamp(10*wpp/S, 2, 60);
}

/* ---------- aggancio ----------
   Ogni valore di aggancio porta con sé l’estensione dell’oggetto da cui viene, così posso
   disegnare la linea guida fra l’oggetto che sposti e quello a cui si è agganciato. */
let freeMove = false;                                   // Alt tenuto premuto: niente aggancio
const snapOn = () => opt.snap && !freeMove;
/* a cosa si è agganciato il mobile che si muove: lo scrive quote.js accanto al mobile */
const lega = (testo = '', pari = false) => { st.legame = testo; st.pari = pari; };
const snapLines = [];                                    // linee guida da disegnare: { ax, v, a, b }
function guides(ex){
  const g = { xs:[], ys:[], xr:[], yr:[] };
  const X_ = (v, a, b) => { g.xs.push(v); g.xr.push([a, b]); }, Y_ = (v, a, b) => { g.ys.push(v); g.yr.push([a, b]); };
  st.plan.walls.forEach(w => { if (w.id === ex) return; X_(w.x1, w.y1, w.y2); X_(w.x2, w.y1, w.y2); Y_(w.y1, w.x1, w.x2); Y_(w.y2, w.x1, w.x2); });
  st.plan.columns.forEach(c => { if (c.id === ex) return; X_(c.x0, c.y0, c.y1); X_(c.x1, c.y0, c.y1); Y_(c.y0, c.x0, c.x1); Y_(c.y1, c.x0, c.x1); });
  st.plan.floors.forEach(f => { if (f.id === ex) return; f.pts.forEach(p => { X_(p[0], p[1], p[1]); Y_(p[1], p[0], p[0]); }); });
  st.plan.rails.forEach(r => { if (r.id === ex) return; r.pts.forEach(p => { X_(p[0], p[1], p[1]); Y_(p[1], p[0], p[0]); }); });
  st.plan.runs.forEach(r => { if (r.id === ex || !layerOn[RUNK[r.k].l]) return; r.pts.forEach(p => { X_(p[0], p[1], p[1]); Y_(p[1], p[0], p[0]); }); });
  st.plan.sys.forEach(o => { if (o.id === ex || !layerOn[SYS[o.t].l]) return; X_(o.x, o.y, o.y); Y_(o.y, o.x, o.x); });
  return g;
}
const NOG = { xs:[], ys:[], xr:[], yr:[] };
function rec(ax, v, src, ext){
  const a = Math.min(src ? src[0] : v, ext[0]), b = Math.max(src ? src[1] : v, ext[1]);
  snapLines.push({ ax:ax, v:v, a:a - 4, b:b + 4 });
}
/* aggancia un valore: prima alle guide, poi alla griglia. ext = estensione dell’oggetto sull’altro asse */
function snap1(v, g, ax, tol, ext){
  if (!snapOn()) return v;
  const arr = ax === 'x' ? g.xs : g.ys, rr = ax === 'x' ? g.xr : g.yr;
  let b = -1, bd = tol;
  for (let i=0; i<arr.length; i++){ const d = Math.abs(arr[i] - v); if (d < bd){ bd = d; b = i; } }
  if (b >= 0){ if (ext) rec(ax, arr[b], rr[b], ext); return arr[b]; }
  return Math.round(v/GRID)*GRID;
}
/* aggancia uno spostamento: uno qualsiasi dei valori dell’oggetto (bordi, centro) va su una guida */
function snapDelta(vals, d, g, ax, tol, ext){
  if (!snapOn()) return d;
  const arr = ax === 'x' ? g.xs : g.ys, rr = ax === 'x' ? g.xr : g.yr;
  let best = null, bd = tol, bi = -1;
  for (const v of vals) for (let i=0; i<arr.length; i++){
    const dd = arr[i] - (v + d);
    if (Math.abs(dd) < bd){ bd = Math.abs(dd); best = d + dd; bi = i; }
  }
  if (best !== null){ if (ext) rec(ax, arr[bi], rr[bi], ext.map(e => e)); return best; }
  return Math.round((vals[0] + d)/GRID)*GRID - vals[0];
}

/* ---------- facce degli ostacoli (muri, colonne, parapetti) ----------
   ax 'y' = faccia orizzontale alla quota y = v, lunga da lo a hi; side +1 = guarda verso sud (+y).
   ax 'x' = faccia verticale alla quota x = v; side +1 = guarda verso est (+x). */
function railT(r){ return r.kind === 'glazed' ? 5 : r.kind === 'fence' ? (r.base > 0 ? 6 : 2) : 8; }
function obstacleFaces(exWall){
  const F = [];
  const seg = (h, c, t, lo, hi) => {
    if (h){ F.push({ ax:'y', v:c - t/2, lo:lo - t/2, hi:hi + t/2, side:-1 }); F.push({ ax:'y', v:c + t/2, lo:lo - t/2, hi:hi + t/2, side:1 }); }
    else  { F.push({ ax:'x', v:c - t/2, lo:lo - t/2, hi:hi + t/2, side:-1 }); F.push({ ax:'x', v:c + t/2, lo:lo - t/2, hi:hi + t/2, side:1 }); }
  };
  st.plan.walls.forEach(w => { if (w.id !== exWall) { const h = isH(w); seg(h, h ? w.y1 : w.x1, wallT(w), h ? w.x1 : w.y1, h ? w.x2 : w.y2); } });
  st.plan.columns.forEach(c => {
    F.push({ ax:'y', v:c.y0, lo:c.x0, hi:c.x1, side:-1 }); F.push({ ax:'y', v:c.y1, lo:c.x0, hi:c.x1, side:1 });
    F.push({ ax:'x', v:c.x0, lo:c.y0, hi:c.y1, side:-1 }); F.push({ ax:'x', v:c.x1, lo:c.y0, hi:c.y1, side:1 });
  });
  st.plan.rails.forEach(r => { for (let i=0; i<r.pts.length-1; i++){
    const a = r.pts[i], b = r.pts[i+1], h = Math.abs(b[1]-a[1]) <= Math.abs(b[0]-a[0]);
    seg(h, h ? a[1] : a[0], railT(r), h ? Math.min(a[0],b[0]) : Math.min(a[1],b[1]), h ? Math.max(a[0],b[0]) : Math.max(a[1],b[1]));
  } });
  return F;
}
/* distanza libera dai quattro lati di un rettangolo [x0,x1,y0,y1] alla faccia più vicina (in px), null se non c’è */
function clearances(x0, x1, y0, y1, F){
  const r = { n:null, s:null, w:null, e:null, chi:{} };
  const metti = (k, d, f) => { if (r[k] === null || d < r[k]){ r[k] = d; r.chi[k] = f.chi; } };
  F.forEach(f => {
    if (f.ax === 'y'){
      if (f.hi < x0 + .5 || f.lo > x1 - .5) return;
      if (f.side === 1 && f.v <= y0 + .5)metti('n', y0 - f.v, f);
      if (f.side === -1 && f.v >= y1 - .5)metti('s', f.v - y1, f);
    } else {
      if (f.hi < y0 + .5 || f.lo > y1 - .5) return;
      if (f.side === 1 && f.v <= x0 + .5)metti('w', x0 - f.v, f);
      if (f.side === -1 && f.v >= x1 - .5)metti('e', f.v - x1, f);
    }
  });
  return r;
}
function fmtLen(px){
  const m = Math.max(0, px) * S;
  if (m < 0.995) return Math.round(m * 100) + ' cm';
  return m.toLocaleString('it-IT', { minimumFractionDigits:2, maximumFractionDigits:2 }) + ' m';
}
function clearTxt(c, keys){
  const A = { n:'↑', s:'↓', w:'←', e:'→' };
  return (keys || ['w','e','n','s']).filter(k => c[k] !== null && c[k] < 400).map(k => A[k] + ' ' + fmtLen(c[k]) + (c.chi && c.chi[k] ? ' (' + c.chi[k] + ')' : '')).join('   ');
}
/* misure in tempo reale vicino al puntatore */
const readEl = $('readout');
let lastPtr = null;
function readout(txt){
  if (!txt || !lastPtr){ if (!readEl.hidden) readEl.hidden = true; return; }
  const r = $('stage').getBoundingClientRect();
  readEl.textContent = txt; readEl.hidden = false;
  const w = readEl.offsetWidth, x = clamp(lastPtr[0] - r.left + 18, 8, r.width - w - 8), y = clamp(lastPtr[1] - r.top - 44, 60, r.height - 40);
  readEl.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
}

/* ---------- arredi: si appoggiano ai muri e si allineano agli altri arredi ---------- */
const rightAngle = rot => Math.abs(rot % 90) < 1e-6;
function furnHalf(f, rot){
  const q = ((rot % 180) + 180) % 180 === 90;
  return [ (q ? f.d : f.w) / S / 2, (q ? f.w : f.d) / S / 2 ];
}
function furnGuides(f){
  const g = { xs:[], ys:[], xr:[], yr:[] }, qui = stanzaDi(f);
  st.plan.furniture.forEach(o => {
    if (o.id === f.id || !rightAngle(o.rot)) return;
    /* solo la stessa stanza, o quello che sta a meno di due metri: allinearsi a un mobile di un'altra stanza non serve */
    if (qui && stanzaDi(o) !== qui && Math.hypot(o.x - f.x, o.y - f.y) * S > 2) return;
    const h = furnHalf(o, o.rot), xr = [o.y - h[1], o.y + h[1]], yr = [o.x - h[0], o.x + h[0]];
    [o.x - h[0], o.x + h[0], o.x].forEach(v => { g.xs.push(v); g.xr.push(xr); });
    [o.y - h[1], o.y + h[1], o.y].forEach(v => { g.ys.push(v); g.yr.push(yr); });
  });
  return g;
}
function addFaces(g, F, ax, lo, hi){
  F.forEach(f => {
    if (f.ax !== ax || f.hi < lo - 2 || f.lo > hi + 2) return;
    if (ax === 'x'){ g.xs.push(f.v); g.xr.push([f.lo, f.hi]); } else { g.ys.push(f.v); g.yr.push([f.lo, f.hi]); }
  });
}
const versoMuro = fc => fc.ax === 'y' ? (fc.side > 0 ? 0 : 180) : (fc.side > 0 ? 270 : 90);
function moveFurn(f, o, dx, dy, tol, F){
  let nx = o.x + dx, ny = o.y + dy, rot = o.rot;
  f.x = nx; f.y = ny; f.rot = rot; lega();
  const dito = () => readout(st.colDito && rightAngle(f.rot) ? clearTxt(attorno(f)) : '');      /* col dito le distanze stanno sopra il dito, col mouse sul pavimento */
  if (!snapOn()){ dito(); return; }
  /* 0. accanto al mobile con cui sta: letto e comodino, tavolo e sedia… */
  const c = postoCompagno(st.plan, f, nx, ny);
  if (c){ f.x = c.x; f.y = c.y; f.rot = c.rot; lega(c.testo); readout(''); return; }
  /* 1. schienale contro il muro */
  let wall = null;
  if (WALLBACK.has(f.type)){
    const D = f.d / S, W = f.w / S;
    let bs = Infinity;
    F.forEach(fc => {
      const along = fc.ax === 'y' ? nx : ny, nrm = fc.ax === 'y' ? ny : nx;
      if (along < fc.lo - W*.3 || along > fc.hi + W*.3) return;
      if (fc.hi - fc.lo < Math.min(W, 40) * .6) return;   // pezzetti di muro o colonne: troppo corti per appoggiarci
      const dist = (nrm - fc.v) * fc.side;              // > 0 dal lato verso cui guarda la faccia
      if (dist < D*.2 || dist > D/2 + tol*2.2) return;
      const sc = Math.abs(dist - D/2);
      if (sc >= bs) return;
      /* un mobile grande messo di lato si gira solo se lo si spinge contro il muro: passandoci vicino resta com'è */
      const r = versoMuro(fc);
      if (!o.nuovo && r !== o.rot && rightAngle(o.rot) && Math.max(f.w, f.d) > 1.3 && dist > furnHalf(f, o.rot)[fc.ax === 'y' ? 1 : 0] - .2 / S) return;
      bs = sc; wall = fc;
    });
    if (wall){
      rot = versoMuro(wall);
      if (wall.ax === 'y') ny = wall.v + wall.side * D/2; else nx = wall.v + wall.side * D/2;
      const h = furnHalf(f, rot);
      if (wall.ax === 'y') snapLines.push({ ax:'y', v:wall.v, a:nx - h[0] - 6, b:nx + h[0] + 6 });
      else snapLines.push({ ax:'x', v:wall.v, a:ny - h[1] - 6, b:ny + h[1] + 6 });
    }
  }
  /* 2. bordi allineati a muri e altri arredi (solo con rotazioni a 90°) */
  if (rightAngle(rot)){
    const h = furnHalf(f, rot), g = furnGuides(f);
    /* lungo il muro: prima in asse con il divano (le TV), poi a metà fra gli ostacoli ai due lati */
    if (wall){
      const y = wall.ax === 'y', v = y ? nx : ny, a = asseDivano(st.plan, { ...f, x:nx, y:ny }, rot, y, v, .3 / S);
      f.x = nx; f.y = ny; f.rot = rot;
      const q = attorno(f), p = y ? q.w : q.n, s = y ? q.e : q.s, m = p !== null && s !== null && Math.abs(s - p) / 2 * S < .1 && Math.max(p, s) * S > .06 ? v + (s - p) / 2 : null;
      if (a || m !== null){
        if (y) f.x = a ? a.v : m; else f.y = a ? a.v : m;
        lega(a ? a.testo : 'Al centro: stesso spazio ai due lati', !a); readout(''); return;
      }
    }
    if (!wall || wall.ax === 'y'){
      addFaces(g, F, 'x', ny - h[1], ny + h[1]);
      const ddx = snapDelta([nx - h[0], nx + h[0], nx], 0, g, 'x', tol, [ny - h[1], ny + h[1]]);
      nx += ddx;
    }
    if (!wall || wall.ax === 'x'){
      addFaces(g, F, 'y', nx - h[0], nx + h[0]);
      const ddy = snapDelta([ny - h[1], ny + h[1], ny], 0, g, 'y', tol, [nx - h[0], nx + h[0]]);
      ny += ddy;
    }
    f.x = nx; f.y = ny; f.rot = rot; dito();
  } else {
    f.x = Math.round(nx/GRID)*GRID; f.y = Math.round(ny/GRID)*GRID; f.rot = rot; readout('');
  }
}

/* ---------- selezione ---------- */
function selItem(){
  if (!st.sel) return null;
  if (st.sel.type === 'op'){
    const w = byId(st.plan.walls, st.sel.id); const o = w && w.ops[st.sel.i];
    return o ? { type:'op', wall:w, op:o, obj:o } : null;
  }
  const arr = { wall:st.plan.walls, column:st.plan.columns, floor:st.plan.floors, rail:st.plan.rails, label:st.plan.labels, furn:st.plan.furniture, sys:st.plan.sys, run:st.plan.runs }[st.sel.type];
  const obj = arr && byId(arr, st.sel.id);
  return obj ? { type:st.sel.type, obj:obj } : null;
}
function setSel(h){
  if (!st.sel || !h || st.sel.id !== h.id || st.sel.type !== h.type) st.finishSide = 'both';
  st.sel = h ? { type:h.type, id:h.id, i:h.i } : null;
  if (h && h.type === 'op'){ const w = byId(st.plan.walls, h.id); st.sel.op = w && w.ops[h.i] ? w.ops[h.i].id : undefined; }
  st.overlayDirty = true; refreshProps();
}
function validateSel(){
  /* un'apertura si ritrova col suo codice: dopo un'unione può aver cambiato posto nell'elenco */
  if (st.sel && st.sel.type === 'op' && st.sel.op){ const w = byId(st.plan.walls, st.sel.id); st.sel.i = w ? w.ops.findIndex(o => o.id === st.sel.op) : -1; }
  if (st.sel && !selItem()) st.sel = null;
}

/* Arredi sotto il dito, dal primo da scegliere all'ultimo. Prima un oggetto piccolo toccato sopra, poi i mobili
   grandi (pergola, tappeti, letti...) di cui tocchi il bordo e gli oggetti piccoli toccati lì vicino, poi il resto
   dal più piccolo al più grande: così il comodino accanto al letto si prende anche col dito, il tavolo sotto la
   pergola toccandolo, la pergola toccandone il telaio; toccando di nuovo nello stesso punto si passa a quello sotto. */
const BIG_PX = 1.6 / (S*S);                        // oltre 1,6 m² un arredo si sceglie anche dal bordo
function furnAt(px, py, tol){
  const out = [];
  st.plan.furniture.forEach((f, i) => {
    const th = f.rot * Math.PI / 180, dx = px - f.x, dy = py - f.y;
    const lx = dx * Math.cos(th) + dy * Math.sin(th), ly = -dx * Math.sin(th) + dy * Math.cos(th);
    const hw = f.w / S / 2, hd = f.d / S / 2;
    /* gli oggetti piccoli si prendono anche toccandoci vicino: la zona utile è almeno grande quanto un dito */
    const mh = tol * .9, ex = Math.max(tol*.3, mh - hw), ey = Math.max(tol*.3, mh - hd);
    if (Math.abs(lx) > hw + ex || Math.abs(ly) > hd + ey) return;
    const big = 4*hw*hd >= BIG_PX, edge = big && Math.min(hw - Math.abs(lx), hd - Math.abs(ly)) <= tol*.7;
    const inside = Math.abs(lx) <= hw && Math.abs(ly) <= hd;
    /* prima un oggetto piccolo toccato proprio sopra, poi il bordo dei mobili grandi o un oggetto piccolo
       toccato lì vicino (vince il più piccolo), infine l'interno dei mobili grandi */
    const rank = (!big && inside) ? 0 : (edge || !big) ? 1 : 2;
    out.push({ id:f.id, rank:rank, area:hw*hd, i:i });
  });
  out.sort((a, b) => (a.rank - b.rank) || (a.area - b.area) || (b.i - a.i));
  return out.map(o => o.id);
}

/* Elemento sotto il puntatore. Con allowed = elenco di tipi guarda solo quelli (il livello attivo). */
function hitTest(px, py, allowed){
  const tol = hitTol(), ok = t => !allowed || allowed.indexOf(t) >= 0;
  if (ok('sys') || ok('run')){ const sh = sysHit(px, py, tol); if (sh && ok(sh.type)) return sh; }
  if (ok('op')) for (const w of st.plan.walls){
    const t = wallT(w), h = isH(w), c = h ? w.y1 : w.x1;
    for (let i=0; i<w.ops.length; i++){
      const o = w.ops[i], al = h ? px : py, cr = h ? py : px;
      if (Math.abs(al - o.p) <= o.w/2 + tol*.3 && Math.abs(cr - c) <= t/2 + tol*.6) return { type:'op', id:w.id, i:i };
    }
  }
  if (ok('column')) for (const c of st.plan.columns)
    if (px >= c.x0 - tol*.4 && px <= c.x1 + tol*.4 && py >= c.y0 - tol*.4 && py <= c.y1 + tol*.4) return { type:'column', id:c.id };
  if (ok('furn')){ const fs = furnAt(px, py, tol); if (fs.length) return { type:'furn', id:fs[0] }; }
  if (ok('label')) for (const l of st.plan.labels){
    const wp = labelWpx(l), hp = wp/4;
    if (Math.abs(px - l.x) <= wp/2 && Math.abs(py - l.y) <= hp/2) return { type:'label', id:l.id };
  }
  if (ok('wall')){
    let best = null, bd = Infinity;
    for (const w of st.plan.walls){
      const d = segDist(px,py,w.x1,w.y1,w.x2,w.y2);
      if (d <= wallT(w)/2 + tol*.6 && d < bd){ bd = d; best = { type:'wall', id:w.id }; }
    }
    if (best) return best;
  }
  if (ok('rail')) for (const r of st.plan.rails)
    for (let i=0; i<r.pts.length-1; i++){
      const a = r.pts[i], b = r.pts[i+1];
      if (segDist(px,py,a[0],a[1],b[0],b[1]) <= 4 + tol*.6) return { type:'rail', id:r.id };
    }
  if (ok('floor')){
    let fb = null, fa = Infinity;
    for (const f of st.plan.floors) if (pointInPoly(px,py,f.pts)){ const a = polyArea(f.pts); if (a < fa){ fa = a; fb = { type:'floor', id:f.id }; } }
    return fb;
  }
  return null;
}

function getHandles(){
  const it = selItem(); if (!it) return [];
  if (it.type === 'wall'){ const w = it.obj; return [{ k:'a', x:w.x1, y:w.y1 }, { k:'b', x:w.x2, y:w.y2 }]; }
  if (it.type === 'op'){
    const w = it.wall, o = it.op, h = isH(w), c = h ? w.y1 : w.x1, lo = o.p - o.w/2, hi = o.p + o.w/2;
    return [{ k:'lo', x:h ? lo : c, y:h ? c : lo }, { k:'hi', x:h ? hi : c, y:h ? c : hi }];
  }
  if (it.type === 'column'){ const c = it.obj; return [{ k:'tl', x:c.x0, y:c.y0 }, { k:'br', x:c.x1, y:c.y1 }]; }
  if (it.type === 'furn'){
    /* sul telefono (pianta vista da lontano) il cerchio per ruotare si allontana dall'arredo, così non si tocca per sbaglio */
    const f = it.obj, th = f.rot * Math.PI / 180, off = f.d / S / 2 + Math.max(7, hitTol() * 2.3);
    return [{ k:'rot', x:f.x - Math.sin(th) * off, y:f.y + Math.cos(th) * off }];
  }
  if (it.type === 'floor' || it.type === 'rail' || it.type === 'run') return it.obj.pts.map((p,i) => ({ k:i, x:p[0], y:p[1] }));
  return [];
}

/* ---------- storia (annulla / ripeti) ---------- */
function pushUndo(before){ storia.ricorda(before); histBtns(); scheduleSave(); }
function afterHistory(){ rebuild(); validateSel(); st.overlayDirty = true; refreshProps(); histBtns(); scheduleSave(); document.dispatchEvent(new CustomEvent('piantina:storia')); }
function undo(){ const p = storia.annulla(JSON.stringify(st.plan)); if (p){ st.plan = p; afterHistory(); } }
function redo(){ const p = storia.ripeti(JSON.stringify(st.plan)); if (p){ st.plan = p; afterHistory(); } }
function mutate(fn){
  const before = JSON.stringify(st.plan);
  /* pezzi uguali con più alternative (sei sedie a confronto): quello che cambia in quello scelto cambia in tutti */
  const s = selItem(), f = s && s.type === 'furn' && firma(s.obj) ? s.obj : null, altri = f ? famiglia(st.plan.furniture, f).filter(o => o !== f) : [];
  const come = o => JSON.stringify([alternative(o), cidDi(o)]), era = altri.length && come(f);
  fn();
  if (altri.length && st.plan.furniture.includes(f) && come(f) !== era) altri.forEach(o => { tieniSchienale(o, f.d); componi(o, alternative(f), cidDi(f)); });
  if (JSON.stringify(st.plan) === before) return;
  pushUndo(before); rebuild(); validateSel(); st.overlayDirty = true; refreshProps();
}
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);

let flashT = 0;
function flash(msg, ms){ hintEl.dataset.avviso = '1'; hintEl.textContent = msg; hintEl.hidden = false; clearTimeout(flashT); flashT = setTimeout(setHint, ms || 2400); }

/* dopo aver messo, spostato, girato o ingrandito un arredo: se non ci sta lo dico subito (resta scritto anche nella scheda) */
function controllaPosto(){
  const it = selItem(); if (!it || it.type !== 'furn') return;
  const s = scontri(st.plan, it.obj);
  if (s.length) flash('Attenzione: ' + FURN[it.obj.type].n + ' ' + dilloScontri(s) + '.', 4500);
}
/* segna degli arredi come già presenti (o da comprare), tutti in una volta */
function giaMio(list, si){ mutate(() => list.forEach(f => { f.own = si ? 1 : undefined; })); }
/* un altro modello al suo posto: restano posizione, prezzo e link, cambiano misure e aspetto */
function cambiaTipo(f, tipo){
  const n = FURN[tipo]; if (!n || tipo === f.type) return;
  mutate(() => {
    if (f.alt || WALLBACK.has(tipo)) tieniSchienale(f, n.d);
    const prima = Object.assign({}, f), d = FURN[f.type];
    Object.assign(f, { type:tipo, w:n.w, d:n.d, h:n.h, col:undefined, col2:undefined, col3:undefined, o:undefined });
    Object.keys(d.fin || {}).forEach(p => copiaFinitura(prima, d, f, n, p));      /* un altro mobile di cucina tiene materiali e colori */
  });
  controllaPosto();
}
/* spazio libero ai quattro lati di un arredo: muri, colonne e altri arredi alti abbastanza da dare fastidio, con il nome di quello che si trova per primo */
function attorno(f){
  const h = furnHalf(f, f.rot), F = obstacleFaces();
  ingombranti(st.plan, f).forEach(o => { if (!rightAngle(o.rot)) return; const q = furnHalf(o, o.rot), x0 = o.x - q[0], x1 = o.x + q[0], y0 = o.y - q[1], y1 = o.y + q[1], chi = FURN[o.type].n;
    F.push({ ax:'y', v:y0, lo:x0, hi:x1, side:-1, chi }, { ax:'y', v:y1, lo:x0, hi:x1, side:1, chi }, { ax:'x', v:x0, lo:y0, hi:y1, side:-1, chi }, { ax:'x', v:x1, lo:y0, hi:y1, side:1, chi }); });
  return clearances(f.x - h[0], f.x + h[0], f.y - h[1], f.y + h[1], F);
}
const spazioAttorno = f => rightAngle(f.rot) ? clearTxt(attorno(f)) : '';
/* la profondità cresce verso la stanza, lo schienale resta dov'è. Con più alternative decide la prima per tutte: scambiandole e
   tornando indietro il posto deve restare lo stesso */
const schienale = f => WALLBACK.has((f.alt ? alternative(f)[0] : f).type);
function tieniSchienale(f, d, era = f.d){
  if (!schienale(f) || d === era) return;
  const t = f.rot * Math.PI / 180, q = (d - era) / S / 2;
  f.x -= Math.sin(t) * q; f.y += Math.cos(t) * q;
}
/* cambia una misura di un arredo */
function misuraArredo(f, k, v){
  mutate(() => {
    if (k === 'd') tieniSchienale(f, v);
    f[k] = v;
  });
  controllaPosto();
}

/* ---------- modifiche sugli elementi ---------- */
function shiftItem(type, obj, dx, dy){
  if (type === 'wall'){
    const h = isH(obj);
    obj.x1 += dx; obj.x2 += dx; obj.y1 += dy; obj.y2 += dy;
    obj.ops.forEach(o => { o.p += h ? dx : dy; });
  } else if (type === 'op'){ /* gestito a parte */ }
  else if (type === 'column'){ obj.x0 += dx; obj.x1 += dx; obj.y0 += dy; obj.y1 += dy; }
  else if (type === 'floor' || type === 'rail' || type === 'run'){ obj.pts.forEach(p => { p[0] += dx; p[1] += dy; }); }
  else if (type === 'label' || type === 'furn' || type === 'sys'){ obj.x += dx; obj.y += dy; }
}
function nudge(dx, dy){
  const it = selItem(); if (!it) return;
  mutate(() => {
    if (it.type === 'op'){ const q = postoApertura(it.wall, it.op, it.op.w, it.op.p + (isH(it.wall) ? dx : dy)); if (q !== null) it.op.p = q; }
    else if (it.type === 'wall'){
      /* il muro scorre di traverso e si porta dietro i muri collegati */
      const w = it.obj, h = isH(w), att = attachedFor(w), acc = vicini(w), prima = h ? w.y1 : w.x1, corsa = corsaDi(att), m = clamp(h ? dy : dx, corsa[0], corsa[1]);
      if (!m && att.length) return;
      shiftItem('wall', w, h ? (att.length ? 0 : dx) : m, h ? m : (att.length ? 0 : dy));
      trascinaCollegati(att, m); if (h ? dy : dx) chiudiScalini(st.plan, w, acc, prima);
      joinWalls([w.id]);
    }
    else shiftItem(it.type, it.obj, dx, dy);
    if (it.type === 'sys' && SYS[it.obj.t].m === 'w'){
      const ws = wallSnap(it.obj.x, it.obj.y, 2); if (ws){ it.obj.x = ws.x; it.obj.y = ws.y; it.obj.rot = ws.rot; }
    }
  });
}
function deleteSel(){
  const it = selItem(); if (!it) return;
  mutate(() => {
    if (it.type === 'op') it.wall.ops.splice(st.sel.i, 1);
    else {
      const key = { wall:'walls', column:'columns', floor:'floors', rail:'rails', label:'labels', furn:'furniture', sys:'sys', run:'runs' }[it.type];
      st.plan[key] = st.plan[key].filter(x => x.id !== it.obj.id);
    }
  });
  st.sel = null; st.overlayDirty = true; refreshProps();
}
function duplicateSel(){
  const it = selItem(); if (!it || it.type === 'op') return;
  let nid = null;
  mutate(() => {
    const key = { wall:'walls', column:'columns', floor:'floors', rail:'rails', label:'labels', furn:'furniture', sys:'sys', run:'runs' }[it.type];
    const c = clone(it.obj); c.id = uid(); nid = c.id; if (it.type === 'floor') delete c.bud;
    if (it.type === 'sys' && SYS[c.t].m === 'w'){ const v = c.rot === 90 || c.rot === 270; shiftItem('sys', c, v ? 0 : 5, v ? 5 : 0); }
    else if (it.type === 'furn' && postoLibero(st.plan, it.obj)){
      /* l'altro comodino va dall'altro lato del letto, la sedia al posto libero più vicino */
      const q = postoLibero(st.plan, it.obj); c.x = q.x; c.y = q.y; c.rot = q.rot;
    }
    else if (it.type === 'furn' && rightAngle(c.rot)){
      /* la copia va accanto all’originale, lungo il muro: dal primo lato in cui ci sta (altrimenti dove capita, con l'avviso) */
      const h = furnHalf(c, c.rot), q = ((c.rot % 180) + 180) % 180 === 90, a = [q ? 0 : h[0]*2, q ? h[1]*2 : 0], b = [q ? h[0]*2 : 0, q ? 0 : h[1]*2];
      const lati = [a, [-a[0], -a[1]], b, [-b[0], -b[1]]];
      const ok = lati.find(l => { const p = Object.assign({}, c, { x:c.x + l[0], y:c.y + l[1] }); return !scontri(st.plan, p).length; }) || a;
      shiftItem('furn', c, ok[0], ok[1]);
    }
    else shiftItem(it.type, c, 10, 10);
    st.plan[key].push(c);
  });
  if (nid){ st.sel = { type:it.type, id:nid }; st.overlayDirty = true; refreshProps(); controllaPosto(); }
}

/* muri che finiscono contro w (anche con un piccolo buco, vedi wallJoin): quando w si sposta li allungo o accorcio */
function attachedFor(w){
  const list = []; if (!opt.link) return list;
  const h = isH(w);
  st.plan.walls.forEach(b => {
    if (b.id === w.id || isH(b) === h) return;
    [0, 1].forEach(end => {
      const j = wallJoin(st.plan.walls, b, end); if (!j) return;
      /* sul punto dove w continua in un altro tratto il muro tiene tutti e due: può allungarsi, ma non lascia l'altro */
      const cr = h ? b.x1 : b.y1, qui = v => cr >= (h ? v.x1 : v.y1) - .5 && cr <= (h ? v.x2 : v.y2) + .5;
      const altro = j.o.id !== w.id ? j.o : st.plan.walls.find(v => continua(w, v) && qui(v));
      if (j.o.id !== w.id && !(continua(w, j.o) && qui(w))) return;
      const fermo = !!altro && qui(w) && qui(altro);
      const key = h ? (end ? 'y2' : 'y1') : (end ? 'x2' : 'x1');
      /* parto dall'asse di w, così dopo lo spostamento l'estremità ci finisce sopra esatta */
      list.push({ id:b.id, key:key, orig:h ? w.y1 : w.x1, fermo:fermo });
    });
  });
  return list;
}
/* porta con il muro, spostato di m, le estremità collegate */
function trascinaCollegati(att, m){
  att.forEach(a => { const b = byId(st.plan.walls, a.id); if (b) b[a.key] = a.orig + (!a.fermo ? m : a.key[1] === '2' ? Math.max(0, m) : Math.min(0, m)); });
}
const corsaDi = att => corsaMuro(st.plan, att.filter(a => !a.fermo));
/* i tratti che continuano w: se poi w si sposta da solo, lo scalino che resta va chiuso */
const vicini = w => opt.link ? st.plan.walls.filter(v => continua(w, v)).map(clone) : [];
/* dopo una modifica ai muri: le estremità vicine a un altro muro vanno esattamente sul suo asse */
function joinWalls(ids){
  const set = new Set(ids);
  /* anche i muri che toccano quelli modificati */
  st.plan.walls.forEach(b => { [0, 1].forEach(end => { const j = wallJoin(st.plan.walls, b, end); if (j && set.has(j.o.id)) set.add(b.id); }); });
  return snapWallEnds(st.plan.walls, Array.from(set));
}
/* distanze nette fra un muro e i muri paralleli più vicini (larghezza delle stanze ai due lati) */
function wallGaps(w){
  const h = isH(w), t = wallT(w), c = h ? w.y1 : w.x1, lo = h ? w.x1 : w.y1, hi = h ? w.x2 : w.y2;
  let a = null, b = null;
  st.plan.walls.forEach(o => {
    if (o.id === w.id || isH(o) !== h) return;
    const oc = h ? o.y1 : o.x1, olo = h ? o.x1 : o.y1, ohi = h ? o.x2 : o.y2, ot = wallT(o);
    if (ohi < lo + 2 || olo > hi - 2) return;
    if (oc < c){ const d = (c - t/2) - (oc + ot/2); if (d > 0 && (a === null || d < a)) a = d; }
    else if (oc > c){ const d = (oc - ot/2) - (c + t/2); if (d > 0 && (b === null || d < b)) b = d; }
  });
  return h ? { n:a, s:b, w:null, e:null } : { w:a, e:b, n:null, s:null };
}
/* spazio libero ai lati di un’apertura, fino ai muri che incrociano quello che la ospita */
function opGaps(w, o){
  const h = isH(w), c = h ? w.y1 : w.x1, lo = o.p - o.w/2, hi = o.p + o.w/2;
  let a = h ? w.x1 : w.y1, b = h ? w.x2 : w.y2;
  st.plan.walls.forEach(x => {
    if (x.id === w.id || isH(x) === h) return;
    const xc = h ? x.x1 : x.y1, xlo = h ? x.y1 : x.x1, xhi = h ? x.y2 : x.x2, t = wallT(x);
    if (c < xlo - t || c > xhi + t) return;
    if (xc + t/2 <= lo + .5 && xc + t/2 > a) a = xc + t/2;
    if (xc - t/2 >= hi - .5 && xc - t/2 < b) b = xc - t/2;
  });
  w.ops.forEach(q => { if (q === o) return; const ql = q.p - q.w/2, qh = q.p + q.w/2;
    if (qh <= lo + .5 && qh > a) a = qh; if (ql >= hi - .5 && ql < b) b = ql; });
  return { a:a, b:b, h:h };
}

/* ---------- livelli e strumenti ---------- */
function setTool(t){
  st.tool = t; if (t !== 'select') st.sel = null;
  girata = 0; mostraAnteprima(null); lega();
  const eraPareti = !!st.wset; st.wset = null;
  if (eraPareti !== (t === 'groups')) buildTools();
  if (t === 'groups') iniziaPareti(); else if (st.vista3 && st.level !== 'arredi') vistaArredi(false);
  if (t === 'sys') setLayer(SYS[sysType].l, true);
  if (t === 'run') setLayer(RUNK[runKind].l, true);
  st.drag = null; st.draft = null; snapLines.length = 0; readout('');
  document.querySelectorAll('#dock button[data-tool]').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  canvas.style.cursor = t === 'select' ? 'default' : 'crosshair';
  st.overlayDirty = true; refreshProps();
}
/* gli impianti accesi per lavorarci tornano com'erano (in Mostra) appena si passa ad altro */
let stratiPrima = null;
function ridaiStrati(){ if (stratiPrima) Object.keys(stratiPrima).forEach(k => { if (layerOn[k] !== stratiPrima[k]) setLayer(k, stratiPrima[k]); }); stratiPrima = null; }
function setLevel(l){
  if (!LEVELS[l]) l = 'arredi';
  if (l !== 'arredi' && st.vista3) vistaArredi(false);
  if (l === 'impianti' && st.level !== l || !st.editing) stratiPrima = Object.assign({}, layerOn); else if (l !== 'impianti') ridaiStrati();
  st.level = l; if (l !== 'arredi') st.livello = l;
  if (l === 'pareti') st.wallFurn = false;             /* entrando nei muri gli arredi si nascondono sempre */
  try { localStorage.setItem(LEVEL_KEY, l); } catch(_){}
  document.querySelectorAll('#levels button[data-level]').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.level === l)));
  document.body.dataset.level = l;
  if (l === 'impianti' && !Object.keys(layerOn).some(k => layerOn[k])) setLayer('el', true);
  buildTools();
  st.sel = null;
  setTool('select');
  if (st.editing) st.area = l === 'arredi' ? 'arreda' : 'progetta';
  aggiorna(); updateLow();
}
const ICONS = {
  select:'<svg class="i" viewBox="0 0 24 24"><path d="M5 3l14 8-6.2 2L16.5 20l-3 1.4-3.6-6.8L5 19z" fill="currentColor" stroke="none"/></svg>',
  wallE:'<svg class="i" viewBox="0 0 24 24"><rect x="3" y="8.5" width="18" height="7" fill="currentColor" stroke="none"/></svg>',
  wallI:'<svg class="i" viewBox="0 0 24 24"><rect x="3" y="10.8" width="18" height="2.6" fill="currentColor" stroke="none"/></svg>',
  door:'<svg class="i" viewBox="0 0 24 24"><path d="M3 20h4M17 20h4M7 20V5a15 15 0 0 1 10 15"/></svg>',
  win:'<svg class="i" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14M4 12h16"/></svg>',
  pf:'<svg class="i" viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="1"/><path d="M12 3v18M3 21h18"/></svg>',
  open:'<svg class="i" viewBox="0 0 24 24"><path d="M4 7v10M20 7v10M4 12h3.5M16.5 12H20"/><path d="M10 12h4" stroke-dasharray="1 2.4"/></svg>',
  column:'<svg class="i" viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" fill="currentColor" stroke="none"/></svg>',
  floor:'<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16" opacity=".55"/></svg>',
  rail:'<svg class="i" viewBox="0 0 24 24"><path d="M3 16h18M6 16v-6M12 16v-6M18 16v-6"/></svg>',
  glazed:'<svg class="i" viewBox="0 0 24 24"><path d="M3 6h18M3 19h18M3 6v13M21 6v13M9 6v13M15 6v13"/></svg>',
  fence:'<svg class="i" viewBox="0 0 24 24"><path d="M3 8h18M3 17h18M5 8v11M9.7 8v9M14.3 8v9M19 8v11"/></svg>',
  groups:'<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/><path d="M10 12h4"/></svg>',
  cut:'<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8 8.2L20 18M8 15.8L20 6"/></svg>',
  furn:'<svg class="i" viewBox="0 0 24 24"><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3"/><path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3z"/><path d="M6 17v2M18 17v2"/></svg>',
  label:'<svg class="i" viewBox="0 0 24 24"><path d="M4 18l4.5-11L13 18M5.7 14h5.6M16 9.5h4M18 9.5V18"/></svg>',
  sys:'<svg class="i" viewBox="0 0 24 24"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/></svg>',
  run:'<svg class="i" viewBox="0 0 24 24"><path d="M4 18h7V7h9"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/><circle cx="20" cy="7" r="1.8" fill="currentColor"/></svg>'
};
const TOOLN = { select:'Scegli e sposta', wallE:'Muro esterno', wallI:'Muro interno', door:'Porta', win:'Finestra', pf:'Porta-finestra', open:'Varco',
  column:'Colonna', floor:'Pavimento', rail:'Parapetto', glazed:'Vetrata', fence:'Ringhiera', cut:'Dividi', furn:'Aggiungi', label:'Nome stanza', groups:'Colora pareti', sys:'Punti', run:'Tracciati' };
function toolBtn(t, name){
  const b = el('button','tl'); b.type = 'button'; b.dataset.tool = t;
  b.setAttribute('aria-pressed', String(t === st.tool)); b.title = name;
  b.innerHTML = ICONS[t]; b.appendChild(el('span', null, name));
  b.addEventListener('click', () => setTool(t));
  return b;
}
/* Gli strumenti del livello stanno nel pannello, divisi in gruppi con un titolo; gli aiuti (aggancio, muri alti o bassi,
   arredi visibili) non sono strumenti e stanno sulla vista, in basso. */
function buildTools(){
  const d = $('dock'), view = $('dview'); d.textContent = ''; view.textContent = '';
  LEVELS[st.level].tools.forEach(t => {
    if (t[0] === '#') d.appendChild(el('p','sl', t.slice(1)));
    else d.appendChild(toolBtn(t, TOOLN[t]));
  });
  $('primpianti').hidden = st.level !== 'impianti';
  $('prsub').textContent = LEVEL_TIPS[st.level];
  if (st.level === 'arredi' || st.tool === 'groups'){
    const v = el('div','seg'); v.setAttribute('role', 'group'); v.setAttribute('aria-label', 'Da dove guardare la stanza'); view.appendChild(v);
    [['In 3D', true, 'btnV3'], ['Dall’alto', false, 'btnVAlto']].forEach(([n, on, id]) => {
      const b = el('button', null, n); b.type = 'button'; b.id = String(id); b.setAttribute('aria-pressed', String(st.vista3 === on));
      b.addEventListener('click', () => scegliVista(!!on)); v.appendChild(b);
    });
  }
  const seg = el('div','seg'); view.appendChild(seg);
  const aiuto = (id, nome, titolo, acceso, fn) => {
    const b = el('button', null, nome); b.type = 'button'; b.id = id; b.title = titolo;
    b.setAttribute('aria-pressed', String(acceso)); b.addEventListener('click', () => { const on = fn(); if (on !== undefined) b.setAttribute('aria-pressed', String(on)); });
    seg.appendChild(b);
  };
  if (st.tool !== 'groups') aiuto('btnSnap', 'Aggancio', 'Aggancio automatico a muri, arredi e griglia (tieni premuto Alt per staccarlo)', opt.snap, () => { setSnap(!opt.snap); return opt.snap; });
  aiuto('btnWallH', 'Muri alti', 'Muri alti come nella realtà, oppure bassi per vedere meglio la pianta', !st.editLow, () => { setEditLow(!st.editLow); return !st.editLow; });
  if (st.level === 'pareti') aiuto('btnWallFurn', 'Arredi', 'Mostra gli arredi mentre modifichi i muri', st.wallFurn, () => { st.wallFurn = !st.wallFurn; updateLow(); return st.wallFurn; });
}
document.addEventListener('piantina:vista3', () => { const a = $('btnV3'), b = $('btnVAlto'); if (a && b){ a.setAttribute('aria-pressed', String(st.vista3)); b.setAttribute('aria-pressed', String(!st.vista3)); } });
function setSnap(on){
  opt.snap = on;
  const b = $('btnSnap'); if (b) b.setAttribute('aria-pressed', String(on));
  flash(on ? 'Aggancio acceso: gli elementi si allineano a muri, arredi e griglia.' : 'Aggancio spento: movimenti liberi.');
}
function buildDock(){
  let l = 'arredi';
  try { l = localStorage.getItem(LEVEL_KEY) || 'arredi'; } catch(_){}
  st.level = LEVELS[l] ? l : 'arredi';
  const bar = $('levels');
  Object.keys(LEVELS).forEach((k, i) => {
    if (k === 'arredi') return;                        /* gli arredi hanno la loro area */
    const b = el('button'); b.type = 'button'; b.dataset.level = k;
    b.title = LEVELS[k].n + ' (tasto ' + (i + 1) + ')';
    b.setAttribute('aria-pressed', String(k === st.level));
    b.textContent = LEVELS[k].n;
    b.addEventListener('click', () => setLevel(k));
    bar.appendChild(b);
  });
  document.body.dataset.level = st.level;
  buildTools();
}
$('optLink').addEventListener('change', e => { opt.link = e.target.checked; });

/* ---------- interazione col puntatore ----------
   Col mouse: clic e trascina, anche in un colpo solo. Col dito lo stesso gesto serve anche a spostare la vista, quindi:
   un tocco sceglie, si trascina solo quello che è già scelto (o le sue maniglie), da ogni altro punto il dito sposta la vista. */
const DISEGNA = ['wallE','wallI','rail','glazed','fence','run','floor'];
/* il centro dell'elemento scelto; di una linea spezzata, il centro del tratto che parte da quella maniglia */
function centro(it, h){
  const l = getHandles(), i = l.indexOf(l.find(q => q.k === h.k)), b = it.type === 'rail' || it.type === 'run' ? [l[i], l[i ? i - 1 : 1] || l[i]] : l;
  const xs = b.map(q => q.x), ys = b.map(q => q.y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}
/* la maniglia dell'elemento scelto sotto il punto p */
function manigliaIn(p, tol){
  /* toccando l'arredo scelto (o vicino, se è piccolo) lo si sposta: si ruota solo dal cerchio, che sta più in là */
  const it = selItem(), onSel = it && it.type === 'furn' && furnAt(p[0], p[1], tol).indexOf(st.sel.id) >= 0;
  const vicina = getHandles().find(h => !(h.k === 'rot' && onSel) && Math.hypot(h.x - p[0], h.y - p[1]) <= tol * (h.k === 'rot' ? 1.1 : 1.3));
  /* su un muro o una porta che sullo schermo sono corti le maniglie coprirebbero tutto: più vicino al centro che all'estremità si sposta */
  if (vicina && vicina.k !== 'rot'){
    const c = centro(it, vicina), piu = Math.hypot(vicina.x - c[0], vicina.y - c[1]);
    if (Math.hypot(p[0] - c[0], p[1] - c[1]) < piu * .55) return undefined;
  }
  return vicina;
}
/* l'elemento scelto è sotto il punto p? */
function sceltoIn(p, tol){
  const it = selItem(); if (!it) return false;
  if (it.type === 'furn') return furnAt(p[0], p[1], tol).indexOf(st.sel.id) >= 0;
  const h = hitTest(p[0], p[1], LEVELS[st.level].types);
  return !!h && h.type === st.sel.type && h.id === st.sel.id && h.i === st.sel.i;
}
/* chiamata prima dei comandi della vista (main.js) */
function ditoSposta(e){
  if (st.editing && !pointers.size) st.colDito = e.pointerType !== 'mouse';
  if (st.vista3 && st.editing){
    /* in 3D chi trascina un mobile sposta il mobile, chi trascina il resto gira la vista */
    if (!pointers.size){ preso3 = prendi3(e); controls.enableRotate = !preso3.mobile; controls.touches.ONE = THREE.TOUCH.ROTATE; }
    return;
  }
  if (e.pointerType !== 'touch') return;
  let vista = false;
  if (st.editing && !pointers.size && !DISEGNA.includes(st.tool)){
    touchPtr = true;
    const p = ground(e), tol = hitTol();
    vista = !p || st.tool === 'furn' && !suAnteprima(p, tol) || st.tool !== 'select' && st.tool !== 'furn' || st.tool === 'select' && !manigliaIn(p, tol) && !sceltoIn(p, tol);
  }
  controls.touches.ONE = vista ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;      /* in modifica la rotazione è spenta */
}
/* cosa si prende in 3D: l'anteprima, il cerchio per ruotare o un arredo. mobile: il trascinamento muove quello e non la vista */
let preso3 = { mobile:false, q:null, h:null };
function prendi3(e){
  const mouse = e.pointerType === 'mouse', tol = hitTol(), p = suPiano(e, 0);
  if (st.tool === 'groups') return { mobile:false, q:null, h:null };
  if (st.tool === 'furn') return { mobile:!mouse && !!p && suAnteprima(p, tol), q:null, h:null };
  const q = sottoPuntatore(e, tol), scelto = !!q && !!st.sel && st.sel.id === q.id;
  const h = !scelto && p && getHandles().find(k => Math.hypot(k.x - p[0], k.y - p[1]) <= tol * 1.1) || null;
  return { mobile:!!h || !!q && (mouse || scelto), q, h };
}
function giu3(e, before){
  const { mobile, q, h } = preso3;
  /* un tocco sceglie (o toglie la scelta), un trascinamento da qui è la vista: la scelta resta */
  if (!mobile){ st.drag = { kind:'tocco', q:q, cx:e.clientX, cy:e.clientY, moved:false }; return; }
  if (!h) setSel({ type:'furn', id:q.id });
  const orig = clone(selItem().obj), base = { before, cx:e.clientX, cy:e.clientY, armed:false, orig, g:NOG };
  st.drag = h ? { ...base, kind:'handle', h, start:suPiano(e, 0) } : { ...base, kind:'move', quota:q.quota, start:suPiano(e, q.quota), F:obstacleFaces(), attached:[] };
}

/* ---------- il mobile del catalogo, prima di posarlo ----------
   Col mouse l'anteprima segue il puntatore e un clic la posa. Col dito parte al centro della stanza: si trascina, o si tocca
   dove la si vuole, e «Metti qui» la posa. */
let girata = 0;
/* un quadro o un pensile si indicano sul muro, all'altezza a cui stanno; il resto sul pavimento */
const quotaPosa = t => { const z = FURN[t].z || 0; return z >= 1 ? z + FURN[t].h / 2 : 0; };
const puntoPosa = e => st.vista3 ? suPiano(e, quotaPosa(st.furnType)) : ground(e);
function anteprimaIn(p){
  const d = FURN[st.furnType], o = { x:p[0], y:p[1], rot:girata, nuovo:true }, f = { id:'', type:st.furnType, x:p[0], y:p[1], rot:girata, w:d.w, d:d.d, h:d.h };
  snapLines.length = 0; moveFurn(f, o, 0, 0, tolPx() * .8, obstacleFaces()); readout('');
  mostraAnteprima(f); return f;
}
function suAnteprima(p, tol){
  const f = st.anteprima; if (!f) return false;
  const t = f.rot * Math.PI / 180, dx = p[0] - f.x, dy = p[1] - f.y;
  return Math.abs(dx * Math.cos(t) + dy * Math.sin(t)) < f.w / S / 2 + tol && Math.abs(-dx * Math.sin(t) + dy * Math.cos(t)) < f.d / S / 2 + tol;
}
/** scelto un arredo nel catalogo: col dito l'anteprima compare subito */
function scegliTipo(k){
  st.furnType = k; girata = 0; mostraAnteprima(null); lega();
  if (!touchPtr) return;
  st.colDito = true;
  const f = st.plan.floors.find(q => q.id === st.stanza), r = canvas.getBoundingClientRect();
  if (f){ const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]); anteprimaIn([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]); return; }
  const p = ground({ clientX:r.left + r.width / 2, clientY:r.top + (r.height - coperto()) / 2 }); if (p) anteprimaIn(p);
}
function posaAnteprima(){
  const g = st.anteprima; if (!g) return;
  const before = JSON.stringify(st.plan), f = { ...g, id:uid() };
  st.plan.furniture.push(f); pushUndo(before); snapLines.length = 0; rebuild(); setTool('select'); setSel({ type:'furn', id:f.id }); controllaPosto();
}
function giraAnteprima(){ const f = st.anteprima; girata = (girata + 90) % 360; if (f){ f.rot = (f.rot + 90) % 360; lega(); mostraAnteprima(f); } }
const annullaPosa = () => setTool('select');
canvas.addEventListener('pointerleave', e => { if (st.anteprima && e.pointerType === 'mouse' && !st.drag){ snapLines.length = 0; mostraAnteprima(null); } });

/* sceglie l'elemento sotto il punto p e si prepara a trascinarlo; se non c'è niente toglie la scelta */
function afferra(p, tol, before, e){
  const allowed = LEVELS[st.level].types;
  let hit = hitTest(p[0], p[1], allowed), wasSel = false;
  /* arredi uno sopra l'altro: se sotto il dito c'è quello già scelto, resta lui (si trascina la pergola anche
     toccandola sopra il tavolo); un tocco senza trascinare passa a quello sotto */
  const stack = (hit && hit.type === 'furn') ? furnAt(p[0], p[1], tol) : [];
  if (stack.length > 1 && st.sel && st.sel.type === 'furn' && stack.indexOf(st.sel.id) >= 0){ hit = { type:'furn', id:st.sel.id }; wasSel = true; }
  st.stack = stack.length > 1 ? stack : null;
  if (!hit){
    setSel(null);
    const other = hitTest(p[0], p[1], null);
    const lv = other && levelOf(other.type);
    if (lv && lv !== st.level) flash('È ' + NAMES[other.type] + ': si modifica ' + (lv === 'arredi' ? 'in Arreda.' : st.area === 'progetta' ? 'scegliendo ' + LEVELS[lv].n + ' qui sopra.' : 'in Progetta › ' + LEVELS[lv].n + '.'), 3200);
    return;
  }
  setSel(hit);
  if (st.stack && !wasSel) flash('Qui ci sono ' + st.stack.length + ' arredi uno sopra l’altro: tocca di nuovo per scegliere quello sotto, o usa l’elenco nella scheda.', 3600);
  const it = selItem();
  const base = it.type === 'op' ? it.wall : it.obj;
  const attached = it.type === 'wall' ? attachedFor(it.obj) : [];
  st.drag = { kind:'move', before:before, start:p, cx:e.clientX, cy:e.clientY, armed:false, orig:clone(base),
           g:guides(it.type === 'op' ? null : base.id),
           F:(it.type === 'furn' || it.type === 'op') ? obstacleFaces() : null,
           attached:attached, vicini:it.type === 'wall' ? vicini(it.obj) : [], corsa:corsaDi(attached), wasSel:wasSel };
}
function editorDown(e){
  if (!st.editing) return;
  pointers.add(e.pointerId);
  if (pointers.size > 1){ cancelInteraction(true); return; }
  if (e.pointerType === 'mouse' && (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey)) return;
  const p = ground(e) || (st.vista3 && st.tool === 'groups' ? [0, 0] : null); if (!p) return;
  try { canvas.setPointerCapture(e.pointerId); } catch(_){}
  canvas.focus();
  lastPtr = [e.clientX, e.clientY]; freeMove = e.altKey;
  const wasTouch = touchPtr; touchPtr = e.pointerType === 'touch' || e.pointerType === 'pen';
  if (wasTouch !== touchPtr) st.overlayDirty = true;
  const before = JSON.stringify(st.plan), tol = hitTol();

  if (st.vista3 && st.tool === 'select'){ giu3(e, before); return; }
  if (st.tool === 'furn'){
    const q = puntoPosa(e); if (!q) return;
    const g = st.anteprima; st.drag = st.colDito && g && suAnteprima(p, tol) ? { kind:'anteprima', start:q, orig:[g.x, g.y], cx:e.clientX, cy:e.clientY, armed:false } : { kind:'place', p:q, cx:e.clientX, cy:e.clientY, moved:false, before };
    return;
  }
  if (st.tool === 'select'){
    const h = manigliaIn(p, tol);
    if (h){
      const it = selItem();
      st.drag = { kind:'handle', h:h, before:before, start:p, cx:e.clientX, cy:e.clientY, armed:false, orig:clone(it.type === 'op' ? it.wall : it.obj),
               g:guides(it.type === 'op' ? null : it.obj.id), rect:it.type === 'floor' && isRectPts(it.obj.pts) };
      return;
    }
    /* col dito, su qualcosa che non è ancora scelto: se resta un tocco lo scelgo (editorUp), se diventa un trascinamento è la vista */
    if (e.pointerType === 'touch' && !sceltoIn(p, tol)){ st.drag = { kind:'tocco', p:p, cx:e.clientX, cy:e.clientY, moved:false }; return; }
    afferra(p, tol, before, e);
    return;
  }
  if (st.tool === 'wallE' || st.tool === 'wallI' || st.tool === 'rail' || st.tool === 'glazed' || st.tool === 'fence' || st.tool === 'run'){
    const g = guides(null); snapLines.length = 0;
    const q = [snap1(p[0], g, 'x', tol*.8, [p[1], p[1]]), snap1(p[1], g, 'y', tol*.8, [p[0], p[0]])];
    st.draft = { kind:'line', x0:q[0], y0:q[1], x1:q[0], y1:q[1] };
    st.drag = { kind:'draw', before:before, g:g };
    st.overlayDirty = true; return;
  }
  if (st.tool === 'floor'){
    const g = guides(null); snapLines.length = 0;
    const q = [snap1(p[0], g, 'x', tol*.8, [p[1], p[1]]), snap1(p[1], g, 'y', tol*.8, [p[0], p[0]])];
    st.draft = { kind:'rect', x0:q[0], y0:q[1], x1:q[0], y1:q[1] };
    st.drag = { kind:'draw', before:before, g:g };
    st.overlayDirty = true; return;
  }
  /* Gruppi: un tocco sceglie o toglie pareti, un trascinamento sposta la vista */
  st.drag = { kind:st.tool === 'groups' ? 'pick' : 'place', p:p, cx:e.clientX, cy:e.clientY, moved:false, before:before };
}

function editorMove(e){
  if (!st.editing) return;
  if (!st.drag && e.pointerType === 'mouse'){
    if (st.tool === 'furn'){ freeMove = e.altKey; const q = puntoPosa(e); if (q) anteprimaIn(q); }
    else if (LARGHE[st.tool]){ const q = ground(e), n = q && nuovaApertura(q, hitTol()), k = n && n.op ? n.w.id + JSON.stringify(n.op) : ''; if (k !== (st.nuova ? st.nuova.k : '')){ st.nuova = k ? { k, w:n.w, op:n.op } : null; st.overlayDirty = true; } }
    else if (st.vista3 && st.tool === 'select') canvas.style.cursor = sottoPuntatore(e, hitTol()) ? 'grab' : 'default';
  }
  if (!st.drag) return;
  lastPtr = [e.clientX, e.clientY]; freeMove = e.altKey;
  if (st.drag.kind === 'place' || st.drag.kind === 'pick' || st.drag.kind === 'tocco'){ if (Math.hypot(e.clientX - st.drag.cx, e.clientY - st.drag.cy) > 8) st.drag.moved = true; return; }
  /* un piccolo tremolio del clic non sposta niente: serve un vero trascinamento */
  if (st.drag.armed === false){
    if (Math.hypot(e.clientX - st.drag.cx, e.clientY - st.drag.cy) < DRAG_PX) return;
    st.drag.armed = true; document.body.dataset.dragging = '1';
  }
  const p = ground(e); if (!p) return;
  const tol = tolPx()*.8;
  snapLines.length = 0;
  if (st.drag.kind === 'anteprima'){ const q = puntoPosa(e), d = st.drag; if (q) anteprimaIn([d.orig[0] + q[0] - d.start[0], d.orig[1] + q[1] - d.start[1]]); return; }

  if (st.drag.kind === 'draw'){
    const dr = st.draft, g = st.drag.g;
    if (dr.kind === 'rect'){
      dr.x1 = snap1(p[0], g, 'x', tol, [Math.min(dr.y0, p[1]), Math.max(dr.y0, p[1])]);
      dr.y1 = snap1(p[1], g, 'y', tol, [Math.min(dr.x0, p[0]), Math.max(dr.x0, p[0])]);
      readout(fmtLen(Math.abs(dr.x1 - dr.x0)) + ' × ' + fmtLen(Math.abs(dr.y1 - dr.y0)));
    } else if (Math.abs(p[0]-dr.x0) >= Math.abs(p[1]-dr.y0)){
      dr.x1 = snap1(p[0], g, 'x', tol, [dr.y0, dr.y0]); dr.y1 = dr.y0;
      readout(fmtLen(Math.abs(dr.x1 - dr.x0)));
    } else {
      dr.x1 = dr.x0; dr.y1 = snap1(p[1], g, 'y', tol, [dr.x0, dr.x0]);
      readout(fmtLen(Math.abs(dr.y1 - dr.y0)));
    }
    st.overlayDirty = true; return;
  }
  const dx = p[0] - st.drag.start[0], dy = p[1] - st.drag.start[1], o = st.drag.orig, g = st.drag.g, it = selItem();
  if (!it) return;
  let light = false;

  if (st.drag.kind === 'move'){
    if (it.type === 'wall'){
      /* il muro scorre solo di traverso (niente spostamenti storti per sbaglio) e allunga o accorcia i muri collegati;
         per allungarlo si trascinano i pallini alle estremità, per spostarlo in lungo si usano le frecce */
      const w = it.obj, h = isH(o), att = st.drag.attached, lockAlong = true;
      const ext = h ? [o.x1, o.x2] : [o.y1, o.y2];
      /* i muri collegati non si accorciano oltre le loro porte */
      const corsa = st.drag.corsa, ddx = (h && lockAlong) ? 0 : clamp(snapDelta([o.x1,o.x2], dx, g, 'x', tol, h ? null : ext), corsa[0], corsa[1]);
      const ddy = (!h && lockAlong) ? 0 : clamp(snapDelta([o.y1,o.y2], dy, g, 'y', tol, h ? ext : null), corsa[0], corsa[1]);
      w.x1 = o.x1 + ddx; w.x2 = o.x2 + ddx; w.y1 = o.y1 + ddy; w.y2 = o.y2 + ddy;
      w.ops.forEach((op,i) => { op.p = o.ops[i].p + (h ? ddx : ddy); });
      trascinaCollegati(att, h ? ddy : ddx);
      readout(clearTxt(wallGaps(w), h ? ['n','s'] : ['w','e']));
    } else if (it.type === 'op'){
      const w = it.wall, h = isH(o), oo = o.ops[st.sel.i];
      /* aggancio al centro dello spazio libero fra i muri, o alla griglia */
      let np = oo.p + (h ? dx : dy);
      const gp = opGaps(w, it.op), mid = (gp.a + gp.b)/2;
      if (snapOn()){
        if (Math.abs(np - mid) < tol){ np = mid; const c = h ? w.y1 : w.x1;
          snapLines.push(h ? { ax:'x', v:mid, a:c - 14, b:c + 14 } : { ax:'y', v:mid, a:c - 14, b:c + 14 }); }
        else np = Math.round(np/GRID)*GRID;
      }
      /* sempre dentro il muro e mai sopra un'altra apertura */
      const posto = postoApertura(w, it.op, oo.w, np); if (posto !== null) it.op.p = posto;
      const g2 = opGaps(w, it.op);
      readout((h ? '← ' : '↑ ') + fmtLen(it.op.p - it.op.w/2 - g2.a) + '   ' + (h ? '→ ' : '↓ ') + fmtLen(g2.b - it.op.p - it.op.w/2));
    } else if (it.type === 'column'){
      const c = it.obj, ddx = snapDelta([o.x0,o.x1], dx, g, 'x', tol, [o.y0 + dy, o.y1 + dy]), ddy = snapDelta([o.y0,o.y1], dy, g, 'y', tol, [o.x0 + dx, o.x1 + dx]);
      c.x0 = o.x0 + ddx; c.x1 = o.x1 + ddx; c.y0 = o.y0 + ddy; c.y1 = o.y1 + ddy;
    } else if (it.type === 'sys'){
      const ob = it.obj, nx = o.x + dx, ny = o.y + dy;
      const ws = SYS[ob.t].m === 'w' ? wallSnap(nx, ny, tol*1.8) : null;
      if (ws){ ob.x = ws.x; ob.y = ws.y; ob.rot = ws.rot; }
      else { ob.rot = o.rot; ob.x = o.x + snapDelta([o.x], dx, g, 'x', tol, [ny, ny]); ob.y = o.y + snapDelta([o.y], dy, g, 'y', tol, [nx, nx]); }
    } else if (it.type === 'floor' || it.type === 'rail' || it.type === 'run'){
      const xs = o.pts.map(q => q[0]), ys = o.pts.map(q => q[1]);
      const ddx = snapDelta(xs, dx, g, 'x', tol, [Math.min(...ys) + dy, Math.max(...ys) + dy]);
      const ddy = snapDelta(ys, dy, g, 'y', tol, [Math.min(...xs) + dx, Math.max(...xs) + dx]);
      it.obj.pts = o.pts.map(q => [q[0] + ddx, q[1] + ddy]);
    } else if (it.type === 'label'){
      it.obj.x = o.x + snapDelta([o.x], dx, NOG, 'x', tol); it.obj.y = o.y + snapDelta([o.y], dy, NOG, 'y', tol);
    } else if (it.type === 'furn'){
      moveFurn(it.obj, o, dx, dy, tol, st.drag.F); light = true;
    }
  } else if (st.drag.kind === 'handle'){
    const k = st.drag.h.k;
    if (it.type === 'wall'){
      const w = it.obj;
      const lim = limitiMuro(o);
      if (isH(o)){ const sx = snap1(p[0], g, 'x', tol, [o.y1, o.y1]); if (k === 'a') w.x1 = Math.min(sx, o.x2 - 4, lim[0]); else w.x2 = Math.max(sx, o.x1 + 4, lim[1]); readout(fmtLen(w.x2 - w.x1)); }
      else      { const sy = snap1(p[1], g, 'y', tol, [o.x1, o.x1]); if (k === 'a') w.y1 = Math.min(sy, o.y2 - 4, lim[0]); else w.y2 = Math.max(sy, o.y1 + 4, lim[1]); readout(fmtLen(w.y2 - w.y1)); }
    } else if (it.type === 'op'){
      const w = it.wall, h = isH(w), oo = o.ops[st.sel.i];
      const v = snap1(h ? p[0] : p[1], NOG, h ? 'x' : 'y', tol);
      let lo = oo.p - oo.w/2, hi = oo.p + oo.w/2;
      if (k === 'lo') lo = Math.min(v, hi - 8); else hi = Math.max(v, lo + 8);
      const tratto = trattoDi(o, oo); lo = Math.max(lo, tratto[0]); hi = Math.min(hi, tratto[1]);
      if (hi - lo >= 6){ it.op.p = (lo+hi)/2; it.op.w = hi - lo; }
      readout(fmtLen(it.op.w));
    } else if (it.type === 'column'){
      const c = it.obj, sx = snap1(p[0], g, 'x', tol, [p[1], p[1]]), sy = snap1(p[1], g, 'y', tol, [p[0], p[0]]);
      if (k === 'tl'){ c.x0 = Math.min(sx, o.x1 - 2); c.y0 = Math.min(sy, o.y1 - 2); }
      else { c.x1 = Math.max(sx, o.x0 + 2); c.y1 = Math.max(sy, o.y0 + 2); }
      readout(fmtLen(c.x1 - c.x0) + ' × ' + fmtLen(c.y1 - c.y0));
    } else if (it.type === 'floor'){
      const sx = snap1(p[0], g, 'x', tol, [p[1], p[1]]), sy = snap1(p[1], g, 'y', tol, [p[0], p[0]]);
      if (st.drag.rect){
        const opp = o.pts[(k + 2) % 4];
        const x0 = Math.min(sx, opp[0]), x1 = Math.max(sx, opp[0]), y0 = Math.min(sy, opp[1]), y1 = Math.max(sy, opp[1]);
        if (x1 - x0 >= 4 && y1 - y0 >= 4) it.obj.pts = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
        readout(fmtLen(x1 - x0) + ' × ' + fmtLen(y1 - y0));
      } else it.obj.pts[k] = [sx, sy];
    } else if (it.type === 'rail' || it.type === 'run'){
      it.obj.pts[k] = [snap1(p[0], g, 'x', tol, [p[1], p[1]]), snap1(p[1], g, 'y', tol, [p[0], p[0]])];
    } else if (it.type === 'furn'){
      const f = it.obj;
      let a = Math.atan2(p[1] - f.y, p[0] - f.x) * 180 / Math.PI - 90;
      a = snapOn() ? Math.round(a / 15) * 15 : Math.round(a); f.rot = ((a % 360) + 360) % 360;
      readout(f.rot + '°'); light = true;
    }
  }
  /* durante il trascinamento di un arredo ricostruisco solo gli arredi: muri e pavimenti restano fermi */
  st.needRebuild = light ? (st.needRebuild === true ? true : 'furn') : true;
  st.overlayDirty = true;
}

function editorUp(e, cancelled){
  pointers.delete(e.pointerId);
  document.body.dataset.dragging = '0';
  if (!st.editing || !st.drag) return;
  if (cancelled){ cancelInteraction(true); return; }
  const d = st.drag; st.drag = null; snapLines.length = 0; readout('');
  if (d.kind !== 'place' && d.kind !== 'anteprima') lega();
  if (d.kind === 'anteprima'){ st.overlayDirty = true; return; }
  if (d.kind === 'move' && d.wasSel && !d.armed && st.stack){ pickInStack(1); return; }
  if (d.kind === 'tocco'){
    if (d.moved) return;
    if (st.vista3){ setSel(d.q ? { type:'furn', id:d.q.id } : null); if (d.q) revealSel(); return; }
    afferra(d.p, hitTol(), null, e); st.drag = null; st.overlayDirty = true; refreshProps(); revealSel(); return;
  }
  if (d.kind === 'draw') return finishDraw(d);
  if (d.kind === 'place'){ if (!d.moved) doPlace(d); return; }
  if (d.kind === 'pick'){ if (!d.moved) pickFaces(d.p, e); return; }
  if (JSON.stringify(st.plan) !== d.before){
    const it0 = selItem();
    if (it0 && it0.type === 'wall' && d.kind === 'move') chiudiScalini(st.plan, it0.obj, d.vicini, isH(d.orig) ? d.orig.y1 : d.orig.x1);
    if (it0 && it0.type === 'wall') joinWalls([it0.obj.id].concat((d.attached || []).map(a => a.id)));
    const keep = st.sel; st.plan = normalize(st.plan); st.sel = keep; validateSel();
    pushUndo(d.before); rebuild(); st.needRebuild = false;
  }
  st.overlayDirty = true; refreshProps();
  if (d.armed) controllaPosto();
  if (d.kind === 'move') revealSel();
}

/* Sul telefono la scheda in basso può coprire l'arredo scelto: sposto un poco la pianta perché resti in vista */
const revV = new THREE.Vector3();
function revealSel(){
  if (!narrowUI()) return;
  requestAnimationFrame(() => {
    const it = selItem(), sh = $('sheet');
    if (!it || it.type !== 'furn' || st.tween || st.drag || sh.hidden) return;
    const f = it.obj, r = canvas.getBoundingClientRect();
    const toScr = (x, y) => { revV.set((x - CX) * S, 0, (y - CY) * S).project(camera);
      return [r.left + (revV.x + 1) / 2 * r.width, r.top + (1 - revV.y) / 2 * r.height]; };
    const c = toScr(f.x, f.y), e = toScr(f.x + Math.max(f.w, f.d) / S / 2 + 6, f.y);
    const rad = Math.min(Math.abs(e[0] - c[0]), r.height / 5);
    const top = r.top + 8, bot = r.bottom - coperto() - 8;
    if (bot - top < 80) return;
    const ty = clamp(c[1], Math.min(top + rad, (top + bot) / 2), Math.max(bot - rad, (top + bot) / 2));
    const tx = clamp(c[0], r.left + 8 + rad, r.right - 8 - rad);
    if (Math.abs(ty - c[1]) < 2 && Math.abs(tx - c[0]) < 2) return;
    const a = ground({ clientX:c[0], clientY:c[1] }), b = ground({ clientX:tx, clientY:ty });
    if (!a || !b) return;
    const dv = new THREE.Vector3((a[0] - b[0]) * S, 0, (a[1] - b[1]) * S);
    st.tween = { fp:camera.position.clone(), tp:camera.position.clone().add(dv), ft:controls.target.clone(), tt:controls.target.clone().add(dv), t:0, dur:.35 };
    st.redraw = Math.max(st.redraw || 0, 30);
  });
}

/* passa all'arredo successivo fra quelli uno sopra l'altro nel punto toccato */
function pickInStack(step){
  const ids = (st.stack || []).filter(id => byId(st.plan.furniture, id));
  if (ids.length < 2 || !st.sel) return;
  const i = ids.indexOf(st.sel.id), j = ((i < 0 ? 0 : i + step) % ids.length + ids.length) % ids.length;
  selectStacked(ids[j]);
}
function selectStacked(id){
  const ids = (st.stack || []).filter(x => byId(st.plan.furniture, x)), f = byId(st.plan.furniture, id);
  if (!f) return;
  setSel({ type:'furn', id:id }); revealSel();
  flash(FURN[f.type].n + ' (' + (ids.indexOf(id) + 1) + ' di ' + ids.length + '). Tocca di nuovo lo stesso punto per scegliere quello sotto.', 3200);
}

function cancelInteraction(restore){
  document.body.dataset.dragging = '0';
  if (st.drag && restore && st.drag.before && JSON.stringify(st.plan) !== st.drag.before){
    st.plan = normalize(JSON.parse(st.drag.before)); st.needRebuild = true; validateSel(); refreshProps();
  }
  st.drag = null; st.draft = null; snapLines.length = 0; readout(''); st.overlayDirty = true;
}

function finishDraw(d){
  const dr = st.draft; st.draft = null; st.overlayDirty = true;
  if (!dr) return;
  const before = d.before;
  if (dr.kind === 'rect'){
    const x0 = Math.min(dr.x0,dr.x1), x1 = Math.max(dr.x0,dr.x1), y0 = Math.min(dr.y0,dr.y1), y1 = Math.max(dr.y0,dr.y1);
    if (x1 - x0 < 4 || y1 - y0 < 4) return;
    const f = { id:uid(), name:'Stanza', m:'parquet', pts:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]] };
    st.plan.floors.push(f); pushUndo(before); rebuild(); setTool('select'); setSel({ type:'floor', id:f.id }); return;
  }
  const len = Math.hypot(dr.x1 - dr.x0, dr.y1 - dr.y0);
  if (len < 4) return;
  if (st.tool === 'run'){
    const r = { id:uid(), k:runKind, h:RUNK[runKind].h, pts:[[dr.x0,dr.y0],[dr.x1,dr.y1]] };
    st.plan.runs.push(r); pushUndo(before); rebuild();
    flash(RUNK[runKind].n + ': tratto di ' + fmtM(runLen(r)) + '. Trascina ancora per continuare.');
    return;
  }
  if (st.tool === 'wallE' || st.tool === 'wallI'){
    /* resto nello strumento: si disegnano più muri di fila, partendo dalla fine del precedente */
    const w = { id:uid(), x1:Math.min(dr.x0,dr.x1), y1:Math.min(dr.y0,dr.y1), x2:Math.max(dr.x0,dr.x1), y2:Math.max(dr.y0,dr.y1), k:st.tool === 'wallE' ? 'e' : 'i', ops:[] };
    st.plan.walls.push(w); joinWalls([w.id]); st.plan = normalize(st.plan); pushUndo(before); rebuild();
    flash('Muro di ' + fmtLen(len) + ' aggiunto. Trascina ancora per il prossimo, Esc o «Scegli e sposta» per finire.', 3500);
  } else {
    const r = { id:uid(), kind:st.tool === 'glazed' ? 'glazed' : st.tool === 'fence' ? 'fence' : 'rail', pts:[[dr.x0,dr.y0],[dr.x1,dr.y1]] };
    if (r.kind === 'glazed') r.pw = .5;
    st.plan.rails.push(r); pushUndo(before); rebuild(); setTool('select'); setSel({ type:'rail', id:r.id });
  }
}

/* divide un muro dove lo si tocca; vicino a un incrocio, esattamente lì */
function cutWall(w, p){
  const h = isH(w), v = h ? p[0] : p[1], tol = hitTol();
  const inc = incroci(st.plan, w).filter(q => Math.abs(q - v) <= tol).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
  const q = inc !== undefined ? inc : snapOn() ? Math.round(v/GRID)*GRID : v;
  if (!tagliabile(w, q)){ flash('Qui non si può dividere: c’è una porta o una finestra, o il muro finisce subito.', 3200); return; }
  const lato = h ? (p[1] < w.y1 ? 'a' : 'b') : (p[0] < w.x1 ? 'a' : 'b'), primo = v < q;
  let n = null; mutate(() => { n = dividi(st.plan, w, q); });
  setTool('select'); setSel({ type:'wall', id:primo ? w.id : n.id }); st.finishSide = lato; st.overlayDirty = true; refreshProps();
  flash('Muro diviso in due: adesso modifichi solo il pezzo che hai toccato.', 3200);
}
function cutRail(p){
  const tol = tolPx(), hw = hitTest(p[0], p[1], ['wall', 'rail']);
  if (hw && hw.type === 'wall'){ cutWall(byId(st.plan.walls, hw.id), p); return; }
  let best = null, bd = Infinity;
  st.plan.rails.forEach(r => { for (let i=0; i<r.pts.length-1; i++){
    const a = r.pts[i], b = r.pts[i+1], dd = segDist(p[0],p[1],a[0],a[1],b[0],b[1]);
    if (dd <= 4 + tol*.8 && dd < bd){ bd = dd; best = { r:r, i:i }; }
  } });
  if (!best){ flash('Tocca un muro, un parapetto o una vetrata.'); return; }
  const r = best.r, a = r.pts[best.i], b = r.pts[best.i+1];
  const horiz = Math.abs(b[1]-a[1]) <= Math.abs(b[0]-a[0]);
  const q = horiz ? [opt.snap ? Math.round(p[0]/GRID)*GRID : p[0], a[1]] : [a[0], opt.snap ? Math.round(p[1]/GRID)*GRID : p[1]];
  const lo = horiz ? Math.min(a[0],b[0]) : Math.min(a[1],b[1]), hi = horiz ? Math.max(a[0],b[0]) : Math.max(a[1],b[1]), v = horiz ? q[0] : q[1];
  if (v - lo < 4 || hi - v < 4){ flash('Troppo vicino a un’estremità: tocca più al centro.'); return; }
  mutate(() => {
    const idx = st.plan.rails.indexOf(r);
    const r1 = clone(r), r2 = clone(r); r1.id = uid(); r2.id = uid();
    r1.pts = r.pts.slice(0, best.i + 1).concat([q]);
    r2.pts = [q].concat(r.pts.slice(best.i + 1));
    st.plan.rails.splice(idx, 1, r1, r2);
  });
}
function splitRail(){
  const it = selItem(); if (!it || it.type !== 'rail' || it.obj.pts.length < 3) return;
  mutate(() => {
    const r = it.obj, idx = st.plan.rails.indexOf(r), parts = [];
    for (let i=0; i<r.pts.length-1; i++){ const c = clone(r); c.id = uid(); c.pts = [r.pts[i], r.pts[i+1]]; parts.push(c); }
    st.plan.rails.splice.apply(st.plan.rails, [idx, 1].concat(parts));
  });
  setSel(null);
}
function doPlace(d){
  const p = d.p, tol = tolPx(), before = d.before;
  if (st.tool === 'cut'){ cutRail(p); return; }
  if (st.tool === 'sys'){ placeSys(p, before); return; }
  if (st.tool === 'column'){
    const cx = opt.snap ? Math.round(p[0]/GRID)*GRID : p[0], cy = opt.snap ? Math.round(p[1]/GRID)*GRID : p[1];
    const c = { id:uid(), x0:cx-5, x1:cx+5, y0:cy-5, y1:cy+5 };
    st.plan.columns.push(c); pushUndo(before); rebuild(); setTool('select'); setSel({ type:'column', id:c.id }); return;
  }
  if (st.tool === 'furn'){
    anteprimaIn(p); if (!st.colDito) posaAnteprima();
    return;
  }
  if (st.tool === 'label'){
    const l = { id:uid(), text:'Stanza', x:p[0], y:p[1], w:1.4, g:0 };
    st.plan.labels.push(l); pushUndo(before); rebuild(); setTool('select'); setSel({ type:'label', id:l.id }); return;
  }
  if (['door','win','pf','open'].indexOf(st.tool) < 0) return;
  const n = nuovaApertura(p, tol); st.nuova = null;
  if (!n){ flash('Clicca su un muro per inserirla.'); return; }
  if (!n.op){ flash('In questo muro non c’è abbastanza spazio libero.'); return; }
  n.w.ops.push(Object.assign({ id:uid() }, n.op));
  pushUndo(before); rebuild(); setTool('select'); setSel({ type:'op', id:n.w.id, i:n.w.ops.length - 1 });
}
/* La porta o la finestra che si metterebbe toccando p: nel muro più vicino, nel posto libero più vicino. Si apre dalla parte
   toccata e, se può, verso un muro e senza urtare niente. */
const LARGHE = { door:20, win:28, pf:30, open:40 };
function nuovaApertura(p, tol){
  let best = null, bd = Infinity;
  st.plan.walls.forEach(w => { const dd = segDist(p[0],p[1],w.x1,w.y1,w.x2,w.y2); if (dd <= wallT(w)/2 + tol*.8 && dd < bd){ bd = dd; best = w; } });
  if (!best) return null;
  const h = isH(best), a = h ? best.x1 : best.y1, b = h ? best.x2 : best.y2, c = h ? best.y1 : best.x1, w = Math.min(LARGHE[st.tool], b - a - 2);
  let pos = h ? p[0] : p[1]; if (snapOn()) pos = Math.round(pos/GRID)*GRID;
  const q = w < 6 ? null : postoApertura(best, null, w, clamp(pos, a + w/2 + 1, Math.max(a + w/2 + 1, b - w/2 - 1)));
  if (q === null) return { w:best, op:null };
  const op = /** @type {any} */ ({ p:q, w, t:st.tool, s:h ? (p[1] < c ? 1 : -1) : (p[0] > c ? 1 : -1) });
  if (op.t === 'door'){
    const g = opGaps(best, op), prove = [{ ...op }, { ...op, c:-1 }]; if (g.b - q < q - g.a) prove.reverse();      /* la cerniera dalla parte del muro più vicino */
    return { w:best, op:prove.find(o => !urtiPorta(st.plan, best, o).length) || prove[0] };
  }
  return { w:best, op };
}

window.addEventListener('keydown', e => {
  if (e.key === 'Alt') freeMove = true;
  if (typing(e.target) || !st.plan || st.viewOnlyFile) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  /* Annulla e Ripeti valgono ovunque, non solo mentre si modifica */
  if (mod && !($('chiedi').hidden && $('dlg').hidden && $('foglio').hidden)) return;
  if (mod && k.toLowerCase() === 'z'){ e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && k.toLowerCase() === 'y'){ e.preventDefault(); redo(); return; }
  if (!st.editing) return;
  if (mod && k.toLowerCase() === 'd'){ e.preventDefault(); duplicateSel(); return; }
  if (k === 'Delete' || k === 'Backspace'){ if (st.sel){ e.preventDefault(); deleteSel(); } return; }
  if (k === 'Escape'){ cancelInteraction(true); if (st.tool === 'groups') indietroPareti(); else if (st.tool !== 'select') setTool('select'); else setSel(null); return; }
  if (!mod && !e.altKey && k >= '1' && k <= '4'){ setLevel(Object.keys(LEVELS)[+k - 1]); return; }
  if (!mod && (k === 'r' || k === 'R') && st.anteprima){ giraAnteprima(); return; }
  if (!mod && (k === 'r' || k === 'R')){ const it = selItem(); if (it && it.type === 'furn'){ mutate(() => { it.obj.rot = (it.obj.rot + 90) % 360; }); controllaPosto(); } return; }
  if (k.indexOf('Arrow') === 0 && st.sel){
    e.preventDefault();
    const step = (e.shiftKey ? 4 : 1) * GRID;
    nudge(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
  }
});
window.addEventListener('keyup', e => { if (e.key === 'Alt') freeMove = false; });
window.addEventListener('blur', () => { freeMove = false; });

/* ---------- attivazione dell’editor ---------- */
function setEditing(on){
  if (on === st.editing) return;
  st.editing = on;
  if (on && st.cmpId) setCompare(null);
  document.querySelectorAll('.edit-only').forEach((/** @type {HTMLElement} */ e) => { e.hidden = !on; });
  document.body.dataset.editing = on ? '1' : '0';
  $('vista').hidden = on;
  st.extra = null; st.scheda = false;
  st.area = !on ? 'casa' : st.level === 'arredi' ? 'arreda' : 'progetta';
  if (on){
    setMode('plan');                                   /* reinquadro anche se ero già in Pianta: ora ci sono barra e strumenti */
    controls.enableRotate = false;
    setLevel(st.level);
  } else {
    controls.enableRotate = true; chiudiVista(); mostraAnteprima(null); lega(); ridaiStrati();
    st.sel = null; st.draft = null; st.drag = null; pointers.clear(); canvas.style.cursor = ''; snapLines.length = 0; readout('');
    flushSave();                                       /* uscendo le modifiche sono già al sicuro */
  }
  updateLow(); st.overlayDirty = true; refreshProps(); aggiorna(); histBtns();
}

export { GRID, annullaPosa, attorno, giraAnteprima, posaAnteprima, scegliTipo, cambiaTipo, giaMio, spazioAttorno, LEVEL_TIPS, TIPS, buildDock, clearTxt, clearances, controllaPosto, deleteSel, duplicateSel, ditoSposta, editorDown, editorMove, editorUp, flash, fmtLen, furnHalf, getHandles, ground, histBtns, hitTest, hitTol, misuraArredo, mutate, nuovaApertura, obstacleFaces, opGaps, opt, pushUndo, revealSel, rightAngle, selItem, selectStacked, setEditing, setLevel, setSel, setTool, snapLines, splitRail, tieniSchienale, tolPx, validateSel, wallGaps };
