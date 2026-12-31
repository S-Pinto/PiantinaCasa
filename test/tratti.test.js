// I tratti di un muro (tratti.js): dove cambia ambiente, divisione, riunione, versioni e gruppi che restano giusti.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect } from 'vitest';
import { contenuto, normalize, sconosciuto, planToJson, wallJoin, wallRenderEnds } from '../src/model.js';
import { chiudiScalini, dividi, fila, isola, pareti, riunisci, tratti, trattiMuro } from '../src/tratti.js';

const casa = () => normalize(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8')));
/* un muro verticale dal corridoio (sopra) al balcone (sotto), con il muro della facciata che ci arriva da sinistra */
const piccola = () => normalize({
  walls:[{ id:'m', x1:100, y1:0, x2:100, y2:200, k:'e', sa:{ tx:'mosaico', h:1.1 }, ops:[{ id:'p', p:30, w:20, t:'door' }, { id:'q', p:150, w:20, t:'win', fn:'noce', col:'#112233' }] },
    { id:'f', x1:0, y1:80, x2:100, y2:80, k:'e' }],
  floors:[{ id:'c', name:'Corridoio', pts:[[0, 0], [100, 0], [100, 80], [0, 80]] }, { id:'b', name:'Balcone', pts:[[0, 80], [100, 80], [100, 200], [0, 200]] },
    { id:'s', name:'Camera', pts:[[100, 0], [200, 0], [200, 200], [100, 200]] }],
  groups:[{ id:'g', name:'G', m:[['m', 'a']] }],
  variants:[{ id:'v1', name:'Uno' }, { id:'v2', name:'Due', furniture:[], fin:{ walls:{ m:{ col:'#ff0000', dc:{ q:'#00ff00' } }, f:{} }, ops:{ 'm/q':{ fn:'rovere' } } } }], active:'v1' });
const muro = (p, id) => p.walls.find(w => w.id === id);

describe('tratti di un muro', () => {
  test('si dividono dove cambia l’ambiente', () => {
    const p = piccola(), l = tratti(p, muro(p, 'm'));
    expect(l.map(t => [t.lo, t.hi, t.a.name, t.b.name])).toEqual([[0, 80, 'Corridoio', 'Camera'], [80, 200, 'Balcone', 'Camera']]);
    expect(tratti(p, muro(p, 'f'))).toHaveLength(1);
  });
  test('non si taglia una porta', () => {
    const p = piccola(), m = muro(p, 'm'); m.ops[0].p = 80;
    expect(tratti(p, m)).toHaveLength(1); expect(dividi(p, m, 80)).toBeNull();
  });
  test('divisi, ognuno ha le sue aperture e finiture, in ogni versione, e il formato resta lo stesso', () => {
    const p = piccola(), n = isola(p, tratti(p, muro(p, 'm'))[1]), m = muro(p, 'm');
    expect([m.y1, m.y2, n.y1, n.y2]).toEqual([0, 80, 80, 200]);
    expect(m.ops.map(o => o.id)).toEqual(['p']); expect(n.ops.map(o => o.id)).toEqual(['q']);
    const due = p.variants[1].fin;
    expect(due.walls[n.id].col).toBe('#ff0000'); expect(due.walls[n.id].dc).toEqual({ q:'#00ff00' }); expect(due.walls.m.dc).toBeUndefined();
    expect(due.ops[n.id + '/q']).toEqual({ fn:'rovere' }); expect(due.ops['m/q']).toBeUndefined();
    expect(p.groups[0].m).toEqual([['m', 'a'], [n.id, 'a']]);
    expect(sconosciuto(JSON.parse(planToJson(p)))).toBe(''); expect(contenuto(normalize(JSON.parse(planToJson(p))))).toBe(contenuto(p));
  });
  test('riuniti, tornano come prima', () => {
    const p = piccola(), prima = contenuto(p); isola(p, tratti(p, muro(p, 'm'))[1]);
    expect(fila(p, muro(p, 'm'))).toHaveLength(2);
    riunisci(p, muro(p, 'm')); expect(contenuto(normalize(p))).toBe(prima);
  });
  test('il muro che arriva dove è diviso non spunta dall’altra parte', () => {
    const p = piccola(), prima = wallRenderEnds(p.walls, muro(p, 'f')); isola(p, tratti(p, muro(p, 'm'))[1]);
    expect(wallJoin(p.walls, muro(p, 'f'), 1).tee).toBe(true); expect(wallRenderEnds(p.walls, muro(p, 'f'))).toEqual(prima);
  });
  test('spostato un tratto, lo scalino si chiude', () => {
    const p = piccola(), m = muro(p, 'm'), n = dividi(p, m, 120), quanti = p.walls.length;
    n.x1 = n.x2 = 110; chiudiScalini(p, n, [m], 100);
    expect(p.walls).toHaveLength(quanti + 1); expect(p.walls[quanti]).toMatchObject({ x1:100, x2:110, y1:120, y2:120, k:'e' });
    chiudiScalini(p, n, [m], 100); expect(p.walls).toHaveLength(quanti + 1);
  });
  test('nella casa vera: il muro fra corridoio e balcone', () => {
    const p = casa(), l = tratti(p, muro(p, 'i7pbn'));
    expect(l.map(t => t.a.name)).toEqual(['Disimpegno', 'Balcone']); expect(l[0].hi).toBe(muro(p, 'i6x8d').y1);
  });
});

describe('pareti da colorare', () => {
  test('ci sono anche parapetti e vetrate di un tratto solo, e un gruppo che li contiene li tiene', () => {
    const p = normalize({ walls:[{ id:'m', x1:0, y1:0, x2:0, y2:100, k:'e' }], floors:[], groups:[{ id:'stanza:c', name:'Cucina', m:[['m', 'b'], ['v', 'b'], ['via', 'a']] }],
      rails:[{ id:'v', kind:'glazed', pts:[[100, 0], [0, 0]] }, { id:'r', kind:'fence', pts:[[0, 100], [100, 100]] }, { id:'z', kind:'rail', pts:[[0, 0], [9, 0], [9, 9]] }] });
    expect(pareti(p).map(w => w.id)).toEqual(['m', 'v']);
    expect(pareti(p)[1]).toMatchObject({ x1:0, x2:100, y1:0, y2:0 });
    expect(p.groups[0].m).toEqual([['m', 'b'], ['v', 'b']]);
  });
});
