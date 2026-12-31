// Online si mandano solo le modifiche: plan.json più modifiche.json devono ridare sempre la stessa casa.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect } from 'vitest';
import { componi, leggiModifiche, scriviModifiche } from '../src/delta.js';
import { codiceGit } from '../src/link.js';
import { contenuto, normalize, planToJson } from '../src/model.js';

const testo = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8');
const piano = async t => ({ sha:await codiceGit(t), testo:t });
const casa = (fn, t = testo) => { const p = normalize(JSON.parse(t)); fn(p); return normalize(p); };
const mai = async () => { throw new Error('non serviva chiedere altro'); };
const c = p => contenuto(normalize(p));

describe('solo le modifiche', () => {
  test('andata e ritorno, e pesa poco', async () => {
    const A = await piano(testo), p = casa(p => { p.furniture[0].x += 30; p.furniture.splice(3, 1); p.furniture.push({ id:'nuovo', type:'poltrona', x:200, y:200, rot:0, pr:350, shop:'Negozio «è»' }); });
    const m = scriviModifiche(A, planToJson(p)), r = await componi(A, m, mai);
    expect(c(r.pianta)).toBe(contenuto(p)); expect(r.ignoto).toBe('');
    expect(m.length).toBeLessThan(testo.length / 8);
  });
  test('senza modifiche vale plan.json', async () => {
    const A = await piano(testo);
    for (const m of ['', '{"v":1,"b":"","r":[]}']) expect((await componi(A, m, mai)).testo).toBe(testo);
  });
  test('plan.json cambiato dopo: si uniscono, sullo stesso campo vale plan.json', async () => {
    const A = await piano(testo), [a, b, d] = JSON.parse(testo).furniture;
    const m = scriviModifiche(A, planToJson(casa(p => { p.furniture[0].x = 111; p.furniture[1].x = 222; })));
    const C = await piano(planToJson(casa(p => { p.furniture[1].x = 333; p.furniture[2].x = 444; })));
    const r = await componi(C, m, async s => { expect(s).toBe(A.sha); return testo; }), x = o => r.pianta.furniture.find(f => f.id === o.id).x;
    expect([x(a), x(b), x(d)]).toEqual([111, 333, 444]);
  });
  test('riordino: plan.json riscritto con la casa già online non cambia niente, anche se ci si ferma a metà', async () => {
    const A = await piano(testo), p = casa(p => { p.furniture[0].x = 111; p.furniture.splice(1, 1); p.furniture.push({ id:'nuovo', type:'poltrona', x:200, y:200, rot:0 }); });
    const r = await componi(await piano(planToJson(p)), scriviModifiche(A, planToJson(p)), async () => testo);
    expect(c(r.pianta)).toBe(contenuto(p));
  });
  test('modifiche rovinate o di un’app più nuova non passano', async () => {
    const A = await piano(testo), m = JSON.parse(scriviModifiche(A, planToJson(casa(p => { p.furniture[0].x += 30; }))));
    expect(() => leggiModifiche('{"v":1}')).toThrow(); expect(() => leggiModifiche('{"v":1,"b":"../x","r":[]}')).toThrow();
    let e = null; try { leggiModifiche('{"v":2,"b":"","r":[]}'); } catch(x){ e = x; } expect(e.vecchia).toBe(true);
    m.r.push([999999, 3]); await expect(componi(A, JSON.stringify(m), mai)).rejects.toThrow();
  });
});
