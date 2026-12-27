import { $, st } from './core.js';
import { canvas } from './scene.js';
import { renderView } from './ambiente.js';
import { flash } from './editor.js';

/* «Salva un'immagine di questa vista»: la scena com'è adesso, senza i pannelli, in un file PNG. */
$('btnImmagine').addEventListener('click', () => {
  renderView();                      /* il disegno va letto subito: dopo il fotogramma il browser lo butta */
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png'); a.download = 'casa-via-verona.png';
  document.body.appendChild(a); a.click(); a.remove();
  st.redraw = 10; flash('Immagine salvata.');
});
