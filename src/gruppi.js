import { $, byId, clamp, pointInPoly, polyArea, st } from './core.js';
import { btn, el, fld, note, numIn, section, txtIn } from './dom.js';
import { TEXDEF } from './textures.js';
import { isH, uid, wallT } from './model.js';
import { flash, fmtLen, hitTestWall, mutate, setSel, setTool } from './editor.js';
import { nomeDi } from './stanze.js';
import { fila, isola, riunisci, stesso, tratti, trattiMuro } from './tratti.js';
import { colorRow, propsEl, refreshProps, tileRow } from './props.js';

/* =========================================================================
   PARETI INSIEME
   Una "parete" è un lato di un muro: [id del muro, 'a' | 'b'] ('a' = nord o ovest, 'b' = sud o est).
   Si possono scegliere più pareti e cambiarle tutte insieme (colore, texture, rivestimento):
   - tutte le pareti di una stanza, trovate da sole dal pavimento della stanza;
   - gruppi salvati con un nome (st.plan.groups = [{ id, name, m:[[id, lato], ...] }]), comuni a tutte le versioni.
   Ogni parete resta un elemento a sé: con «Scegli e sposta» se ne cambia una sola e le altre non si toccano.
   La scelta in corso sta in st.wset = { m:[[id, lato], ...], gid } (gid = gruppo salvato aperto, se c'è).
   ========================================================================= */
const faceKey = m => m[0] + ':' + m[1];
const sideKey = s => s === 'a' ? 'sa' : 'sb';

/* pareti che guardano dentro un pavimento: campiono la faccia del muro poco dentro la stanza */
function floorFaces(f){
  const out = [];
  st.plan.walls.forEach(w => {
    const h = isH(w), t = wallT(w), c = h ? w.y1 : w.x1, lo = h ? w.x1 : w.y1, hi = h ? w.x2 : w.y2, L = hi - lo;
    const N = Math.max(1, Math.ceil(L / 2));
    ['a','b'].forEach(s => {
      const off = c + (s === 'a' ? -1 : 1) * (t/2 + 1.5);
      let n = 0;
      for (let i = 0; i < N; i++){
        const v = lo + L * (i + .5) / N;
        if (pointInPoly(h ? v : off, h ? off : v, f.pts)) n++;
      }
      /* conta solo se la stanza ne tocca un bel pezzo: i muri che arrivano di testa da fuori non entrano */
      if (n * L / N >= Math.min(12, L * .6)) out.push([w.id, s]);
    });
  });
  return out;
}
/* stanze per nome (i pavimenti con lo stesso nome, es. i pezzi del disimpegno, sono una stanza sola),
   più le facciate esterne: i lati dei muri esterni che non guardano in nessuna stanza */
function roomSets(){
  const rooms = [], byName = {}, inside = new Set();
  st.plan.floors.forEach(f => {
    const name = (f.name || '').trim() || 'Stanza';
    const m = floorFaces(f);
    m.forEach(x => inside.add(faceKey(x)));
    let r = byName[name];
    if (!r){ r = byName[name] = { name:name, m:[] }; rooms.push(r); }
    m.forEach(x => { if (!r.m.some(y => faceKey(y) === faceKey(x))) r.m.push(x); });
  });
  const ext = [];
  st.plan.walls.forEach(w => { if (w.k === 'e') ['a','b'].forEach(s => { if (!inside.has(w.id + ':' + s)) ext.push([w.id, s]); }); });
  const out = rooms.filter(r => r.m.length);
  if (ext.length) out.push({ name:'Facciate esterne', m:ext, ext:true });
  return out;
}
const sameSet = (a, b) => a.length === b.length && a.every(x => b.some(y => faceKey(y) === faceKey(x)));
const liveFaces = m => m.filter(x => byId(st.plan.walls, x[0]));

