// Ci sta? (spazio.js) Porte dentro il muro, muri che non le lasciano fuori, arredi che si toccano. E le misure delle pareti.
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { st } from '../src/core.js';
import { normalize } from '../src/model.js';
import { nomeDi, nomeStanza, roomWalls } from '../src/stanze.js';
import { corsaMuro, dilloScontri, ingombranti, limitiMuro, postoApertura, rientro, scontri, spazzata, trattoDi, urtiPorta } from '../src/spazio.js';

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

describe('porte e pilastri', () => {
  /* porta che si apre verso il basso della pianta (s -1), pilastro accanto al muro */
  const casa = normalize({ walls:[{ id:'n', x1:0, y1:100, x2:200, y2:100, k:'i', ops:[Object.assign(porta('p', 100, 22), { s:-1 })] }], columns:[{ id:'c', x0:20, x1:30, y0:110, y1:120 }],
    floors:[{ id:'f', name:'Sala', pts:[[0, 0], [200, 0], [200, 200], [0, 200]] }], furniture:[] });
  const con = (type, x, y, piu) => scontri(casa, Object.assign({ id:'x', type, x, y, rot:0, w:1, d:.6, h:.8 }, piu));
  test('davanti a una porta: conta l’anta da una parte, il passaggio dall’altra', () => {
    expect(con('madia', 100, 115)).toMatchObject([{ tipo:'porta', anta:true }]); expect(dilloScontri(con('madia', 100, 115))).toBe('non lascia aprire la porta');
    expect(con('madia', 100, 85)).toMatchObject([{ tipo:'porta', anta:false }]); expect(con('madia', 100, 75)).toEqual([]);
    expect(con('madia', 140, 112)).toEqual([]); expect(con('tappeto', 100, 115, { h:.02 })).toEqual([]);
  });
  test('dentro un pilastro', () => { expect(con('madia', 40, 115)).toMatchObject([{ tipo:'pilastro' }]); expect(con('madia', 44, 115)).toEqual([]); });
  test('attorno contano i mobili, non sedie e tappeti', () => {
    const plan = Object.assign({}, casa, { furniture:[{ id:'a', type:'madia', h:.8 }, { id:'b', type:'sedia', h:.9 }, { id:'c', type:'tappeto', h:.02 }, { id:'d', type:'quadri', h:.8 }] });
    expect(ingombranti(plan, { id:'x', type:'divano', h:.8 }).map(o => o.id)).toEqual(['a']);
  });
});

describe('misure e nomi della casa vera', () => {
  beforeAll(() => { st.plan = vera(); });
  test('dove il muro si interrompe non è muro, e non si pittura', () => {
    const rw = roomWalls(st.plan.floors.find(f => f.name === 'Soggiorno')), b = rw.walls.find(w => w.vuoto > 1);
    expect(b.len).toBeCloseTo(6.24, 1); expect(b.vuoto).toBeCloseTo(2.39, 1); expect(b.buchi).toHaveLength(1); expect(b.muro + b.vuoto).toBeCloseTo(b.len, 5);
    expect(rw.paint).toBeGreaterThan(50); expect(rw.paint).toBeLessThan(66);
  });
  test('le tre camere hanno tre nomi, le abbreviazioni diventano parole', () => {
    const nomi = st.plan.labels.filter(l => !l.g).map(l => nomeStanza(l, st.plan.floors.find(f => l.x >= Math.min(...f.pts.map(p => p[0])) && l.x <= Math.max(...f.pts.map(p => p[0])) && l.y >= Math.min(...f.pts.map(p => p[1])) && l.y <= Math.max(...f.pts.map(p => p[1])))));
    expect(nomi).toEqual(expect.arrayContaining(['Camera 1', 'Camera 2', 'Camera 3', 'Ripostiglio', 'Soggiorno'])); expect(nomi).not.toContain('Letto');
  });
  test('stanze con lo stesso nome prendono un numero; i pezzi di corridoio senza scritta il nome di quello vicino', () => {
    const nomi = st.plan.floors.map(nomeDi), quanti = n => nomi.filter(x => x === n).length;
    expect([quanti('Balcone 1'), quanti('Balcone 2'), quanti('Soggiorno'), quanti('Camera 1')]).toEqual([1, 1, 1, 1]);
    expect(quanti('Disimpegno 1') + quanti('Disimpegno 2')).toBe(4); expect(nomi).not.toContain('Disimpegno');
  });
});

describe('come si apre una porta', () => {
  /* muro orizzontale a y 100, porta da 88 cm al centro; s 1 si apre verso l'alto */
  const casa = (o, furniture = []) => normalize({ walls:[{ id:'n', x1:0, y1:100, x2:200, y2:100, k:'i', ops:[Object.assign(porta('p', 100, 22), o)] }], floors:[{ id:'f', name:'Sala', pts:[[0, 0], [200, 0], [200, 200], [0, 200]] }], furniture });
  const urti = (o, ...f) => { const p = casa(o, f); return urtiPorta(p, p.walls[0], p.walls[0].ops[0]); };
  const comodino = x => ({ id:'c', type:'comodino', x, y:82, rot:0, w:.4, d:.4, h:.5 });
  test('l’anta gira attorno alla sua cerniera', () => {
    const fine = o => { const p = casa(o), a = spazzata(p.walls[0], p.walls[0].ops[0])[0].arco; return a[a.length - 1].map(Math.round); };
    expect(fine({})).toEqual([90, 78]); expect(fine({ c:-1 })).toEqual([110, 78]); expect(fine({ s:-1 })).toEqual([90, 122]);
  });
  test('un mobile nell’angolo opposto alla cerniera non dà fastidio', () => {
    expect(urti({}, comodino(94))).toEqual(['«Comodino»']); expect(urti({}, comodino(114))).toEqual([]); expect(urti({ c:-1 }, comodino(106))).toEqual(['«Comodino»']);
    expect(urti({ s:-1 }, comodino(94))).toEqual([]); expect(urti({ m:'scorr' }, comodino(94))).toEqual([]);
  });
  test('scorrevole: serve abbastanza muro accanto', () => {
    const p = casa({ m:'scorr' }), w = p.walls[0]; expect(rientro(w, w.ops[0])).toBe(89); w.x1 = 80; expect(urtiPorta(p, w, w.ops[0])).toEqual(['la fine del muro']); w.ops[0].c = -1; expect(urtiPorta(p, w, w.ops[0])).toEqual([]);
  });
});

describe('elettrodomestici nel vano di una colonna', () => {
  const casa = h => normalize({ walls:[], floors:[{ id:'f', name:'Cucina', pts:[[0, 0], [200, 0], [200, 200], [0, 200]] }], furniture:[{ id:'k', type:'colonnapiccoli', x:100, y:100, rot:0, w:.9, d:.6, h:2.4 }, { id:'c', type:'caffe', x:100, y:100, rot:0, w:.26, d:.38, h }] });
  const urti = h => { const p = casa(h); return [scontri(p, p.furniture[0]), scontri(p, p.furniture[1])].map(l => l.length); };
  test('se ci stanno non danno fastidio alla colonna, se sono troppo alti sì', () => { expect(urti(.36)).toEqual([0, 0]); expect(urti(.8)).toEqual([1, 1]); });
});
