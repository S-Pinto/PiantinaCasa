// Unione campo per campo dei salvataggi di due dispositivi (model.js), e codici fissi delle aperture.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect } from 'vitest';
import { conVersione, contenuto, loadVariant, mergePlans, normalize, sconosciuto, storeActive } from '../src/model.js';
import { creaStoria } from '../src/storia.js';

const vera = () => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8'));
const copia = o => JSON.parse(JSON.stringify(o));
const base = normalize(vera());
/* applica due modifiche partendo dalla stessa piantina e le unisce, nei due ordini: chi salva per ultimo non deve contare */
function dueModi(fA, fB, ctl){
  const a = copia(base), b = copia(base); fA(a); fB(b);
  const A = normalize(a), B = normalize(b);
  ctl(mergePlans(base, A, B)); ctl(mergePlans(base, B, A));
}
const conPorte = base.walls.find(w => w.ops.length >= 1), muro = (p, id = conPorte.id) => p.walls.find(w => w.id === id);
const cambia = (p, id) => { storeActive(p); loadVariant(p, id); };
const altra = base.variants.find(v => v.id !== base.active).id;

describe('unione campo per campo', () => {
  const f = base.furniture[0], arr = p => p.furniture.find(o => o.id === f.id);
  test('spostamento da una parte, prezzo dall’altra: restano tutti e due', () => {
    dueModi(p => { arr(p).x += 20; }, p => { arr(p).pr = 500; }, u => { expect(arr(u).x).toBe(f.x + 20); expect(arr(u).pr).toBe(500); });
  });
  test('la posizione è una cosa sola: x di uno e y dell’altro non si mescolano', () => {
    const a = copia(base), b = copia(base); arr(a).x += 20; arr(b).y += 30;
    const u = arr(mergePlans(base, a, b)); expect([u.x, u.y]).toEqual([f.x + 20, f.y]);
  });
  test('i due lati di un muro sono due stanze diverse', () => {
    dueModi(p => { muro(p).sa = { col:'#112233' }; }, p => { muro(p).sb = { col:'#445566' }; },
      u => { expect(muro(u).sa.col).toBe('#112233'); expect(muro(u).sb.col).toBe('#445566'); });
  });
  test('una finestra aggiunta e la porta dello stesso muro allargata', () => {
    const id = conPorte.ops[0].id, w0 = conPorte.ops[0].w;
    dueModi(p => { muro(p).ops.unshift({ id:'nuova', p:muro(p).ops[0].p, w:10, t:'win', s:1 }); }, p => { muro(p).ops[0].w = w0 - 2; }, u => {
      expect(muro(u).ops.some(o => o.id === 'nuova')).toBe(true); expect(muro(u).ops.find(o => o.id === id).w).toBe(w0 - 2); });
  });
  test('il colore resta sulla sua porta anche se prima ne viene aggiunta un’altra', () => {
    const id = conPorte.ops[0].id;
    dueModi(p => { muro(p).ops.unshift({ id:'nuova', p:muro(p).ops[0].p, w:10, t:'door', s:1 }); }, p => { muro(p).ops[0].col = '#aa0000'; }, u => {
      expect(muro(u).ops.find(o => o.id === id).col).toBe('#aa0000'); expect(muro(u).ops.find(o => o.id === 'nuova').col).toBeUndefined(); });
  });
  test('eliminato da una parte e cambiato dall’altra: resta, chiunque salvi per ultimo', () => {
    dueModi(p => { p.furniture = p.furniture.filter(o => o.id !== f.id); }, p => { arr(p).pr = 90; }, u => expect(arr(u).pr).toBe(90));
  });
  test('una versione eliminata mentre l’altro ci lavora non va persa', () => {
    dueModi(p => { p.variants = p.variants.filter(v => v.id !== altra); },
      p => { p.variants.find(v => v.id === altra).furniture.push({ id:'n1', type:'divano', x:300, y:150 }); },
      u => expect(u.variants.find(v => v.id === altra).furniture.some(o => o.id === 'n1')).toBe(true));
  });
  test('cambiato il tipo di un mobile, le misure sono quelle del tipo nuovo', () => {
    dueModi(p => { Object.assign(arr(p), { type:'vasca', w:1.7, d:.7, h:.6, o:undefined }); }, p => { arr(p).pr = 10; },
      u => { expect(arr(u)).toMatchObject({ type:'vasca', w:1.7, d:.7, pr:10 }); });
  });
});