/* apre lo strumento con delle pareti già scelte */
function editFaces(m, gid){
  setTool('groups');
  st.wset = { m:m.map(x => [x[0], x[1]]), gid:gid || null };
  st.overlayDirty = true; refreshProps();
}
/* tocco sulla pianta con lo strumento Gruppi: una parete si aggiunge o si toglie, dentro una stanza si prendono tutte le sue */
function pickFaces(p){
  const ws = st.wset; if (!ws) return;
  const hw = hitTestWall(p[0], p[1]);
  if (hw){
    const w = byId(st.plan.walls, hw.id), h = isH(w);
    const s = (h ? p[1] < w.y1 : p[0] < w.x1) ? 'a' : 'b', k = w.id + ':' + s;
    const i = ws.m.findIndex(x => faceKey(x) === k);
    if (i >= 0) ws.m.splice(i, 1); else ws.m.push([w.id, s]);
  } else {
    let fb = null, fa = Infinity;
    st.plan.floors.forEach(f => { if (pointInPoly(p[0], p[1], f.pts)){ const a = Math.abs(polyArea(f.pts)); if (a < fa){ fa = a; fb = f; } } });
    if (!fb){ flash('Tocca una parete o l’interno di una stanza.'); return; }
    const name = (fb.name || '').trim() || 'Stanza', room = roomSets().find(r => r.name === name);
    const m = room ? room.m : floorFaces(fb);
    const all = m.every(x => ws.m.some(y => faceKey(y) === faceKey(x)));
    if (all) ws.m = ws.m.filter(y => !m.some(x => faceKey(x) === faceKey(y)));
    else m.forEach(x => { if (!ws.m.some(y => faceKey(y) === faceKey(x))) ws.m.push([x[0], x[1]]); });
    flash((all ? 'Tolte le pareti di ' : 'Aggiunte le pareti di ') + name + '.', 1800);
  }
  st.overlayDirty = true; refreshProps();
}

/* finitura di un lato: quella propria se c'è, altrimenti quella di tutto il muro */
function faceFin(m){ const w = byId(st.plan.walls, m[0]); return w ? (w[sideKey(m[1])] || { col:w.col, tx:w.tx }) : {}; }
const MIX = '#mixed';
function common(m, k){
  const vs = m.map(x => faceFin(x)[k]);
  return vs.every(v => v === vs[0]) ? vs[0] : MIX;
}
function setFaces(m, k, v){
  mutate(() => m.forEach(x => {
    const w = byId(st.plan.walls, x[0]); if (!w) return;
    const key = sideKey(x[1]);
    if (!w[key]) w[key] = { col:w.col, tx:w.tx };
    w[key][k] = v || undefined;
  }));
}

/* ---------- i tratti di un muro che passa da un ambiente all'altro ---------- */
const nomeLato = f => f ? nomeDi(f) || 'Stanza' : 'fuori';
/* i lati in cui i tratti danno su ambienti diversi */
const latiDiversi = l => ['a','b'].filter(s => l.some(t => !stesso(t[s], l[0][s])));
/** nella scheda di un muro: scegliere un tratto lo rende un muro a sé, e da lì si modifica solo quello */
function trattiCard(w, add){
  const l = tratti(st.plan, w), divisi = fila(st.plan, w).length > 1; if (l.length < 2) return;
  const lati = latiDiversi(l), nome = t => (lati.length ? lati : ['a']).map(s => nomeLato(t[s])).filter((n, i, q) => q.indexOf(n) === i).join(' / ');
  const intero = l.filter(t => t.id === w.id).length > 1;
  add(section('Tratti del muro'));
  add(note(intero ? 'Questo muro passa da un ambiente all’altro. Scegli il tratto da modificare: gli altri restano come sono.' : 'Stai modificando solo il tratto acceso. Tocca un altro tratto per passare a quello.'));
  const riga = chipRow(l.map(t => ({ label:nome(t), n:fmtLen(t.hi - t.lo), on:t.id === w.id && !intero, title:'Modifica solo questo tratto',
    fn:() => { let n = null; mutate(() => { n = isola(st.plan, t); }); if (!n) return;
      const s = lati.length === 1 ? lati[0] : st.finishSide; setSel({ type:'wall', id:n.id }); st.finishSide = s; st.overlayDirty = true; refreshProps(); } })));
  riga.classList.add('tratti'); add(riga);
  if (divisi){ const a = el('div','acts gacts');
    a.appendChild(btn('Riunisci in un muro solo', () => { mutate(() => riunisci(st.plan, w)); flash('Di nuovo un muro solo, con i colori del tratto che avevi scelto.', 3200); })); add(a); }
}
/** la finitura più usata dalle altre pareti dell'ambiente davanti a un lato del muro, con il nome dell'ambiente */
function finituraStanza(w, s){
  const l = trattiMuro(st.plan, w); if (l.length > 1 && latiDiversi(l).includes(s)) return null;
  const f = l[0][s]; if (!f) return null;
  const conta = new Map(), pulita = o => JSON.stringify(['col','tx','h','tcol'].map(k => o[k] || null));
  st.plan.floors.filter(q => stesso(q, f)).flatMap(floorFaces).forEach(m => {
    if (faceKey(m) === w.id + ':' + s) return;
    const v = byId(st.plan.walls, m[0]), k = pulita(faceFin(m)); conta.set(k, (conta.get(k) || 0) + (isH(v) ? v.x2 - v.x1 : v.y2 - v.y1));
  });
  const piu = [...conta].sort((a, b) => b[1] - a[1])[0];
  if (!piu || piu[0] === pulita(faceFin([w.id, s]))) return null;
  const [col, tx, h, tcol] = JSON.parse(piu[0]).map(v => v || undefined);
  return { nome:nomeLato(f), fin:{ col, tx, h, tcol } };
}
/** «come le altre pareti della stanza», per il lato scelto */
function comeLaStanza(w, add){
  if (st.finishSide === 'both') return;
  const s = st.finishSide, r = finituraStanza(w, s); if (!r) return;
  const a = el('div','acts gacts');
  a.appendChild(btn('Come le altre pareti: ' + r.nome, () => mutate(() => { w[sideKey(s)] = r.fin; }), 'primary')); add(a);
}
/* pareti scelte che continuano in un altro ambiente: colorandole si colorerebbe anche là */
const sconfinano = m => m.filter(x => { const w = byId(st.plan.walls, x[0]); return !!w && latiDiversi(trattiMuro(st.plan, w)).includes(x[1]); });

