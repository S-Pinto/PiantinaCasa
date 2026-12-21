import { H } from './core.js';

/* Catalogo degli impianti: solo dati, niente grafica, così lo usano anche il modello (model.js) e i test
   senza tirarsi dietro la scena 3D. Il disegno e l'editor degli impianti sono in impianti.js. */

/* ------------------------- Impianti: elettrico, idraulico, domotica ------------------------- */
/* Ogni punto d’impianto ha un tipo (SYS), una posizione in pixel della piantina, un’altezza da terra (z, in metri),
   una rotazione (il fronte guarda verso +z locale, come gli arredi) e una nota libera (circ: circuito, linea…).
   m = montaggio: w parete, c soffitto, f pavimento. g = sigla mostrata nel simbolo. s = misure [l, h, p] in metri.
   I tracciati (runs) sono tratti di cavo o di tubo, con tipo (RUNK) e altezza da terra. */
const LAYERS = {
  el:  { n:'Elettrico', c:'#e8a317' },
  h2o: { n:'Idraulico', c:'#2f86d6' },
  dom: { n:'Domotica',  c:'#2fa36b' }
};
const SYS = {
  presa:      { n:'Presa 10/16 A', l:'el', g:'P', m:'w', z:.3 },
  schuko:     { n:'Presa Schuko', l:'el', g:'SK', m:'w', z:.3 },
  presa_usb:  { n:'Presa con USB', l:'el', g:'USB', m:'w', z:.3 },
  presa_ded:  { n:'Presa dedicata (forno, piano)', l:'el', g:'E', m:'w', z:.6 },
  presa_tv:   { n:'Presa TV / SAT', l:'el', g:'TV', m:'w', z:.3 },
  presa_lan:  { n:'Presa di rete (LAN)', l:'el', g:'LAN', m:'w', z:.3 },
  interr:     { n:'Interruttore', l:'el', g:'I', m:'w', z:1.1 },
  deviatore:  { n:'Deviatore', l:'el', g:'D', m:'w', z:1.1 },
  invert:     { n:'Invertitore', l:'el', g:'INV', m:'w', z:1.1 },
  pulsante:   { n:'Pulsante', l:'el', g:'PU', m:'w', z:1.1 },
  luce_soff:  { n:'Punto luce a soffitto', l:'el', g:'L', m:'c', z:H, s:[.14,.03,.14] },
  luce_par:   { n:'Punto luce a parete', l:'el', g:'LP', m:'w', z:2, s:[.14,.1,.06] },
  quadro:     { n:'Quadro elettrico', l:'el', g:'Q', m:'w', z:1.5, s:[.4,.5,.1] },
  citofono:   { n:'Citofono / videocitofono', l:'el', g:'VC', m:'w', z:1.5, s:[.14,.2,.04] },
  af:         { n:'Attacco acqua fredda', l:'h2o', g:'AF', m:'w', z:.55, c:'#2f86d6', b:'#c9ced3', s:[.05,.05,.06] },
  ac:         { n:'Attacco acqua calda', l:'h2o', g:'AC', m:'w', z:.55, c:'#d64a2f', b:'#c9ced3', s:[.05,.05,.06] },
  scarico:    { n:'Scarico a parete', l:'h2o', g:'S', m:'w', z:.4, c:'#7b6a58', b:'#8f8a84', s:[.08,.08,.06] },
  piletta:    { n:'Piletta a pavimento', l:'h2o', g:'PI', m:'f', z:0, c:'#7b6a58', b:'#aeb4b9', s:[.12,.01,.12] },
  collettore: { n:'Collettore', l:'h2o', g:'CO', m:'w', z:.5, s:[.6,.35,.1], b:'#d9dcdf' },
  caldaia:    { n:'Caldaia / scaldabagno', l:'h2o', g:'CA', m:'w', z:1.4, s:[.45,.7,.3] },
  radiatore:  { n:'Radiatore', l:'h2o', g:'R', m:'w', z:.45, s:[.8,.6,.08] },
  rubinetto:  { n:'Rubinetto esterno', l:'h2o', g:'RB', m:'w', z:.6, b:'#c9ced3', s:[.05,.05,.1] },
  hub:        { n:'Hub / gateway domotico', l:'dom', g:'HUB', m:'w', z:1.2, s:[.15,.15,.04] },
  ap:         { n:'Access point Wi-Fi', l:'dom', g:'AP', m:'c', z:H, s:[.18,.04,.18] },
  cam:        { n:'Telecamera', l:'dom', g:'CAM', m:'w', z:2.4, s:[.09,.09,.16], b:'#2b3036' },
  pir:        { n:'Sensore di movimento', l:'dom', g:'MOV', m:'w', z:2.2 },
  contatto:   { n:'Sensore porta / finestra', l:'dom', g:'APR', m:'w', z:2 },
  fumo:       { n:'Rilevatore di fumo', l:'dom', g:'FUM', m:'c', z:H, s:[.11,.04,.11] },
  gas:        { n:'Rilevatore di gas', l:'dom', g:'GAS', m:'w', z:2.4 },
  allag:      { n:'Sensore di allagamento', l:'dom', g:'H₂O', m:'f', z:0, s:[.07,.02,.07] },
  clima:      { n:'Termostato / sensore clima', l:'dom', g:'T°', m:'w', z:1.5 },
  tapparella: { n:'Attuatore tapparella', l:'dom', g:'TAP', m:'w', z:1.1 },
  rele:       { n:'Attuatore luce / relè', l:'dom', g:'REL', m:'w', z:1.1 },
  valvola:    { n:'Elettrovalvola acqua', l:'dom', g:'EV', m:'w', z:.5 },
  sirena:     { n:'Sirena', l:'dom', g:'SIR', m:'w', z:2.4, s:[.18,.22,.07] },
  energia:    { n:'Misuratore consumi', l:'dom', g:'kWh', m:'w', z:1.5 }
};
const RUNK = {
  el:   { n:'Linea elettrica', l:'el', c:'#e8a317', r:.012, h:.3 },
  dati: { n:'Cavo dati / bus', l:'dom', c:'#2fa36b', r:.01, h:.25 },
  af:   { n:'Tubo acqua fredda', l:'h2o', c:'#2f86d6', r:.016, h:.12 },
  ac:   { n:'Tubo acqua calda', l:'h2o', c:'#d64a2f', r:.016, h:.17 },
  sc:   { n:'Tubo di scarico', l:'h2o', c:'#7b6a58', r:.035, h:.07 }
};
const SYS_MOUNT = { w:'a parete', c:'a soffitto', f:'a pavimento' };

export { LAYERS, RUNK, SYS, SYS_MOUNT };
