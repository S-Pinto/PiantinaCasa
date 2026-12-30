#!/usr/bin/env python3
"""Scarica da Poly Haven (texture gratuite CC0) i materiali fotografici della piantina e li prepara per il web.

Uso: python3 tools/texture.py            (serve Pillow e numpy; scrive in textures/)
     python3 tools/texture.py spina      (solo un materiale)

Per ogni materiale scrive in textures/ tre immagini WebP:
  <nome>_col.webp  colore (1024 px; 512 per i «neutri», che fanno solo da tinta)   sRGB
  <nome>_nrm.webp  rilievo, normal map GL  (512 px)
  <nome>_rgh.webp  ruvidità in scala di grigi (256 px)
Misure piccole di proposito: sul telefono il collaudo misura i dati scaricati (tools/collaudo/soglie.json).
più textures/indice.json con la misura reale di ogni immagine (in metri), letta da src/pbr.js.

«neutro»: il colore diventa grigio chiaro con le sole variazioni di luce, così il colore scelto nell'editor
          (intonaco, mattoni, pietra) fa da tinta senza scurirsi.
«tinta»:  sposta la tonalità della foto (per esempio il rovere chiaro diventa ciliegio come il parquet vero).
«posa»:   non usa la foto com'è: ne ritaglia i listelli e li posa come il gres vero della cucina (vedi gres()).
«disegno»: niente foto da scaricare: materiale della casa disegnato qui sotto guardando le sue foto (vedi DISEGNI).
«pietra»: la foto prende i toni della pietra a blocchi del bagno, dal grigio al rosato (vedi pietra_bagno()).
«media»:  colore medio voluto (RGB 0-255): la foto viene schiarita o scurita canale per canale fino a quello.
"""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image

RADICE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')

# nome usato nella piantina → asset di Poly Haven e trattamento
MATERIALI = {
    # (i parquet restano disegnati a codice, come il ciliegio vero di casa: textures.js ne ricava anche il rilievo)
    'gres':     { 'asset': 'laminate_floor_03', 'posa': True },
    'cotto':    { 'disegno': 'terrazzo' },
    'cemento':  { 'asset': 'concrete_floor_01', 'neutro': .78 },
    'esterno':  { 'asset': 'concrete_tiles', 'neutro': .8 },
    'intonaco': { 'asset': 'white_plaster_02', 'neutro': .93, 'contrasto': .35 },
    'pietra':   { 'asset': 'marble_01' },
    'mattoni':  { 'asset': 'brick_wall_13', 'neutro': .75 },
    'mosaico':  { 'disegno': 'zoccolo' },
    'spacco':   { 'disegno': 'spacco' },
    'blocchi':  { 'asset': 'rough_block_wall', 'pietra': True },
    'tessuto':  { 'asset': 'rough_linen', 'neutro': .85, 'contrasto': .6 },
}
MAPPE = { 'col': ('Diffuse', 1024, 78), 'nrm': ('nor_gl', 512, 82), 'rgh': ('Rough', 256, 80) }


