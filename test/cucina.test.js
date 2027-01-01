// Finiture della cucina: materiale e colore di ante, piano e lavello.
import * as THREE from 'three';
import { describe, test, expect } from 'vitest';
import { FURN, furnOptions, moduliDiSerie, separateFaces } from '../src/furniture.js';
import { copiaFinitura, descriviFiniture, metti } from '../src/cucina.js';
import { mergePlans, normalize, sconosciuto } from '../src/model.js';

const casa = furniture => ({ walls:[{ id:'m', x1:0, y1:0, x2:100, y2:0 }], furniture });
const base = (o = {}) => ({ id:'b', type:'cucina', x:10, y:10, rot:0, w:2.4, d:.6, h:.9, ...o });
const disegna = f => { const d = FURN[f.type], g = new THREE.Group(); d.draw(g, f.w || d.w, f.d || d.d, f.h || d.h, f.col || d.c, f.col2 || d.c2, furnOptions(f)); separateFaces(g); return g; };
const di = Object.keys(FURN).filter(k => FURN[k].fin);

describe('finiture della cucina', () => {
  test('ogni materiale di ogni mobile si disegna, senza numeri rotti', () => {
    expect(di.length).toBeGreaterThan(7);
    for (const type of di) for (const [k, o] of Object.entries(FURN[type].opts)) for (const [v] of o.v){
      const g = disegna({ type, o:{ [k]:v }, col3:'#aa3322' }); let n = 0;
      g.traverse(m => { if (!m.isMesh) return; n++; expect(m.material.isMaterial, type + ' ' + k + ' ' + v).toBe(true);
        for (const q of ['position', 'uv']) expect(Array.from(m.geometry.attributes[q].array).every(Number.isFinite), type + ' ' + k + ' ' + v + ' ' + q).toBe(true); });
      expect(n).toBeGreaterThan(3);
    }
  });
  test('si salvano e si rileggono; quelle di sempre non si scrivono', () => {
    const p = normalize(casa([base({ col3:'#112233', o:{ ma:'noce', mp:'marmo', ml:'gra', man:'', rub:'nero' } })]));
    expect(p.furniture[0].o).toEqual({ ma:'noce', mp:'marmo', ml:'gra', rub:'nero' });
    expect(p.furniture[0].col3).toBe('#112233');
    expect(sconosciuto(p)).toBe('');
    expect(sconosciuto(casa([base({ o:{ mp:'diamante' } })]))).not.toBe('');
  });
  test('il colore del lavello resta solo a chi ha il lavello', () => {
    expect(normalize(casa([{ type:'pensile', x:1, y:1, col3:'#112233' }])).furniture[0].col3).toBeUndefined();
  });
  test('le ante si copiano su un pensile: materiale, maniglie e colore, non il piano', () => {
    const f = base({ col:'#2f6f8f', o:{ ma:'luc', mp:'marmo', man:'nera' } }), p = { type:'pensile' };
    copiaFinitura(f, FURN.cucina, p, FURN.pensile, 'ante');
    expect(p).toEqual({ type:'pensile', col:'#2f6f8f', o:{ ma:'luc', man:'nera' } });
    copiaFinitura(base(), FURN.cucina, p, FURN.pensile, 'ante');      /* tornando a quella di sempre non resta niente */
    expect(p.col).toBeUndefined(); expect(p.o).toBeUndefined();
  });
  test('il piano passa anche alla penisola in marmo, che lo tiene in un altro campo', () => {
    const f = base({ col2:'#112233', o:{ mp:'gra' } }), p = { type:'penisolamarmo' };
    copiaFinitura(f, FURN.cucina, p, FURN.penisolamarmo, 'piano');
    expect(p).toMatchObject({ col:'#112233', o:{ mp:'gra' } });
  });
  test('un pensile a giorno nasce in noce, e tornare alla tinta unita si salva', () => {
    const f = { type:'pensilegiorno', x:1, y:1 }; expect(descriviFiniture(f, FURN.pensilegiorno)).toBe('struttura noce');
    metti(f, FURN.pensilegiorno, 'ma', ''); expect(normalize(casa([f])).furniture[0].o).toEqual({ ma:'' });
  });
  test('con la gola niente maniglie, e un fronte più basso', () => {
    const n = man => { let k = 0; disegna(base({ o:man ? { man } : undefined })).traverse(m => { if (m.isMesh) k++; }); return k; };
    expect(n('gola')).toBe(n('')); expect(n('no')).toBeLessThan(n(''));
  });
  test('le altre opzioni restano quando si cambia un materiale', () => {
    const f = base({ o:{ lav:'2' } }); metti(f, FURN.cucina, 'ma', 'noce'); expect(f.o).toEqual({ lav:'2', ma:'noce' });
    metti(f, FURN.cucina, 'ma', ''); expect(f.o).toEqual({ lav:'2' });
  });
  test('un dispositivo cambia il colore del lavello e un altro sposta la base: restano tutti e due', () => {
    const b = normalize(casa([base()])), m = normalize(casa([base({ col3:'#112233' })])), u = normalize(casa([base({ x:40 })]));
    [m, u].forEach(p => { p.variants[0].id = b.variants[0].id; p.active = b.active; });
    expect(mergePlans(b, m, u).furniture[0]).toMatchObject({ x:40, col3:'#112233' });
  });
  test('la descrizione per il negozio dice i materiali', () => {
    expect(descriviFiniture(base({ o:{ ma:'noce', mp:'marmo', lav:'0' } }), FURN.cucina)).toBe('ante noce, piano marmo bianco');
    expect(descriviFiniture(base({ col:'#ffffff', o:{ ma:'luc', ml:'cer', mp:'nero' } }), FURN.cucina)).toMatch(/^ante lucido bianco, piano marmo nero, lavello ceramica /);
    expect(descriviFiniture({ type:'divano' }, FURN.divano)).toBe('');
  });
  test('con i moduli di serie lavello, lavastoviglie e fuochi non si accavallano, e i fuochi stanno sotto la cappa', () => {
    const o = { lav:'2', lst:'2', cot:'ind' };
    for (const [W, cappa] of [[3.4, -.9], [3.4, .9], [3, -.9], [4.2, undefined], [2.4, undefined]]){
      const M = moduliDiSerie(W, { ...o, cappa }), d = t => M.find(m => m.t === t);
      expect(M.reduce((s, m) => s + m.w, 0)).toBeCloseTo(W); expect([d('lst').w, d('lav').w, d('cot').w]).toEqual([.6, .9, .6]); if (cappa) expect(d('cot').x).toBeCloseTo(cappa);
      M.slice(1).forEach((m, i) => expect(m.x - m.w/2).toBeCloseTo(M[i].x + M[i].w/2)); expect(M[0].x - M[0].w/2).toBeCloseTo(-W/2);
    }
    expect(moduliDiSerie(1.8, o)).toBeNull();      /* non ci stanno: moduli uguali */
  });
  test('il lavello a filo non sporge dal piano', () => {
    const alto = mon => { let y = 0; disegna({ type:'baselavello', col2:'#ffffff', o:{ man:'no', mon, ml:'gra' }, col3:'#f6f5f1' }).traverse(m => { if (m.isMesh && m.material.color.getHexString() === 'f6f5f1') y = Math.max(y, new THREE.Box3().setFromObject(m).max.y); }); return y; };
    expect(alto('filo')).toBeLessThanOrEqual(.9); expect(alto('')).toBeGreaterThan(.9);
    expect(descriviFiniture(base({ o:{ lav:'2', ml:'gra', mon:'filo' }, col3:'#ffffff' }), FURN.cucina)).toMatch(/lavello fragranite bianco a filo del piano$/);
  });
});