describe('contenuto: c’è davvero qualcosa da salvare?', () => {
  test('l’ordine dei campi e degli elementi non conta, un prezzo sì', () => {
    const a = copia(base), b = copia(base);
    a.furniture[0].pr = 5; a.furniture[0].col = '#112233'; b.furniture[0] = Object.assign({ pr:5, col:'#112233' }, b.furniture[0], { pr:5, col:'#112233' }); b.furniture.reverse();
    expect(contenuto(a)).toBe(contenuto(b)); expect(contenuto(a)).not.toBe(contenuto(base));
  });
  test('guardare un’altra versione non è una modifica, anche con un muro appena aggiunto', () => {
    const p = copia(base); p.walls.push({ id:'mm', x1:100, y1:100, x2:150, y2:100, k:'i', col:'#abcdef', ops:[] });
    const n = normalize(p), g = copia(n); base.variants.forEach(v => cambia(g, v.id)); cambia(g, altra);
    expect(contenuto(normalize(g))).toBe(contenuto(n)); expect(contenuto(conVersione(n, altra))).toBe(contenuto(n));
    expect(conVersione(n, altra).active).toBe(altra); expect(conVersione(n, 'non-esiste')).toBe(n);
  });
  test('ognuno guarda la sua versione e le modifiche si uniscono lo stesso', () => {
    const a = conVersione(copia(base), altra), b = copia(base);
    a.furniture[0].pr = 77; b.furniture[0].pr = 88;
    const u = mergePlans(base, a, b);
    expect(u.active).toBe(altra); expect(u.furniture[0].pr).toBe(77);
    expect(u.variants.find(v => v.id === base.active).furniture[0].pr).toBe(88);
  });
});

describe('aperture', () => {
  test('codici uguali su due dispositivi che aprono lo stesso file vecchio, e colori delle porte al loro posto', () => {
    const v = vera(), w = v.walls.find(q => (q.ops || []).length); w.ops.push({ p:w.ops[0].p, w:10, t:'door' }); w.ops.forEach(o => delete o.id);
    const x = v.variants.find(q => q.id !== v.active); x.fin.walls[w.id] = { dc:[null, '#aa0000'] };
    const a = normalize(copia(v)), b = normalize(copia(v)), ids = a.walls.find(q => q.id === w.id).ops.map(o => o.id);
    expect(new Set(ids).size).toBe(ids.length); expect(contenuto(a)).toBe(contenuto(b));
    expect(conVersione(a, x.id).walls.find(q => q.id === w.id).ops.map(o => o.col)).toEqual([undefined, '#aa0000'].concat(ids.slice(2).map(() => undefined)));
  });
  test('un muro accorciato tiene dentro le sue porte', () => {
    const n = normalize({ walls:[{ id:'w', x1:0, y1:0, x2:50, y2:0, ops:[{ p:80, w:24, t:'door' }] }, { id:'c', x1:0, y1:9, x2:20, y2:9, ops:[{ p:10, w:24, t:'door' }] }] });
    expect(n.walls[0].ops[0]).toMatchObject({ p:38, w:24 }); expect(n.walls[1].ops[0]).toMatchObject({ p:10, w:20 });
  });
  test('la piantina vera non cambia: porte e finestre restano dove sono', () => {
    const v = vera(); v.walls.forEach(w => (w.ops || []).forEach((o, i) => expect(muro(base, w.id).ops[i]).toMatchObject({ p:o.p, w:o.w, t:o.t })));
  });
});

test('valori che questa app non conosce fermano il salvataggio', () => {
  const con = fn => { const q = vera(); fn(q); return sconosciuto(q); }, v = q => q.variants.find(x => x.fin);
  expect(con(q => { q.walls[0].tx = 'velluto'; })).toContain('velluto');
  expect(con(q => { q.walls[0].sa = { tx:'velluto' }; })).toContain('velluto');
  expect(con(q => { q.walls.find(w => w.ops.length).ops[0].t = 'scorrevole'; })).toContain('scorrevole');
  expect(con(q => { q.rails[0].kind = 'siepe'; })).toContain('siepe');
  expect(con(q => { q.furniture[0].o = { motore:'x' }; })).toContain('motore');
  expect(con(q => { v(q).fin.floors[q.floors[0].id] = { m:'resina' }; })).toContain('resina');
});

