// Il link solo da guardare: quello che si legge è uguale a quello che si è mandato, e un link rovinato non passa.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, test, expect } from 'vitest';
import { codiceGit, differenze, impacca, leggiLink, ricomponi, scriviLink, spacchetta } from '../src/link.js';
import { contenuto, normalize, planToJson } from '../src/model.js';

const file = path.resolve(import.meta.dirname, '..', 'data', 'plan.json'), testo = fs.readFileSync(file, 'utf8');
const casa = fn => { const p = normalize(JSON.parse(testo)); fn(p); return normalize(p); };
const base = async () => ({ sha:await codiceGit(testo), testo });

describe('link da guardare', () => {
  test('andata e ritorno, con e senza base', async () => {
    const p = casa(p => { p.furniture[0].x += 30; p.furniture.splice(3, 1); p.walls[0].x1 += 4; }), t = planToJson(p);
    for (const b of [await base(), null]){
      const r = await spacchetta(await impacca(t, b, 123), async () => testo);
      expect(r.quando).toBe(123); expect(contenuto(normalize(JSON.parse(r.testo)))).toBe(contenuto(p));
    }
  });
  test('con poche modifiche il link resta corto', async () => {
    const d = await impacca(planToJson(casa(p => { p.furniture.slice(0, 8).forEach(f => { f.x += 10; }); })), await base());
    expect(d.length).toBeLessThan(1500);
    const tanto = await impacca(planToJson(casa(p => { p.furniture.forEach((f, i) => { f.x += 7 + i * 3; f.y -= 4 + i; f.rot = (f.rot || 0) + 15; }); })), await base());
    expect(tanto.length).toBeLessThan(2500);
  });
  test('il codice del file è quello di git', async () => {
    expect(await codiceGit(testo)).toBe(execFileSync('git', ['hash-object', '--no-filters', file]).toString().trim());
  });
  test('un link tagliato o con un’altra base non viene accettato', async () => {
    const d = await impacca(planToJson(casa(p => { p.furniture[0].x += 30; })), await base());
    await expect(spacchetta(d.slice(0, -20), async () => testo)).rejects.toThrow();
    await expect(spacchetta(d, async () => 'altro')).rejects.toThrow();
  });
  test('pezzi ripetuti e vuoti', () => {
    const a = 'x\n}\ny\n}\n', b = '}\n}\n\nx\nnuova\ny\n}\n';
    expect(ricomponi(a, differenze(a, b))).toBe(b); expect(ricomponi('', differenze('', b))).toBe(b);
  });
  test('indirizzo', () => {
    const l = scriviLink('https://esempio.it/', { prezzi:true, v:'a b', casa:'Zz-_' });
    expect(leggiLink(new URL(l).hash)).toEqual({ viva:false, prezzi:true, v:'a b', casa:'Zz-_' });
    expect(leggiLink('#collega=x')).toBe(null); expect(leggiLink('')).toBe(null);
  });
});
