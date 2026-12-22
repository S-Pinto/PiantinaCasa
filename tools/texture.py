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
«media»:  colore medio voluto (RGB 0-255): la foto viene schiarita o scurita canale per canale fino a quello.
"""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image

RADICE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')

# nome usato nella piantina → asset di Poly Haven e trattamento
MATERIALI = {
    # (i parquet restano disegnati a codice, come il ciliegio vero di casa: textures.js ne ricava anche il rilievo)
    'gres':     { 'asset': 'laminate_floor_02' },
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


def prepara(nome, cfg, indice):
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
