// Interfaccia: testi troncati, pulsanti coperti o fuori dallo schermo, scritte e pulsanti troppo piccoli.
// Apre la piantina su più schermi (computer, portatile piccolo, telefoni) e in ogni stato dell'interfaccia
// (le viste, le quattro aree, luce, misure, mostra, versioni, confronto, impostazioni, catalogo, schede)
// controlla ogni elemento visibile. Le foto segnano in rosso i problemi e in arancione gli avvisi.
import path from 'node:path';
import { OUT, SCHERMI, apri, pronta, clic, ferma, esito } from './comune.mjs';

/* ---------------- controllo di una schermata (gira dentro la pagina) ---------------- */
function esamina(opz){
  const vw = innerWidth, vh = innerHeight, out = [];
  const css = e => getComputedStyle(e);
  const nascosto = e => { for (let p = e; p && p !== document.documentElement; p = p.parentElement){
    const c = css(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return true; } return false; };
  const nome = e => {
    if (e.id) return '#' + e.id;
    const p = []; let x = e;
    while (x && x !== document.body && p.length < 4){ p.unshift(x.id ? '#' + x.id : x.tagName.toLowerCase() + (x.classList[0] ? '.' + x.classList[0] : '')); if (x.id) break; x = x.parentElement; }
    return p.join(' > ');
  };
  const testo = e => ((e.innerText || e.value || e.getAttribute('aria-label') || e.title || '') + '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const scorre = (p, asse) => { const c = css(p), o = asse === 'x' ? c.overflowX : c.overflowY; return o === 'auto' || o === 'scroll'; };
  const taglia = (p, asse) => { const c = css(p), o = asse === 'x' ? c.overflowX : c.overflowY; return o === 'hidden' || o === 'clip'; };
  const ha = (e, sel) => e.matches(sel);
  const INTER = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [tabindex]:not([tabindex="-1"])';
  const tutti = [...document.body.querySelectorAll('*')].filter(e => {
    if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') return false;
    if (/^(script|style|template|canvas|br|option)$/i.test(e.tagName)) return false;
    const det = e.closest('details:not([open])'); if (det && !e.closest('summary')) return false;   /* dentro un elenco chiuso */
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    return !nascosto(e);
  });
  const conTesto = e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const segna = (e, tipo, msg, grave = true) => out.push({ el:nome(e), testo:testo(e), tipo, msg, grave, r:(() => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })() });

  for (const e of tutti){
    const r = e.getBoundingClientRect(), c = css(e), inter = ha(e, INTER);
    /* 1. testo tagliato dentro l'elemento (anche con i puntini «…») */
    if (conTesto(e) || (/^(button|label)$/i.test(e.tagName) && e.innerText.trim())){
      {
        if (e.scrollWidth > e.clientWidth + 1 && (taglia(e, 'x') || c.textOverflow === 'ellipsis') && !scorre(e, 'x'))
          segna(e, 'troncato', `testo tagliato in larghezza (${e.scrollWidth} px in ${e.clientWidth} px)${c.textOverflow === 'ellipsis' ? ' con «…»' : ''}`);
        else if (e.scrollHeight > e.clientHeight + 2 && taglia(e, 'y') && !scorre(e, 'y'))
          segna(e, 'troncato', `testo tagliato in altezza (${e.scrollHeight} px in ${e.clientHeight} px)`);
      }
      /* 2. testo che esce da un contenitore che taglia (senza poter scorrere) */
      if (conTesto(e)){
        const rg = document.createRange(); rg.selectNodeContents(e); const t = rg.getBoundingClientRect();
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement){
          if (scorre(p, 'x') || scorre(p, 'y')) break;
          if (taglia(p, 'x') || taglia(p, 'y')){
            const q = p.getBoundingClientRect();
            if ((taglia(p, 'x') && (t.left < q.left - 1 || t.right > q.right + 1)) || (taglia(p, 'y') && (t.top < q.top - 1 || t.bottom > q.bottom + 1)))
              segna(e, 'troncato', 'testo tagliato dal riquadro ' + nome(p));
            break;
          }
        }
      }
    }
    /* 3. fuori dallo schermo (salvo dentro un riquadro che scorre) */
    if ((inter || conTesto(e)) && (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)){
      let inScroll = false; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (scorre(p, 'x') || scorre(p, 'y')){ inScroll = true; break; }
      if (!inScroll && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh) segna(e, 'fuori', 'esce dallo schermo: ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(', ') + ` (schermo ${vw}×${vh})`);
    }
    /* 4. pulsante coperto in parte da un altro elemento (coperto del tutto = dietro un pannello aperto, va bene) */
    if (inter){
      /* parte davvero visibile: tolgo quello che i riquadri che scorrono o tagliano nascondono */
      let L = r.left, T = r.top, R = r.right, B = r.bottom;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement){
        const c2 = css(p); if (c2.overflowX === 'visible' && c2.overflowY === 'visible') continue;
        const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom);
      }
      L = Math.max(L, 0); T = Math.max(T, 0); R = Math.min(R, vw - 1); B = Math.min(B, vh - 1);
      if (R - L > 4 && B - T > 4){
        /* centro e quattro punti al 25% dai bordi: così gli angoli arrotondati non contano */
        const fx = k => L + (R - L) * k, fy = k => T + (B - T) * k;
        const punti = [[fx(.5), fy(.5)], [fx(.25), fy(.25)], [fx(.75), fy(.25)], [fx(.25), fy(.75)], [fx(.75), fy(.75)]];
        const mio = [], altri = new Set();
        punti.forEach(([x, y]) => { const h = document.elementFromPoint(x, y); if (!h) return;
          if (h === e || e.contains(h) || h.contains(e)) mio.push(1); else if (h.tagName !== 'CANVAS') altri.add(h); });
        if (mio.length && altri.size){
          const a = [...altri][0];
          /* stesso riquadro (barra, pannello): due controlli uno sopra l'altro, è un errore.
             Riquadri diversi: un pannello aperto che passa sopra a un altro, lo segnalo solo come avviso. */
          const riquadro = x => { for (let p = x; p && p !== document.body; p = p.parentElement){ const ps = css(p).position; if (ps === 'fixed' || ps === 'absolute' || ps === 'sticky') return p; } return document.body; };
          if (!(a.closest(INTER) && a.closest(INTER).contains(e)) && !opz.copertiOk.some(s => a.matches(s))){
            const stesso = riquadro(a) === riquadro(e) || riquadro(a).contains(e) || riquadro(e).contains(a);
            segna(e, 'coperto', (stesso ? 'coperto in parte da ' : 'coperto in parte dal pannello aperto ') + nome(a) + (testo(a) ? ' «' + testo(a) + '»' : ''), stesso);
          }
        }
      }
    }
    /* 5. avvisi: troppo piccolo per il dito sul telefono, scritta troppo piccola */
    if (opz.telefono && inter && !/^(input)$/i.test(e.tagName) && (r.width < opz.dito || r.height < opz.dito) && r.right > 0 && r.left < vw)
      segna(e, 'piccolo', `pulsante piccolo per un dito (${Math.round(r.width)}×${Math.round(r.height)} px)`, false);
    if (conTesto(e) && parseFloat(c.fontSize) < opz.fontMin)
      segna(e, 'piccolo', `scritta piccola (${c.fontSize})`, false);
  }
  /* la pagina non deve scorrere: è un'app a tutto schermo */
  const se = document.scrollingElement;
  if (se.scrollWidth > vw + 1) out.push({ el:'pagina', testo:'', tipo:'fuori', msg:`la pagina scorre in orizzontale (${se.scrollWidth} px su ${vw})`, grave:true, r:[0,0,0,0] });
  /* tolgo i doppioni (stesso elemento, stesso tipo) */
  const visti = new Set();
  return out.filter(x => { const k = x.el + '|' + x.tipo + '|' + x.msg; if (visti.has(k)) return false; visti.add(k); return true; });
}