def scarica(url):
    req = urllib.request.Request(url, headers={ 'User-Agent': 'PiantinaCasa-texture/1.0' })   # Poly Haven rifiuta le richieste senza nome
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def hsv(a):
    """RGB 0..1 → H (gradi), S, V"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1); d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-6), 0)
    return h, s, mx


def rgb(h, s, v):
    c = v * s; x = c * (1 - np.abs((h / 60) % 2 - 1)); m = v - c
    k = (h // 60).astype(int) % 6
    z = np.zeros_like(h)
    tab = [(c, x, z), (x, c, z), (z, c, x), (z, x, c), (x, z, c), (c, z, x)]
    out = np.zeros(h.shape + (3,))
    for i, (r, g, b) in enumerate(tab):
        sel = k == i
        out[sel] = np.stack([r[sel], g[sel], b[sel]], -1)
    return out + m[..., None]


def colore(img, cfg):
    a = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    if 'neutro' in cfg:
        lum = a @ [.2126, .7152, .0722]
        lum = (lum - lum.mean()) * cfg.get('contrasto', 1) + cfg['neutro']
        a = np.repeat(np.clip(lum, 0, 1)[..., None], 3, -1)
    elif 'tinta' in cfg:
        t = cfg['tinta']; h, s, v = hsv(a)
        if t['h'] is not None: h = (h - np.median(h) + t['h']) % 360
        a = rgb(h, np.clip(s * t['s'], 0, 1), np.clip(v * t['v'], 0, 1))
    if 'media' in cfg:
        a = a * (np.array(cfg['media']) / 255) / a.reshape(-1, 3).mean(0)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


# Il gres effetto legno della cucina, ricavato dalle foto della casa: listelli 15 × 60 cm posati lungo il mobile (in verticale
# nell'immagine, cioè nord-sud nella piantina) e sfalsati, grigio-marrone, ognuno col suo tono, fughe sottili.
# La posa (GRES_SFALSO) è la stessa del disegno a codice, makeGres() in src/textures.js: quando arriva la foto le fughe non si spostano.
GRES_M, GRES_COL, GRES_FILE = 1.8, 12, 3
GRES_SFALSO = [0, .42, .78, .2, .6, .95, .33, .7, .1, .5, .85, .27]      # inizio di ogni colonna, in listelli
# listelli interi nella foto laminate_floor_03 a 2k: bordo sinistro della colonna e giunti dall'alto in basso
GRES_FOTO = [(99, (107, 837, 1627)), (286, (523, 1327)), (473, (392, 1285, 2030)), (660, (655, 1458)), (848, (234,)), (1027, (652, 1461)),
             (1214, (926, 1735)), (1400, (726, 1534)), (1586, (833, 1641)), (1773, (586, 1393)), (1960, (938, 1744))]


def sfoca(a, r):
    """sfocatura che si ripete ai bordi (gaussiana via FFT); r = raggio in pixel, (verticale, orizzontale)"""
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * np.pi ** 2 * ((fy * r[0]) ** 2 + (fx * r[1]) ** 2))).real


def gres(foto):
    """foto del legno → colore, rilievo e ruvidità del pavimento posato"""
    N = 1536; w, h = N // GRES_COL, N // GRES_FILE; caso = np.random.default_rng(7)
    a = np.asarray(foto.convert('RGB'), dtype=np.float64) / 255
    lum = a @ [.2126, .7152, .0722]
    # ritagli lunghi 60 cm presi dentro un solo listello della foto, lontano dai suoi giunti
    px = foto.width / 2.08; lw, lh = round(.15 * px), round(.6 * px); pezzi = []
    for x, giunti in GRES_FOTO:
        for i, y in enumerate(giunti):
            fine = giunti[i + 1] if i + 1 < len(giunti) else giunti[0] + foto.height
            gioco = fine - y - 12 - lh
            if gioco >= 0:
                pezzi.append((x + 6, y + 6 + gioco // 2))
                if gioco > lh: pezzi[-1:] = [(x + 6, y + 8), (x + 6, fine - 8 - lh)]
    ordine = []
    while len(ordine) < GRES_COL * GRES_FILE: ordine += list(caso.permutation(len(pezzi)))
    L = np.zeros((N, N)); tono = np.zeros((N, N)); caldo = np.zeros((N, N))
    for c in range(GRES_COL):
        for r in range(GRES_FILE):
            x, y = pezzi[ordine[c * GRES_FILE + r]]
            t = np.take(np.take(lum, range(y, y + lh), 0, mode='wrap'), range(x, x + lw), 1, mode='wrap')
            if caso.random() < .5: t = t[::-1]
            if caso.random() < .5: t = t[:, ::-1]
            t = np.asarray(Image.fromarray((t * 255).astype(np.float32)).resize((w, h), Image.LANCZOS)) / 255
            righe = (np.arange(h) + round((r + GRES_SFALSO[c]) * h)) % N
            L[righe, c * w:(c + 1) * w] = t / t.mean() - 1
            tono[righe, c * w:(c + 1) * w] = caso.normal(0, .055); caldo[righe, c * w:(c + 1) * w] = caso.normal(0, .014)
    # distanza dalla fuga più vicina, in millimetri
    mm = GRES_M * 1000 / N; xx = (np.arange(N) % w + .5); dist = np.minimum(xx, w - xx)[None, :].repeat(N, 0)
    for c in range(GRES_COL):
        yy = (np.arange(N) - round(GRES_SFALSO[c] * h)) % h + .5
        dist[:, c * w:(c + 1) * w] = np.minimum(dist[:, c * w:(c + 1) * w], np.minimum(yy, h - yy)[:, None])
    dist *= mm; fuga = np.clip(1.5 - dist, 0, 1)
    # velature scure allungate nel verso del legno, come nelle foto
    vel = sfoca(caso.normal(size=(N, N)), (70, 13)); vel /= vel.std(); vel = np.clip(vel - .7, 0, 2.2)
    v = (1 + L * .95) * (1 + tono) * (1 - .11 * vel)
    base = np.array([152, 134, 120]) / 255
    col = base * v[..., None] * np.stack([1 + caldo, np.ones((N, N)), 1 - caldo], -1)
    col = col * (1 - fuga[..., None]) + np.array([82, 71, 63]) / 255 * fuga[..., None]
    # rilievo: venature appena incise e bordo dei listelli leggermente smussato verso la fuga
    alt = sfoca(L, (1.2, .7)) * .9 - 1.0 * np.exp(-(dist / 2.2) ** 2)
    dx = (np.roll(alt, -1, 1) - np.roll(alt, 1, 1)) * .8; dy = (np.roll(alt, -1, 0) - np.roll(alt, 1, 0)) * .8
    n = np.stack([-dx, dy, np.ones((N, N))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    ruv = np.clip(.62 - L * .5 + .05 * vel, .45, .85) * (1 - fuga) + .95 * fuga
    im = lambda m: Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8))
    return { 'col': im(col), 'nrm': im(n * .5 + .5), 'rgh': im(ruv) }


def prepara_gres(nome, cfg, indice):
    info = json.loads(scarica('https://api.polyhaven.com/files/' + cfg['asset']))
    for suff, img in gres(Image.open(io.BytesIO(scarica(info['Diffuse']['2k']['jpg']['url'])))).items():
        lato, q = { 'col': (1536, 74), 'nrm': (1024, 70), 'rgh': (512, 60) }[suff]
        img.resize((lato, lato), Image.LANCZOS).save(os.path.join(RADICE, nome + '_' + suff + '.webp'), 'WEBP', quality=q, method=6)
    indice[nome] = { 'asset': cfg['asset'], 'm': GRES_M }
    print(nome, '←', cfg['asset'], GRES_M, 'm, listelli 15 × 60 cm')


# ---- I rivestimenti della casa visti nelle sue foto: disegnati a tessere, con la loro misura vera ----
def tessere(N, rett, mm):
    """rett = [(x, y, w, h)] in pixel, si ripetono ai bordi → numero della tessera di ogni pixel e distanza (mm) dal suo bordo"""
    chi = np.zeros((N, N), int); dist = np.zeros((N, N))
    for i, (x, y, w, h) in enumerate(rett):
        ys, xs = np.arange(h), np.arange(w)
        d = np.minimum(np.minimum(xs + .5, w - xs - .5)[None, :], np.minimum(ys + .5, h - ys - .5)[:, None])
        q = np.ix_((ys + y) % N, (xs + x) % N); chi[q] = i; dist[q] = d * mm
    return chi, dist


def rumore(caso, N, ry, rx):
    a = sfoca(caso.normal(size=(N, N)), (ry, rx)); return a / a.std()


def normale(alt, k):
    dx = (np.roll(alt, -1, 1) - np.roll(alt, 1, 1)) * k; dy = (np.roll(alt, -1, 0) - np.roll(alt, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(alt)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def terrazzo():
    """gres del terrazzo: quadrati 30 × 30 cm color pesca, ognuno appena sfumato, fughe larghe marroni"""
    N, M = 1024, 2.4; caso = np.random.default_rng(3); T = N // 8; mm = M * 1000 / N
    chi, d = tessere(N, [(a * T, b * T, T, T) for a in range(8) for b in range(8)], mm)
    f = np.clip((5 - d) / 2.4 + .5, 0, 1)
    tono = caso.normal(0, .035, 64)[chi]; caldo = caso.normal(0, .02, 64)[chi]
    v = 1 + tono + .035 * rumore(caso, N, 14, 14) + .018 * rumore(caso, N, 1, 1) - .07 * np.exp(-d / 28)
    col = np.array([205, 166, 143]) / 255 * v[..., None] * np.stack([1 + caldo * .4, np.ones((N, N)), 1 - caldo], -1)
    col = col * (1 - f[..., None]) + np.array([112, 84, 68]) / 255 * f[..., None]
    alt = -2.2 * np.clip((8 - d) / 5, 0, 1) + .06 * rumore(caso, N, 2, 2)
    return M, col, normale(alt, .5), .58 + .03 * rumore(caso, N, 6, 6) + .35 * f


def zoccolo():
    """zoccolo dei muri esterni: piastrelle da 30 cm sfalsate di un terzo, beige, con impresso un disegno di quadretti"""
    N, M = 1080, 1.8; caso = np.random.default_rng(9); T = N // 6; q = T // 10; mm = M * 1000 / N
    grandi, piccoli = [], []
    for b in range(6):
        for a in range(6):
            x0, y0 = a * T + (b % 3) * T // 3, b * T; grandi.append((x0, y0, T, T))
            libero = np.ones((10, 10), bool)
            for j in range(10):
                for i in range(10):
                    if not libero[j, i]: continue
                    w, h = [(1, 1), (2, 2), (2, 1), (1, 2), (3, 2), (2, 3)][caso.choice(6, p=[.2, .3, .14, .14, .11, .11])]
                    if i + w > 10 or j + h > 10 or not libero[j:j + h, i:i + w].all(): w = h = 1
                    libero[j:j + h, i:i + w] = False; piccoli.append((x0 + i * q, y0 + j * q, w * q, h * q))
    chi, d = tessere(N, grandi, mm); cp, dp = tessere(N, piccoli, mm)
    f = np.clip((2.6 - d) / 1.6 + .5, 0, 1); fp = np.clip((1.6 - dp) / 1.6 + .3, 0, 1) * (1 - f)
    tp = caso.normal(0, .022, len(piccoli)); scuri = caso.random(len(piccoli)) < .07; tp[scuri] -= .13
    v = 1 + caso.normal(0, .025, 36)[chi] + tp[cp] + .03 * rumore(caso, N, 9, 9) + .02 * rumore(caso, N, 1, 1)
    col = np.array([198, 185, 163]) / 255 * v[..., None]
    col = col * (1 + .07 * fp[..., None]); col = col * (1 - f[..., None]) + np.array([218, 209, 192]) / 255 * f[..., None]
    alt = -1.0 * np.clip((4 - d) / 3, 0, 1) - .3 * fp + .07 * rumore(caso, N, 1.5, 1.5)
    return M, col, normale(alt, .5), .68 + .2 * f + .03 * rumore(caso, N, 3, 3)


def spacco():
    """pietra a spacco: listelle sottili accostate senza fuga, dal grigio al tortora con qualche pezzo più chiaro, spaccate a mano"""
    N, M = 1024, 1.0; caso = np.random.default_rng(21); mm = M * 1000 / N; H = 32; rett = []
    for b in range(N // H):
        x, fine = 0, N; via = int(caso.integers(N))
        while x < fine:
            w = int(caso.integers(50, 165)); w = fine - x if fine - x - w < 50 else w
            rett.append((x + via, b * H, w, H)); x += w
    n = len(rett); chi, d = tessere(N, rett, mm)
    toni = np.array([(174, 167, 158), (156, 150, 144), (188, 178, 165), (168, 157, 146), (207, 201, 192), (143, 138, 133), (182, 166, 154)]) / 255
    base = toni[caso.choice(7, n, p=[.24, .2, .17, .14, .1, .09, .06])] * (1 + caso.normal(0, .035, (n, 1)))
    vene = rumore(caso, N, 1.3, 8); macchie = rumore(caso, N, 5, 11); grana = rumore(caso, N, .8, 1.2)
    v = 1 + .035 * vene + .07 * macchie + .02 * grana - .26 * np.exp(-(d / 1.6) ** 2)
    alt = (caso.random(n) * 3.2)[chi] + .55 * macchie + .35 * vene + .05 * grana - 1.6 * np.exp(-(d / 2.4) ** 2)
    return M, base[chi] * v[..., None], normale(alt, .24), .8 - .04 * vene


DISEGNI = { 'terrazzo': terrazzo, 'zoccolo': zoccolo, 'spacco': spacco }


def pietra_bagno(img):
    """la foto di un muro a blocchi squadrati con i toni del bagno: contrasto più basso, grigio che va a zone verso il rosa e l'ocra"""
    a = np.asarray(img.convert('RGB'), dtype=np.float64) / 255; N = a.shape[0]; caso = np.random.default_rng(5)
    lum = a @ [.2126, .7152, .0722]; lum = lum - .55 * (sfoca(lum, (60, 60)) - lum.mean()); lum = np.clip(lum / lum.mean(), 0, 1.75)
    croma = a / (a.mean(-1, keepdims=True) + 1e-6)
    v = lum ** .5; v /= v.mean(); z = np.clip(rumore(caso, N, 45, 60) * .5 + .35, 0, 1)[..., None]
    tinta = np.array([172, 167, 163]) / 255 * (1 - z) + np.array([190, 171, 158]) / 255 * z
    return np.clip(tinta * v[..., None] * (1 + (croma - croma.mean((0, 1))) * .35), 0, 1)


