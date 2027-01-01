// Più mobili candidati per lo stesso posto (alternative.js) e budget di una stanza: formato, scambio e unione di due dispositivi.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect } from 'vitest';
import { contenuto, mergePlans, normalize, planToJson, sconosciuto } from '../src/model.js';
import { alternative, cidDi, componi, conAlternativa, famiglia } from '../src/alternative.js';

const copia = o => JSON.parse(JSON.stringify(o));
const vera = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8'));
/* la casa vera può avere già le sue alternative: qui si parte da una che non ne ha */
[vera, ...vera.variants].forEach(v => (v.furniture || []).forEach(f => { delete f.alt; delete f.cid; }));
const p0 = normalize(vera), id = p0.furniture.find(f => f.type === 'divano').id;
const arr = p => p.furniture.find(f => f.id === id), una = (p, c) => alternative(arr(p)).find(a => a.id === c);
Object.assign(arr(p0), { pr:900, alt:[{ id:'m1', type:'divanoang', w:2.6, d:1.6, h:.85, pr:1500, nome:'Kivik' }, { id:'m2', type:'divano', w:2.1, d:.95, h:.8 }] });
const base = normalize(p0);
const due = (fA, fB, ctl) => { const a = copia(base), b = copia(base); fA(a); fB(b); const A = normalize(a), B = normalize(b); ctl(mergePlans(base, A, B)); ctl(mergePlans(base, B, A)); };
const monta = (p, c) => componi(arr(p), alternative(arr(p)), c);

describe('alternative per lo stesso posto', () => {
  test('una piantina senza alternative non cambia di un byte', () => { expect(planToJson(normalize(JSON.parse(planToJson(normalize(vera)))))).toBe(planToJson(normalize(vera))); expect(planToJson(normalize(vera))).not.toMatch(/"alt"|"cid"/); });
  test('si salvano, si rileggono e l’app le conosce', () => {
    const j = JSON.parse(planToJson(base)), q = normalize(j);
    expect(sconosciuto(j)).toBe(''); expect(contenuto(q)).toBe(contenuto(base)); expect(alternative(arr(q)).map(a => a.id)).toEqual(['0', 'm1', 'm2']);
  });
  test('un campo o un tipo che non si conosce dentro un’alternativa ferma il salvataggio', () => {
    const a = JSON.parse(planToJson(base)), b = copia(a); arr(a).alt[0].boh = 1; arr(b).alt[0].type = 'astronave';
    expect(sconosciuto(a)).toMatch(/boh/); expect(sconosciuto(b)).toMatch(/astronave/);
  });
  test('scambiare e tornare indietro ridà lo stesso arredo, e non sposta il posto', () => {
    const q = copia(base), f = arr(q), prima = contenuto(normalize(q)), x = f.x;
    monta(q, 'm1'); expect([f.type, f.nome, f.pr, f.x, cidDi(f)]).toEqual(['divanoang', 'Kivik', 1500, x, 'm1']); expect(una(q, '0').pr).toBe(900);
    monta(q, '0'); expect(contenuto(normalize(q))).toBe(prima);
    const solo = JSON.stringify(f); conAlternativa(f, 'm2'); expect(JSON.stringify(f)).toBe(solo);
  });
  test('uno scambia il mobile, l’altro scrive il prezzo di quello di prima: il prezzo resta al suo', () => {
    due(p => monta(p, 'm1'), p => { arr(p).pr = 750; }, u => { expect(cidDi(arr(u))).toBe('m1'); expect(una(u, 'm1').pr).toBe(1500); expect(una(u, '0').pr).toBe(750); });
  });
  test('due alternative aggiunte da due dispositivi restano tutte e due', () => {
    const piu = n => p => arr(p).alt.push({ id:n, type:'divano', w:2, d:.9, h:.8 });
    due(piu('n1'), piu('n2'), u => expect(alternative(arr(u)).map(a => a.id)).toEqual(['0', 'm1', 'm2', 'n1', 'n2']));
  });
  test('uno sposta il mobile, l’altro sceglie un’alternativa', () => {
    due(p => { arr(p).x += 25; }, p => monta(p, 'm2'), u => { expect(arr(u).x).toBe(arr(base).x + 25); expect(cidDi(arr(u))).toBe('m2'); });
  });
  test('tolta quella montata dall’altro, ne resta una valida', () => {
    due(p => { arr(p).alt = arr(p).alt.filter(a => a.id !== 'm1'); }, p => monta(p, 'm1'), u => expect(alternative(arr(u)).some(a => a.id === cidDi(arr(u)))).toBe(true));
  });
  test('i pezzi con le stesse alternative si riconoscono anche dopo lo scambio', () => {
    const q = copia(base), f = arr(q); q.furniture.push({ ...copia(f), id:'gemello' }); expect(famiglia(q.furniture, f).length).toBe(2);
    q.furniture.forEach(o => { if (o.alt) componi(o, alternative(o), 'm1'); }); expect(famiglia(q.furniture, f).length).toBe(2);
  });
});
test('il budget di una stanza si salva e si unisce al nome cambiato altrove', () => {
  due(p => { p.floors[0].bud = 2500; }, p => { p.floors[0].name = 'Salone'; }, u => { expect(u.floors[0].bud).toBe(2500); expect(u.floors[0].name).toBe('Salone'); });
});