test('annulla dopo un arrivo durante il gesto: se l’arrivo si registra a gesto finito resta la modifica dell’altro', () => {
  const s = creaStoria(), prima = copia(base), mia = copia(base); mia.furniture[0].x += 10;
  const loro = copia(base); loro.furniture.push({ id:'tel', type:'poltrona', x:120, y:200 });
  s.ricorda(JSON.stringify(prima)); s.arrivo(JSON.stringify(base), JSON.stringify(normalize(loro)));
  const p = s.annulla(JSON.stringify(mergePlans(base, mia, normalize(loro))));
  expect(p.furniture[0].x).toBe(base.furniture[0].x); expect(p.furniture.some(f => f.id === 'tel')).toBe(true);
});

describe('porte: cerniera, tipo e modello', () => {
  const con = o => ({ walls:[{ id:'w', x1:0, y1:0, x2:100, y2:0, k:'i', ops:[Object.assign({ id:'a', p:50, w:20, t:'door', s:1 }, o)] }], floors:[], furniture:[] });
  test('si conservano, e quelli sbagliati tornano a battente', () => {
    expect(normalize(con({ c:-1, m:'bin', st:'vet' })).walls[0].ops[0]).toMatchObject({ c:-1, m:'bin', st:'vet' });
    const o = normalize(con({ c:1, m:'boh', st:3 })).walls[0].ops[0]; expect([o.c, o.m, o.st]).toEqual([undefined, undefined, undefined]);
  });
  test('un tipo di porta di un’app più nuova non viene riscritto', () => { expect(sconosciuto(con({ m:'bin' }))).toBe(''); expect(sconosciuto(con({ m:'girevole' }))).toContain('girevole'); });
});

describe('aspetto di porte e finestre', () => {
  const w = conPorte, id = w.ops[0].id, ap = p => muro(p).ops.find(o => o.id === id);
  test('ogni versione ha il suo, e cambiare versione non lo perde', () => {
    const p = copia(base), qui = p.active; Object.assign(ap(p), { fn:'rovere', os:'tap', oa:40, mc:'nera' });
    let q = normalize(p); cambia(q, altra); expect(ap(q).fn).toBeUndefined(); expect(ap(q).os).toBeUndefined();
    ap(q).fn = 'noce'; q = normalize(copia(q)); cambia(q, qui); q = normalize(copia(q));
    expect(ap(q)).toMatchObject({ fn:'rovere', os:'tap', oa:40, mc:'nera' }); cambia(q, altra); expect(ap(q).fn).toBe('noce'); expect(sconosciuto(q)).toBe('');
  });
  test('legno da una parte e maniglia dall’altra: restano tutti e due; tolto vuol dire tolto', () => {
    dueModi(p => { ap(p).fn = 'rovere'; }, p => { ap(p).mc = 'nera'; }, u => { expect(ap(u).fn).toBe('rovere'); expect(ap(u).mc).toBe('nera'); });
    const b = copia(base); ap(b).fn = 'rovere'; const B = normalize(b), a = copia(B); delete ap(a).fn;
    expect(ap(mergePlans(B, normalize(a), B)).fn).toBeUndefined(); expect(ap(mergePlans(B, B, normalize(a))).fn).toBeUndefined();
  });
  test('altezze comuni a tutte le versioni e dentro i limiti; stili nuovi riconosciuti', () => {
    const p = copia(base); Object.assign(ap(p), { t:'win', h:9, z:2.8 }); const q = normalize(p); expect(ap(q).h).toBe(2.85); expect(ap(q).z).toBeCloseTo(2.55);
    cambia(q, altra); expect(ap(q).h).toBe(2.85);
    const r = copia(base); ap(r).fn = 'plutonio'; expect(sconosciuto(r)).toContain('plutonio');
    const s = copia(base); s.variants.find(v => v.fin).fin.ops = { 'a/b':{ blu:1 } }; expect(sconosciuto(s)).toContain('fin.ops');
  });
});
