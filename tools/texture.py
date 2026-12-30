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
    'cotto':    { 'asset': 'terracotta_floor_tiles', 'media': (196, 140, 112) },
    'cemento':  { 'asset': 'concrete_floor_01', 'neutro': .78 },
    'esterno':  { 'asset': 'concrete_tiles', 'neutro': .8 },
    'intonaco': { 'asset': 'white_plaster_02', 'neutro': .93, 'contrasto': .35 },
    'pietra':   { 'asset': 'marble_01' },
    'mattoni':  { 'asset': 'brick_wall_13', 'neutro': .75 },
    'mosaico':  { 'asset': 'marble_mosaic_tiles' },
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


def prepara(nome, cfg, indice):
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