function disegnaRiquadri(lista){
  const g = document.createElement('div'); g.id = '__collaudo'; g.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  lista.forEach(x => { const d = document.createElement('div'); const [l, t, w, h] = x.r;
    d.style.cssText = `position:absolute;left:${l - 2}px;top:${t - 2}px;width:${w + 4}px;height:${h + 4}px;border:2px solid ${x.grave ? '#e21' : '#f90'};border-radius:4px`;
    g.appendChild(d); });
  document.body.appendChild(g);
}

/* ---------------- gli stati dell'interfaccia da visitare ---------------- */
const area = (p, a) => clic(p, `[data-area=${a}]`);
/* di nuovo in Casa, vista 3D, senza niente di aperto */
const daCapo = async page => {
  await page.evaluate(() => { for (const id of ['dlgclose', 'qtyclose', 'fogliochiudi']){ const e = document.getElementById(id); if (e && e.offsetParent) e.click(); }
    import('./src/pannello.js').then(m => m.apri(null)); });
  await page.waitForTimeout(150);
  await page.evaluate(() => { const st = window.__piantina;
    const x = document.getElementById('cmpx'); if (st.cmpId) x.click();
    if (st.area !== 'casa') /** @type {HTMLElement} */ (document.querySelector('[data-area=casa]')).click();
    if (st.mode !== 'orbit') /** @type {HTMLElement} */ (document.querySelector('[data-mode=orbit]')).click();
    if (st.cardOpen) document.getElementById('rcclose').click();
    import('./src/pannello.js').then(m => m.narrowUI() && m.altezza('basso')); });
  await page.waitForTimeout(150);
};
/* sul telefono il foglio parte basso o a metà: qui guardo anche come viene tutto aperto */
const pieno = async p => { await p.evaluate(() => import('./src/pannello.js').then(m => m.narrowUI() && m.altezza('pieno'))); await p.waitForTimeout(400); };
const scheda = async p => { await clic(p, '#stlista .riga'); await ferma(p, 600); };
const strato = async (p, nome) => { await area(p, 'progetta'); await ferma(p, 400);
  await p.evaluate(n => [...document.querySelectorAll('#levels button')].find(b => b.textContent.includes(n)).click(), nome); await p.waitForTimeout(300); };

