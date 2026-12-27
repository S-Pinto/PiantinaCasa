// Fluidità sul telefono: quando si scende di risoluzione, quando si risale, quando non serve.
import { describe, test, expect } from 'vitest';
import { LIVELLI, creaFluidita, creaOcclusione, riassumi } from '../src/fluidita.js';
const ULTIMO = LIVELLI.length - 1;
/* n fotogrammi, il tempo di ognuno dipende dal livello in quel momento */
const vai = (f, n, ms) => { for (let i = 0; i < n; i++) f.tempo(ms(f.livello, i)); return f; };

describe('fluidità', () => {
  test('un telefono veloce resta a piena risoluzione, anche con un intoppo ogni tanto', () => {
    expect(vai(creaFluidita(null), 600, (l, i) => i % 40 ? 16.7 : 200).livello).toBe(0);
  });
  test('uno lento scende finché va liscio e poi non continua a cambiare', () => {
    const f = vai(creaFluidita(null), 400, l => [38, 30, 16.7, 16.7][l]);
    expect(f.livello).toBe(2);
    vai(f, 2000, l => [38, 30, 16.7, 16.7][l]);
    const ora = f.livello; let cambi = 0; for (let i = 0; i < 2000; i++) if (f.tempo([38, 30, 16.7, 16.7][f.livello])) cambi++;
    expect(ora).toBe(2); expect(cambi).toBe(0); expect(f.ricordo().fermo).toBe(true);
  });
  test('se il telefono è bloccato a 30 al secondo la risoluzione torna piena', () => {
    expect(vai(creaFluidita(null), 600, () => 33.3).livello).toBe(0);
  });
  test('riparte dal livello ricordato, e ignora ricordi rovinati', () => {
    const f = creaFluidita({ liv:ULTIMO, fermo:true });
    expect(vai(f, 600, () => 30).livello).toBe(ULTIMO);
    expect(creaFluidita({ liv:9 }).livello).toBe(0);
  });
});

test('prova velocità: i conti sui tempi dei fotogrammi', () => {
  const t = Array(95).fill(16).concat([40, 40, 40, 60, 200]);
  expect(riassumi(t)).toMatchObject({ n:100, mediana:16, p95:40, peggiore:200, lenti:2 });
  expect(riassumi(t).fps).toBeCloseTo(100000 / 1900, 3);
  expect(riassumi([]).fps).toBe(0);
});

describe('occlusione ambientale mentre ci si muove', () => {
  const muovi = (o, vista, n, ms) => { for (let i = 0; i < n; i++) o.tempo(vista, ms(i)); return o; };
  test('a 60 al secondo resta, anche con un blocco ogni tanto', () => {
    expect(muovi(creaOcclusione(), 'walk', 600, i => i % 40 ? 16.7 : 333).salta('walk')).toBe(false);
  });
  test('a 48 al secondo si salta entro mezzo secondo, ma solo in quella vista', () => {
    const o = muovi(creaOcclusione(), 'orbit', 30, i => i % 4 ? 16.7 : 33.3);
    expect(o.salta('orbit')).toBe(true); expect(o.salta('walk')).toBe(false);
  });
});
