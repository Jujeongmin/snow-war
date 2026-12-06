# Game copies of the UI art: the full-size PNGs stay in docs/stealth-ui/out/final, the game loads small WebP
# copies from public/ui (each at about twice the size it is drawn at). Run after postprocess.py:
#   python docs/stealth-ui/tools/webify.py
import glob, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'out', 'final')
DST = os.path.join(HERE, '..', '..', '..', 'public', 'ui')
# longest side in pixels, by name prefix; sheets (whole grids) are not used by the game
SIZE = [('tinsel-', 256), ('icons-', 128), ('pad-', 224), ('badges-', 192), ('awareness-', 128), ('logo', 1100),
        ('bigred', 900), ('dossier-photos-', 520), ('paper-', 520), ('emblem', 192), ('loading', 1600), ('cover-wide', 1600)]
SKIP = {'awareness', 'badges', 'icons-actions', 'icons-mission', 'pad', 'paper', 'tinsel', 'dossier-photos', 'cover-square'}

os.makedirs(DST, exist_ok=True)
for f in sorted(glob.glob(os.path.join(SRC, '*.png'))):
    n = os.path.splitext(os.path.basename(f))[0]
    if n in SKIP: continue
    s = next((v for k, v in SIZE if n.startswith(k)), 512)
    im = Image.open(f).convert('RGBA')
    im.thumbnail((s, s), Image.LANCZOS)
    out = os.path.join(DST, n + '.webp')
    opaque = im.getchannel('A').getextrema()[0] == 255
    im.save(out, 'WEBP', quality=88 if opaque else 92, method=6)
    print(n, im.size, os.path.getsize(out) // 1024, 'KB')
