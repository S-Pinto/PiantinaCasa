// Ci sta? (spazio.js) Porte dentro il muro, muri che non le lasciano fuori, arredi che si toccano. E le misure delle pareti.
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { st } from '../src/core.js';
import { normalize } from '../src/model.js';
import { nomeStanza, roomWalls } from '../src/stanze.js';
import { corsaMuro, dilloScontri, limitiMuro, postoApertura, scontri, trattoDi } from '../src/spazio.js';

const vera = () => normalize(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8')));
const porta = (id, p, w = 20) => ({ id, p, w, t:'door', s:1 });

describe('porte nel muro', () => {
  const w = { id:'w', x1:0, y1:0, x2:100, y2:0, k:'i', ops:[porta('a', 20), porta('b', 60)] }, [a, b] = w.ops;
  test('trascinata su un’altra si ferma accanto, e più in là la scavalca', () => {
    expect(postoApertura(w, a, 20, 45)).toBe(40); expect(postoApertura(w, a, 20, 75)).toBe(80); expect(postoApertura(w, a, 20, -30)).toBe(10);
    expect(postoApertura(w, a, 60, 20)).toBe(null);
  });
  test('allargandola arriva fino alla vicina', () => { expect(trattoDi(w, a)).toEqual([0, 50]); expect(trattoDi(w, b)).toEqual([30, 100]); });
  test('il muro si accorcia fino alle porte, non oltre', () => { expect(limitiMuro(w)).toEqual([10, 70]); });
  test('spostando un muro, quello collegato non si accorcia oltre la sua porta', () => {
    const plan = { walls:[w] };
    expect(corsaMuro(plan, [{ id:'w', key:'x2', orig:100 }])).toEqual([-30, Infinity]);
    expect(corsaMuro(plan, [{ id:'w', key:'x1', orig:0 }])).toEqual([-Infinity, 10]);
    expect(corsaMuro(plan, [])).toEqual([-Infinity, Infinity]);
  });
});

describe('arredi che non ci stanno', () => {
  const casa = normalize({ walls:[{ id:'n', x1:0, y1:0, x2:200, y2:0, k:'i', ops:[porta('p', 150, 24)] }], floors:[{ id:'f', name:'Sala', pts:[[0, 0], [200, 0], [200, 200], [0, 200]] }],
    furniture:[{ id:'d', type:'divano', x:60, y:100, rot:0, w:2, d:.9, h:.8 }] });
  const con = (type, x, y, piu) => scontri(casa, Object.assign({ id:'x', type, x, y, rot:0, w:1, d:.6, h:.8 }, piu));
  test('nel muro, fuori casa, sopra un altro arredo', () => {
    expect(con('madia', 60, 9.5)).toEqual([]); expect(con('madia', 60, 5)).toMatchObject([{ tipo:'muro', cm:18 }]);
    expect(con('madia', 60, 300)).toMatchObject([{ tipo:'fuori' }]); expect(con('madia', 60, 95)[0]).toMatchObject({ tipo:'arredo' });
    expect(dilloScontri(con('madia', 60, 5))).toBe('entra nel muro per 18 cm');
  });
  test('un tappeto sotto, una sedia o un quadro appeso sopra non danno fastidio', () => {
    expect(con('tappeto', 60, 100, { h:.02 })).toEqual([]); expect(con('sedia', 60, 100)).toEqual([]); expect(con('quadri', 60, 100, { d:.03 })).toEqual([]);
  });
});

describe('misure e nomi della casa vera', () => {
  beforeAll(() => { st.plan = vera(); });
  test('dove il muro si interrompe non è muro, e non si pittura', () => {
    const rw = roomWalls(st.plan.floors.find(f => f.name === 'Soggiorno')), b = rw.walls.find(w => w.vuoto > 1);
    expect(b.len).toBeCloseTo(5.88, 1); expect(b.vuoto).toBeCloseTo(2.2, 1); expect(b.muro + b.vuoto).toBeCloseTo(b.len, 5);
    expect(rw.paint).toBeGreaterThan(50); expect(rw.paint).toBeLessThan(62);
  });
  test('le tre camere hanno tre nomi, le abbreviazioni diventano parole', () => {
    const nomi = st.plan.labels.filter(l => !l.g).map(l => nomeStanza(l, st.plan.floors.find(f => l.x >= Math.min(...f.pts.map(p => p[0])) && l.x <= Math.max(...f.pts.map(p => p[0])) && l.y >= Math.min(...f.pts.map(p => p[1])) && l.y <= Math.max(...f.pts.map(p => p[1])))));
    expect(nomi).toEqual(expect.arrayContaining(['Camera 1', 'Camera 2', 'Camera 3', 'Ripostiglio', 'Soggiorno'])); expect(nomi).not.toContain('Letto');
  });
});