function groupName(m){
  const r = roomSets().find(q => sameSet(q.m, m));
  if (r) return r.name;
  let i = (st.plan.groups || []).length + 1;
  while (st.plan.groups.some(g => g.name === 'Gruppo ' + i)) i++;
  return 'Gruppo ' + i;
}
function chipRow(items){
  const row = el('div','gchips');
  items.forEach(it => {
    const b = el('button','chip', it.label); b.type = 'button';
    b.appendChild(el('small', null, ' ' + it.n));
    b.setAttribute('aria-pressed', String(!!it.on)); b.title = it.title || '';
    b.addEventListener('click', it.fn); row.appendChild(b);
  });
  return row;
}

/* scheda dello strumento Gruppi */
function buildGroupPanel(){
  const ws = st.wset; if (!ws) return;
  ws.m = liveFaces(ws.m);
  if (ws.gid && !byId(st.plan.groups, ws.gid)) ws.gid = null;
  const g = ws.gid ? byId(st.plan.groups, ws.gid) : null, n = ws.m.length, add = x => propsEl.appendChild(x);
  $('stitle').textContent = g ? 'Gruppo: ' + g.name : n ? n + (n === 1 ? ' parete scelta' : ' pareti scelte') : 'Pareti insieme';

  add(section('Stanze'));
  add(chipRow(roomSets().map(r => ({ label:r.name, n:r.m.length, on:!g && n && sameSet(r.m, ws.m),
    title:r.ext ? 'Il lato esterno dei muri di facciata' : 'Tutte le pareti interne di ' + r.name,
    fn:() => { ws.m = r.m.map(x => [x[0], x[1]]); ws.gid = null; st.overlayDirty = true; refreshProps(); } }))));
  add(section('Gruppi salvati'));
  if (st.plan.groups.length) add(chipRow(st.plan.groups.map(q => ({ label:q.name, n:liveFaces(q.m).length, on:q === g,
    fn:() => { ws.m = liveFaces(q.m).map(x => [x[0], x[1]]); ws.gid = q.id; st.overlayDirty = true; refreshProps(); } }))));
  else add(note('Nessun gruppo ancora: scegli delle pareti e premi «Salva come gruppo».'));

  const acts = el('div','acts gacts');
  if (g){
    add(fld('Nome del gruppo', txtIn(g.name, v => mutate(() => { g.name = v || g.name; }))));
    if (!sameSet(liveFaces(g.m), ws.m)) acts.append(btn('Aggiorna il gruppo', () => mutate(() => { g.m = ws.m.map(x => [x[0], x[1]]); })));
    acts.append(btn('Elimina il gruppo', () => { mutate(() => { st.plan.groups = st.plan.groups.filter(q => q !== g); }); ws.gid = null; refreshProps(); }, 'danger'));
  } else if (n){
    acts.append(btn('Salva come gruppo', () => {
      const id = uid(), name = groupName(ws.m);
      mutate(() => { st.plan.groups.push({ id:id, name:name, m:ws.m.map(x => [x[0], x[1]]) }); });
      ws.gid = id; refreshProps(); flash('Gruppo «' + name + '» salvato: lo ritrovi qui, e nella scheda di ogni sua parete.', 3200);
    }));
  }
  if (n) acts.append(btn('Svuota', () => { ws.m = []; ws.gid = null; st.overlayDirty = true; refreshProps(); }));
  if (acts.childNodes.length) add(acts);

  const stanza = !g && n ? roomSets().find(r => !r.ext && sameSet(r.m, ws.m)) : null, oltre = stanza ? sconfinano(ws.m) : [];
  if (oltre.length){
    add(note((oltre.length === 1 ? 'Una di queste pareti continua' : oltre.length + ' di queste pareti continuano') + ' oltre la stanza: cambierebbe colore anche là.'));
    const a = el('div','acts gacts');
    a.appendChild(btn('Prendi solo il tratto nella stanza', () => {
      mutate(() => oltre.forEach(x => { const w = byId(st.plan.walls, x[0]); trattiMuro(st.plan, w).reverse().forEach(t => isola(st.plan, t)); }));
      const r = roomSets().find(q => q.name === stanza.name); if (r) ws.m = r.m.map(x => [x[0], x[1]]);
      st.overlayDirty = true; refreshProps();
    }, 'primary')); add(a);
  }

  if (!n){
    add(note('Tocca una parete per sceglierla (conta il lato dove tocchi) o l’interno di una stanza per prenderne tutte le pareti. Poi cambi colore e texture a tutte insieme.'));
    return;
  }
  /* finiture di tutte le pareti scelte */
  const col = common(ws.m, 'col'), tx = common(ws.m, 'tx'), hh = common(ws.m, 'h'), tcol = common(ws.m, 'tcol');
  const mixed = [col, tx, hh, tcol].some(v => v === MIX);
  add(section('Colore'));
  add(colorRow(col, v => setFaces(ws.m, 'col', v), true));
  add(section('Texture'));
  add(tileRow(Object.keys(TEXDEF).map(k => ({ id:k, label:TEXDEF[k].name, thumb:'t:' + k })), tx, v => setFaces(ws.m, 'tx', v), true));
  add(section('Altezza del rivestimento'));
  add(fld('Altezza (m, 0 = tutta)', numIn(hh === MIX ? 0 : (hh || 0), .05, 0, v => setFaces(ws.m, 'h', v > 0 ? clamp(v, .1, 4) : undefined))));
  if (hh && hh !== MIX){
    add(section('Colore sopra la fascia'));
    add(colorRow(tcol, v => setFaces(ws.m, 'tcol', v), true));
  }
  if (mixed) add(note('Le pareti scelte adesso non sono tutte uguali: quello che scegli qui lo diventano.'));
  add(note('Tocca altre pareti per aggiungerle o toglierle. Per cambiarne una sola usa «Scegli e sposta»: le altre restano come sono, anche se sono nello stesso gruppo.'));
}

/* nella scheda di un muro: scorciatoie per cambiare insieme le pareti della stanza o del gruppo di cui fa parte */
function wallGroupLinks(w, add){
  const rooms = roomSets(), links = [];
  ['a','b'].forEach(s => {
    const k = w.id + ':' + s;
    rooms.forEach(r => { if (r.m.some(x => faceKey(x) === k) && !links.some(l => l.r === r)) links.push({ r:r, s:s }); });
  });
  const groups = st.plan.groups.filter(g => g.m.some(x => x[0] === w.id));
  add(section('Cambia insieme ad altre pareti'));
  const row = el('div','acts gacts');
  row.appendChild(btn('Scegli più pareti', () => editFaces(st.finishSide === 'both' ? [[w.id,'a'],[w.id,'b']] : [[w.id, st.finishSide]], null)));
  links.forEach(l => row.appendChild(btn(l.r.ext ? 'Tutte le facciate' : 'Tutta la stanza: ' + l.r.name, () => editFaces(l.r.m, null))));
  groups.forEach(g => row.appendChild(btn('Gruppo: ' + g.name, () => editFaces(liveFaces(g.m), g.id))));
  add(row);
}

export { buildGroupPanel, comeLaStanza, pickFaces, trattiCard, wallGroupLinks };
