#!/usr/bin/env python
"""
Generuje responsywne warianty WebP + manifest wymiarów.

Uruchomienie:
    python tools/images.py            # tylko brakujące warianty
    python tools/images.py --force    # nadpisz wszystkie warianty

Wynik:
    <katalog oryginału>/<nazwa>-<szerokość>.webp   (WebP q78, method 6)
    data/image-manifest.json                       (ścieżka publiczna -> wymiary + warianty)

Dlaczego Python: Pillow jest już dostępny w środowisku projektu (sharp nie jest
zależnością produkcyjną). Skrypt jest jednorazowy/CI — nie działa w runtime.
"""
from PIL import Image
import os, sys, json, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LADDER = [96, 200, 400, 800, 1200, 1600]
MAX_WIDTH = 1600
QUALITY = 78
FORCE = '--force' in sys.argv

SOURCES = [
    ('public/images', '/images'),
    ('content/guides', '/guides'),
    ('content/traeleksikon', '/traeleksikon'),
    ('content/faq', '/faq'),
]


def widths_for(natural):
    widths = [w for w in LADDER if w < natural and w <= MAX_WIDTH]
    if natural <= MAX_WIDTH:
        widths.append(natural)
    elif not widths:
        widths.append(MAX_WIDTH)
    return sorted(set(widths))


def main():
    manifest = {}
    created = skipped = 0
    saved_bytes = 0

    for rel_dir, url_prefix in SOURCES:
        abs_dir = os.path.join(ROOT, rel_dir)
        if not os.path.isdir(abs_dir):
            continue
        files = []
        for ext in ('*.jpg', '*.jpeg', '*.png'):
            files += glob.glob(os.path.join(abs_dir, '**', ext), recursive=True)
            files += glob.glob(os.path.join(abs_dir, '**', ext.upper()), recursive=True)

        for path in sorted(set(files)):
            rel = os.path.relpath(path, abs_dir).replace('\\', '/')
            url = url_prefix + '/' + rel
            orig_bytes = os.path.getsize(path)
            try:
                im = Image.open(path)
            except Exception as exc:  # pragma: no cover
                print('SKIP (nie mogę otworzyć):', url, exc)
                continue
            natural_w, natural_h = im.size
            has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
            work = im.convert('RGBA' if has_alpha else 'RGB')

            made = []
            for w in widths_for(natural_w):
                h = max(1, round(natural_h * w / natural_w))
                out_path = os.path.splitext(path)[0] + f'-{w}.webp'
                if os.path.exists(out_path) and not FORCE:
                    skipped += 1
                    made.append(w)
                    continue
                variant = work if w == natural_w else work.resize((w, h), Image.LANCZOS)
                variant.save(out_path, 'WEBP', quality=QUALITY, method=6)
                created += 1
                made.append(w)
                saved_bytes += orig_bytes - os.path.getsize(out_path)

            manifest[url] = {
                'w': natural_w,
                'h': natural_h,
                'widths': made,
                'bytes': orig_bytes,
            }

    out = os.path.join(ROOT, 'data', 'image-manifest.json')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, indent=1, sort_keys=True)
        fh.write('\n')

    print(f'obrazy w manifeście: {len(manifest)}')
    print(f'warianty utworzone:   {created}')
    print(f'warianty pominięte:   {skipped}')
    print(f'manifest:             {os.path.relpath(out, ROOT)}')


if __name__ == '__main__':
    main()