def salva(nome, suff, a, q, lato=None):
    img = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    if lato: img = img.resize((lato, lato), Image.LANCZOS)
    img.save(os.path.join(RADICE, nome + '_' + suff + '.webp'), 'WEBP', quality=q, method=6)


def prepara_disegno(nome, cfg, indice):
    m, col, nrm, rgh = DISEGNI[cfg['disegno']]()
    salva(nome, 'col', col, 72); salva(nome, 'nrm', nrm, 70, 768); salva(nome, 'rgh', rgh, 60, 256)
    indice[nome] = { 'asset': 'disegnato in tools/texture.py', 'm': m }
    print(nome, '← disegno', cfg['disegno'], m, 'm')


def prepara_pietra(nome, cfg, indice):
    info = json.loads(scarica('https://api.polyhaven.com/files/' + cfg['asset']))
    foto = lambda k: Image.open(io.BytesIO(scarica(info[k]['1k']['jpg']['url'])))
    salva(nome, 'col', pietra_bagno(foto('Diffuse')), 72)
    salva(nome, 'nrm', np.asarray(foto('nor_gl').convert('RGB')) / 255, 72, 768); salva(nome, 'rgh', np.asarray(foto('Rough').convert('L')) / 255, 60, 256)
    indice[nome] = { 'asset': cfg['asset'], 'm': PIETRA_M }
    print(nome, '←', cfg['asset'], PIETRA_M, 'm')


