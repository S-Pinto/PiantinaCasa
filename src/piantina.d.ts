/* Il formato della piantina (data/plan.json), come lo lascia normalize() in model.js.
   Coordinate in pixel della pianta originale: 1 px = 4 cm, x verso est, y verso sud (vedi core.js).
   Altezze (z, h) in metri. Colori "#rrggbb". */

/** finitura di un lato di muro o parapetto */
export interface Lato { col?: string; tx?: string; h?: number; tcol?: string }

/** porta, finestra, portafinestra, varco o porta dell'ascensore lungo un muro */
export interface Apertura {
  /** codice, unico nel suo muro */
  id: string;
  /** distanza dall'inizio del muro e larghezza, in px */
  p: number; w: number;
  t: 'door' | 'win' | 'pf' | 'open' | 'lift';
  /** verso di apertura */
  s: 1 | -1;
  /** cerniera (o rientro della scorrevole) alla fine dell'apertura invece che all'inizio */
  c?: -1;
  /** come si apre, se non a battente. Porte: scorrevole nel muro, scorrevole esterna su binario, a due ante, a libro;
      finestre: scorrevole, a vasistas, fissa */
  m?: 'scorr' | 'bin' | 'due' | 'lib' | 'vas' | 'fis';
  /** bordo di sopra (e, per le finestre, di sotto) da terra in metri, se diverso da 2,10 e 0,90 */
  h?: number; z?: number;
  /* Da qui in giù cambia da una versione di arredo all'altra (STILE in model.js). */
  /** modello. Porte: a pannelli, con vetro, vetro a riquadri, a doghe; finestre: vetro a riquadri, un traverso */
  st?: 'pan' | 'vet' | 'ing' | 'dog' | 'tra';
  /** essenza del legno (LEGNI), al posto del colore */
  fn?: string;
  /** colore del telaio di una porta, se diverso dall'anta */
  tc?: string;
  /** maniglia: finitura e forma */
  mc?: 'nera' | 'ottone' | 'bianca'; mf?: 'pomo' | 'lunga';
  /** vetro: trasparente, satinato, fumé */
  v?: 'tra' | 'sat' | 'fum';
  /** oscuranti: tapparella o persiane, colore, quanto sono chiusi (0-100) */
  os?: 'tap' | 'per'; oc?: string; oa?: number;
  /** numero di ante o vetri */
  n?: number;
  /** colore dell'anta o dell'infisso; fc è quello vecchio degli infissi, uguale in tutte le versioni */
  col?: string; fc?: string;
}

/** muro dritto, orizzontale o verticale (x1 ≤ x2, y1 ≤ y2) */
export interface Muro {
  id: string; x1: number; y1: number; x2: number; y2: number;
  /** e = esterno (32 cm), i = interno (16 cm) */
  k: 'e' | 'i';
  col?: string; tx?: string; sa?: Lato; sb?: Lato;
  ops: Apertura[];
}

export interface Colonna { id: string; x0: number; x1: number; y0: number; y1: number; col?: string; tx?: string }

/** stanza o zona di pavimento: poligono in px */
export interface Pavimento { id: string; name: string; m: string; col?: string; pts: [number, number][];
  /** quanto si vuole spendere per arredarla, in euro: vale per tutte le versioni */
  bud?: number }

export interface Parapetto {
  id: string; kind: 'rail' | 'glazed' | 'fence'; pts: [number, number][];
  h?: number; base?: number; pw?: number;
  col?: string; tx?: string; bcol?: string; fc?: string; fn?: string; sa?: Lato; sb?: Lato;
}

export interface Etichetta { id: string; text: string; x: number; y: number; w: number; g: 0 | 1 }

export interface Arredo {
  id: string;
  /** chiave del catalogo FURN (furniture.js) */
  type: string;
  x: number; y: number; rot: number;
  /** misure in metri */
  w: number; d: number; h: number;
  col?: string; col2?: string;
  /** colore del lavello, per le basi cucina che ce l'hanno */
  col3?: string;
  /** varianti del modello (opts del catalogo), solo quelle diverse dalla prima */
  o?: Record<string, string>;
  /** lista della spesa: prezzo in euro, negozio, link, già comprato */
  pr?: number; shop?: string; url?: string; own?: 1;
  /** nome del prodotto, se diverso da quello del catalogo */
  nome?: string;
  /** più candidati per lo stesso posto (alternative.js): quale è montato (assente = '0', quello di partenza) e gli altri */
  cid?: string; alt?: Alternativa[];
}
/** un candidato non montato: tutto quello che cambia, tranne la posizione */
export type Alternativa = Omit<Arredo, 'x' | 'y' | 'rot' | 'cid' | 'alt'>;

/** punto degli impianti (presa, interruttore, scarico, sensore…), chiave del catalogo SYS */
export interface PuntoImpianto { id: string; t: string; x: number; y: number; z: number; rot: number; circ?: string }
/** tracciato degli impianti (tubo, canalina…), chiave del catalogo RUNK */
export interface Tracciato { id: string; k: string; h: number; circ?: string; pts: [number, number][] }

/** lati di muro da cambiare insieme: [id del muro, 'a' | 'b'] */
export interface GruppoPareti { id: string; name: string; m: [string, 'a' | 'b'][] }

/** finiture di una versione, per id dell'elemento */
export type Finiture = Partial<Record<'walls' | 'floors' | 'columns' | 'rails', Record<string, Record<string, any>>>> & {
  /** stile di porte e finestre, per «id del muro/id dell'apertura» */
  ops?: Record<string, Partial<Apertura>>;
};

/** versione di arredo: quella attiva tiene arredi e finiture nella piantina stessa */
export interface Versione { id: string; name: string; furniture?: Arredo[]; fin?: Finiture }

export interface Piantina {
  /** versione del formato (vedi PLAN_V e MIGRAZIONI in model.js) */
  v: number;
  walls: Muro[]; columns: Colonna[]; floors: Pavimento[]; rails: Parapetto[]; labels: Etichetta[];
  furniture: Arredo[]; sys: PuntoImpianto[]; runs: Tracciato[]; groups: GruppoPareti[];
  variants: Versione[]; active: string;
}
