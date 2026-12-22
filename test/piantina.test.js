// Formato della piantina (model.js): pulizia, versioni del formato, unione di due modifiche fatte in parallelo.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect, vi } from 'vitest';
import { PLAN_V, migrate, normalize, mergePlans, planToJson, sconosciuto } from '../src/model.js';
import { creaStoria } from '../src/storia.js';

const vera = () => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), 'utf8'));
const copia = o => JSON.parse(JSON.stringify(o));

describe('la piantina vera (data/plan.json)', () => {
  const p = normalize(vera());
  test('si apre con muri, stanze e arredi', () => {
    expect(p.v).toBe(PLAN_V);
    expect(p.walls.length).toBeGreaterThan(20);
    expect(p.floors.length).toBeGreaterThan(5);
    expect(p.furniture.length).toBeGreaterThan(10);
  });
  test('i muri sono dritti e con gli estremi in ordine', () => {
    for (const w of p.walls){
      expect(w.x1 === w.x2 || w.y1 === w.y2).toBe(true);
      expect(w.x1).toBeLessThanOrEqual(w.x2); expect(w.y1).toBeLessThanOrEqual(w.y2);
    }
  });
  test('i codici sono unici', () => {
    for (const k of ['walls', 'floors', 'furniture', 'variants']){
      const ids = p[k].map(x => x.id);
      expect(new Set(ids).size, k).toBe(ids.length);
    }
  });
  test('la versione attiva non tiene una copia degli arredi (sono nella piantina)', () => {
    const a = p.variants.find(v => v.id === p.active);
    expect(a).toBeTruthy(); expect(a.furniture).toBeUndefined(); expect(a.fin).toBeUndefined();
  });
  test('ripulire due volte non cambia niente', () => {
    expect(normalize(copia(p))).toEqual(p);
  });
  test('salvata e riletta resta uguale', () => {
    expect(normalize(JSON.parse(planToJson(p)))).toEqual(p);
  });
});

describe('pulizia dei dati sbagliati', () => {
  test('scarta muri senza coordinate e raddrizza quelli storti', () => {
    const p = normalize({ walls:[{ id:'a', x1:0, y1:0, x2:100, y2:3 }, { id:'b', x1:'x', y1:0, x2:1, y2:1 }] });
    expect(p.walls).toHaveLength(1);
    expect(p.walls[0]).toMatchObject({ id:'a', y1:0, y2:0, k:'i' });
  });
  test('arredi di un tipo che non esiste spariscono, colori sbagliati pure', () => {
    const p = normalize({ walls:[{ x1:0, y1:0, x2:10, y2:0 }], furniture:[
      { type:'divano', x:1, y:1, col:'rosso' }, { type:'astronave', x:1, y:1 }] });
    expect(p.furniture).toHaveLength(1);
    expect(p.furniture[0].col).toBeUndefined();
  });
  test('senza versioni ne crea una e la rende attiva', () => {
    const p = normalize({ walls:[{ x1:0, y1:0, x2:10, y2:0 }] });
    expect(p.variants).toHaveLength(1); expect(p.active).toBe(p.variants[0].id);
  });
});

describe('versioni del formato', () => {
  test('una piantina già aggiornata non viene copiata né toccata', () => {
    const p = { v:PLAN_V, walls:[] };
    expect(migrate(p)).toBe(p);
  });
  test('una piantina senza numero di versione è trattata come formato 1', () => {
    const p = { walls:[] };
    expect(() => migrate(p)).not.toThrow();
  });
  test('una piantina di un formato più nuovo si apre lo stesso, con un avviso', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const p = { v:PLAN_V + 1, walls:[] };
    expect(migrate(p)).toBe(p);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('unione di modifiche fatte su due dispositivi', () => {
  test('io sposto un mobile, l’altro dispositivo ne sposta un altro: restano tutte e due', () => {
    const base = normalize(vera());
    const mia = copia(base), loro = copia(base);
    const [f1, f2] = base.furniture;
    mia.furniture.find(f => f.id === f1.id).x += 10;
    loro.furniture.find(f => f.id === f2.id).y += 7;
    const u = mergePlans(base, mia, loro);
    expect(u.furniture.find(f => f.id === f1.id).x).toBe(f1.x + 10);
    expect(u.furniture.find(f => f.id === f2.id).y).toBe(f2.y + 7);
  });
  test('un mobile aggiunto da una parte e uno tolto dall’altra', () => {
    const base = normalize(vera());
    const mia = copia(base), loro = copia(base);
    const tolto = base.furniture[0].id;
    mia.furniture.push({ id:'nuovo1', type:'divano', x:300, y:150 });
    loro.furniture = loro.furniture.filter(f => f.id !== tolto);
    const u = mergePlans(base, normalize(mia), normalize(loro));
    expect(u.furniture.some(f => f.id === 'nuovo1')).toBe(true);
    expect(u.furniture.some(f => f.id === tolto)).toBe(false);
  });
});

describe('piantina salvata da un’app più nuova', () => {
  test('la piantina vera si legge tutta', () => {
    expect(sconosciuto(vera())).toBe('');
    expect(sconosciuto(normalize(vera()))).toBe('');
  });
  test('riconosce arredi, campi e formati che questa app perderebbe', () => {
    const p = vera(), con = fn => { const q = copia(p); fn(q); return sconosciuto(q); };
    expect(con(q => q.furniture.push({ id:'n', type:'modello3d', x:1, y:1 }))).toContain('modello3d');
    expect(con(q => { q.furniture[0].glb = 'divano.glb'; })).toBe('furniture.glb');
    expect(con(q => { q.variants.find(v => v.furniture).furniture.push({ id:'n', type:'modello3d', x:1, y:1 }); })).toContain('modello3d');
    expect(con(q => { q.budget = []; })).toBe('budget');
    expect(con(q => { q.v = PLAN_V + 1; })).toContain('formato');
  });
});

describe('Annulla quando arrivano modifiche da un altro dispositivo', () => {
  const prepara = () => {
    const base = normalize(vera()), s = creaStoria(), mia = copia(base);
    s.ricorda(JSON.stringify(base));
    mia.furniture = mia.furniture.filter(f => f.id !== base.furniture[0].id);        /* qui tolgo un mobile, e lo salvo */
    const loro = copia(mia);
    loro.furniture.push({ id:'tel1', type:'poltrona', x:120, y:200 });               /* il telefono ne aggiunge uno */
    const nuova = normalize(loro);
    s.arrivo(JSON.stringify(mia), JSON.stringify(nuova));
    return { base, s, nuova };
  };
  test('annulla la mia modifica e tiene quella arrivata', () => {
    const { base, s, nuova } = prepara(), p = s.annulla(JSON.stringify(nuova));
    expect(p.furniture.some(f => f.id === base.furniture[0].id)).toBe(true);
    expect(p.furniture.some(f => f.id === 'tel1')).toBe(true);
    expect(s.puoAnnullare).toBe(false);
  });
  test('ripeti rifà la mia modifica, anche se intanto è arrivato altro', () => {
    const { base, s, nuova } = prepara(), p = s.annulla(JSON.stringify(nuova)), altra = copia(p);
    altra.furniture.push({ id:'tel2', type:'poltrona', x:130, y:220 });
    const n2 = normalize(altra);
    s.arrivo(JSON.stringify(p), JSON.stringify(n2));
    const r = s.ripeti(JSON.stringify(n2)), ha = id => r.furniture.some(f => f.id === id);
    expect(ha(base.furniture[0].id)).toBe(false); expect(ha('tel1')).toBe(true); expect(ha('tel2')).toBe(true);
  });
});
