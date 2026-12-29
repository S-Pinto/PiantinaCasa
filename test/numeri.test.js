// Numeri scritti a mano: metri con la virgola o il punto, prezzi con il punto delle migliaia, nomi dei colori.
import { describe, expect, test } from 'vitest';
import { numero, prezzo } from '../src/dom.js';
import { PALETTE, nomeColore } from '../src/colori.js';

describe('numeri', () => {
  test('misure', () => { expect([numero('0,83'), numero('0.83'), numero('1,2 m')]).toEqual([.83, .83, 1.2]); expect(numero('due')).toBeNaN(); });
  test('nei prezzi il punto con tre cifre dopo separa le migliaia', () => {
    expect([prezzo('1.200'), prezzo('12.500 €'), prezzo('1.299,90'), prezzo('19.90'), prezzo('1.234.567'), prezzo('450')]).toEqual([1200, 12500, 1299.9, 19.9, 1234567, 450]);
    expect(prezzo('abc')).toBeNaN();
  });
  test('ogni colore ha un nome', () => {
    expect(new Set(PALETTE.map(nomeColore)).size).toBe(PALETTE.length); expect(nomeColore('#FFFFFF')).toBe('bianco'); expect(nomeColore('#fefefe')).toBe('tipo bianco'); expect(nomeColore(undefined)).toBe('');
  });
});