PIETRA_M = 1.3      # più piccola del vero, così i blocchi sono alti 6-20 cm come nel bagno


def prepara(nome, cfg, indice):
    if 'disegno' in cfg: return prepara_disegno(nome, cfg, indice)
    if cfg.get('pietra'): return prepara_pietra(nome, cfg, indice)
    if cfg.get('posa'): return prepara_gres(nome, cfg, indice)
    info = json.loads(scarica('https://api.polyhaven.com/files/' + cfg['asset']))
    dims = json.loads(scarica('https://api.polyhaven.com/info/' + cfg['asset'])).get('dimensions', [1000, 1000])
    for suff, (chiave, lato, q) in MAPPE.items():
        img = Image.open(io.BytesIO(scarica(info[chiave]['1k']['jpg']['url'])))
        if suff == 'col': img = colore(img, cfg)
        elif suff == 'rgh': img = img.convert('L')
        else: img = img.convert('RGB')
        if suff == 'col' and 'neutro' in cfg: lato = 512
        img = img.resize((lato, lato), Image.LANCZOS)
        img.save(os.path.join(RADICE, nome + '_' + suff + '.webp'), 'WEBP', quality=q, method=6)
    indice[nome] = { 'asset': cfg['asset'], 'm': round(dims[0] / 1000, 3) }
    print(nome, '←', cfg['asset'], indice[nome]['m'], 'm')


def main():
    os.makedirs(RADICE, exist_ok=True)
    pi = os.path.join(RADICE, 'indice.json')
    indice = json.load(open(pi)) if os.path.exists(pi) else {}
    scelti = sys.argv[1:] or list(MATERIALI)
    for n in scelti: prepara(n, MATERIALI[n], indice)
    json.dump(dict(sorted(indice.items())), open(pi, 'w'), indent=1)


if __name__ == '__main__':
    main()