const STATI = [
  ['avvio', async () => {}],
  ['stanze', pieno],
  ['pianta', async p => { await clic(p, '[data-mode=plan]'); await ferma(p, 600); }],
  ['passeggiata', async p => { await clic(p, '[data-mode=walk]'); await ferma(p, 600); }],
  ['scheda-stanza', scheda],
  ['scheda-stanza-aperta', async p => { await scheda(p); await pieno(p); await p.evaluate(() => { document.getElementById('rcmore').open = true; }); await p.waitForTimeout(200); }],
  ['luce', async p => { await clic(p, '#btnAmb'); await p.waitForTimeout(300); await pieno(p); }],
  ['mappa-sole', async p => { await clic(p, '#btnAmb'); await p.waitForTimeout(200); await clic(p, '#sunbtn');
    await p.waitForFunction(() => document.querySelectorAll('#sunres li').length > 3, null, { timeout:60000 }); }],
  ['misure', async p => { await clic(p, '#btnMis'); await p.waitForTimeout(600); }],
  ['misure-stanza', async p => { await clic(p, '#btnMis'); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelector('#mlist li, #mlist button')?.click()); await ferma(p, 600); }],
  ['mostra', async p => { await clic(p, '#btnMostra'); await p.waitForTimeout(300); }],
  ['versioni', async p => { await clic(p, '#btnVar'); await p.waitForTimeout(400); }],
  ['confronto', async p => { await clic(p, '#btnVar'); await p.waitForTimeout(300);
    await p.evaluate(() => [...document.querySelectorAll('#vcorpo button')].find(b => /Confronta/.test(b.textContent)).click()); await ferma(p, 600); }],
  ['confronto-stanza', async p => { await scheda(p); await clic(p, '#rccmp'); await ferma(p, 600); }],
  ['scheda-stanza-arredo', async p => { await scheda(p); await clic(p, '#rcfurn .riga'); await pieno(p); }],
  ['foglio-negozio', async p => { await scheda(p); await clic(p, '#rcard [data-foglio-stanza]'); await p.waitForTimeout(300); }],
  ['impostazioni', async p => { await clic(p, '#btnMenu'); await p.waitForTimeout(300); await p.evaluate(() => { document.getElementById('avanzate').open = true; }); }],
  ['impostazioni-link', async p => { await clic(p, '#btnMenu'); await p.waitForTimeout(300); await clic(p, '#fvCrea');
    await p.waitForFunction(() => /** @type {HTMLInputElement} */ (document.getElementById('fvLink')).value, null, { timeout:30000 }); }],
  ['arreda', async p => { await area(p, 'arreda'); await ferma(p, 600); }],
  ['arreda-stanza', async p => { await scheda(p); await clic(p, '#rcarreda'); await ferma(p, 600); }],
  ['catalogo', async p => { await area(p, 'arreda'); await ferma(p, 400); await clic(p, '#aradd'); await p.waitForTimeout(600); }],
  ['scheda-arredo', async p => { await area(p, 'arreda'); await ferma(p, 400);
    await p.evaluate(async () => { const m = await import('./src/core.js'); const f = m.st.plan.furniture.find(x => x.type === 'divano') || m.st.plan.furniture[0];
      const ed = await import('./src/editor.js'); ed.setSel({ type:'furn', id:f.id }); });
    await p.waitForTimeout(600); }],
  ['confronto-mobili', async p => { await area(p, 'arreda'); await ferma(p, 400);
    await p.evaluate(async () => { const st = window.__piantina, ed = await import('./src/editor.js'), f = st.plan.furniture.find(x => x.type === 'divano') || st.plan.furniture[0]; ed.setSel({ type:'furn', id:f.id });
      ed.mutate(() => { f.pr = 1299; f.nome = 'Divano componibile con chaise longue'; f.shop = 'Maisons du Monde'; }); }); await pieno(p);
    for (let i = 0; i < 2; i++){ await p.evaluate(() => [...document.querySelectorAll('#props button')].find(b => /Confronta con|Aggiungi un altro/.test(b.textContent)).click()); await p.waitForTimeout(300); } }],
  ['arreda-3d-scelto', async p => { await scheda(p); await clic(p, '#rcarreda'); await ferma(p, 600);
    await p.evaluate(async () => { const { st } = await import('./src/core.js'), { furnIn } = await import('./src/casa.js'), ed = await import('./src/editor.js'); ed.setSel({ type:'furn', id:furnIn(st.plan.floors.find(q => q.id === st.stanza))[0].id }); });
    await p.waitForTimeout(600); }],
  ['anteprima', async p => { await scheda(p); await clic(p, '#rcarreda'); await ferma(p, 600); await clic(p, '#aradd'); await p.waitForTimeout(400);
    await p.evaluate(() => { /** @type {HTMLElement} */ (document.querySelector('#props .cat:not([hidden])')).click(); }); await p.waitForTimeout(600); }],
  ['spesa', async p => { await area(p, 'spesa'); await p.waitForTimeout(500); }],
  ['spesa-dettagli', async p => { await area(p, 'spesa'); await p.waitForTimeout(300); await clic(p, '#spesabody .riga'); await p.waitForTimeout(400); }],
  ['progetta-pareti', async p => { await strato(p, 'Pareti'); }],
  ['colora-pareti', async p => { await strato(p, 'Pareti'); await p.evaluate(() => { window.__piantina.stanza = null; /** @type {HTMLElement} */ (document.querySelector('[data-tool=groups]')).click(); }); await ferma(p, 400); }],
  ['pareti-stanza', async p => { await p.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#props .gchips .chip')).click()); await ferma(p, 800); }],
  ['pareti-membri', async p => { await p.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#pmembri')).click()); await ferma(p, 800); }],
  ['progetta-pavimenti', async p => { await strato(p, 'Pavimenti'); }],
  ['progetta-impianti', async p => { await strato(p, 'Impianti'); }],
  ['quantita', async p => { await strato(p, 'Impianti'); await clic(p, '#btnQty'); await p.waitForTimeout(500); }]
];

export async function controlloInterfaccia(env, soglie, solo){
  const r = esito('Interfaccia (testi troncati, pulsanti coperti)');
  const s = soglie.interfaccia;
  const schermi = Object.entries(SCHERMI).filter(([n]) => !solo || solo === n);
  let gravi = 0, lievi = 0;
  const visti = new Map();          /* stesso problema su più stati: lo scrivo una volta sola con l'elenco degli stati */
  for (const [nomeSchermo, schermo] of schermi){
    const errori = [];
    const { ctx, page } = await apri(env, schermo, { errori });
    try {
      await page.goto(env.base, { waitUntil:'load' }); await pronta(page);
      for (const [stato, prep] of STATI){
        try {
          await prep(page);
          const lista = (await page.evaluate(esamina, { telefono:!!schermo.isMobile, dito:s.ditoPx, fontMin:s.fontMinimoPx, copertiOk:s.copertiAmmessi }))
            .filter(x => !s.ammessi.some(a => x.el.includes(a.el) && (!a.tipo || a.tipo === x.tipo)));
          if (lista.length){
            await page.evaluate(disegnaRiquadri, lista);
            const f = `ui-${nomeSchermo}-${stato}.png`;
            await page.screenshot({ path:path.join(OUT, f) }); r.foto.push(f);
            await page.evaluate(() => document.getElementById('__collaudo')?.remove());
          }
          for (const x of lista){
            const k = nomeSchermo + '|' + x.el + '|' + x.tipo + '|' + x.msg.replace(/\d+/g, '#');
            if (visti.has(k)){ visti.get(k).stati.push(stato); continue; }
            visti.set(k, { ...x, schermo:nomeSchermo, stati:[stato] });
          }
        } catch(e){ r.avvisi.push(`${nomeSchermo} › ${stato}: non riesco ad aprire questo stato (${e.message.split('\n')[0]})`); }
        await daCapo(page);
      }
    } catch(e){ r.problemi.push(nomeSchermo + ': controllo interrotto: ' + e.message.split('\n')[0]); }
    errori.forEach(e => r.problemi.push(nomeSchermo + ': ' + e));
    await ctx.close();
  }
  for (const x of visti.values()){
    const riga = `${x.schermo} › ${x.stati.join(', ')}: ${x.el}${x.testo ? ' «' + x.testo + '»' : ''}: ${x.msg}`;
    if (x.grave){ r.problemi.push(riga); gravi++; } else { r.avvisi.push(riga); lievi++; }
  }
  r.misure.push({ nome:'schermi × stati controllati', valore:schermi.length + ' × ' + STATI.length });
  r.misure.push({ nome:'problemi (testi tagliati, coperti, fuori schermo)', valore:gravi, soglia:0 });
  r.misure.push({ nome:'avvisi (pannelli sopra altri pulsanti, pulsanti o scritte piccole)', valore:lievi });
  return r;
}
