# Turns docs/stealth-ui/out/raw/*.png into the final files: transparency (magenta key when needed), 16:9 crops,
# grid sheets sliced into pieces, then out/report.md and out/contact.png.
#   python docs/stealth-ui/tools/postprocess.py
import pathlib, re, sys
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
UI = HERE.parent
ROOT = UI.parent.parent
sys.path.insert(0, str(HERE))
from generate import parse  # noqa: E402

RAW = UI / 'out' / 'raw'


def has_alpha(im):
    if im.mode != 'RGBA': return False
    a = im.getchannel('A')
    hist = a.histogram()
    clear = sum(hist[:16]); total = im.width * im.height
    return clear > total * 0.05


def key_magenta(im):
    """flat magenta background -> alpha, with the pink fringe pulled out of the edges"""
    im = im.convert('RGBA'); px = im.load()
    w, h = im.size
    # the key colour is whatever the corners are (should be close to #FF00FF)
    cs = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    kr = sum(c[0] for c in cs) / 4; kg = sum(c[1] for c in cs) / 4; kb = sum(c[2] for c in cs) / 4
    if not (kr > 180 and kb > 180 and kg < 90): return None
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            # how magenta: strong red and blue, weak green
            m = min(r, b) - g
            d = ((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2) ** 0.5
            if d < 60: a = 0.0
            elif m > 60 and d < 160: a = min(1.0, (d - 60) / 100)
            else: a = 1.0
            if a < 1.0 and a > 0:
                # unmix the key colour
                r = int(max(0, min(255, (r - (1 - a) * kr) / a))); g = int(max(0, min(255, (g - (1 - a) * kg) / a))); b = int(max(0, min(255, (b - (1 - a) * kb) / a)))
            px[x, y] = (r, g, b, int(a * 255))
    return im


def crop_ratio(im, ratio):
    a, b = [float(v) for v in ratio.split(':')]
    w, h = im.size
    th = int(round(w * b / a))
    if th <= h:
        y0 = (h - th) // 2; return im.crop((0, y0, w, y0 + th))
    tw = int(round(h * a / b)); x0 = (w - tw) // 2
    return im.crop((x0, 0, x0 + tw, h))


def _components(mask):
    """4-connected blobs of a boolean mask (numpy-free): list of (pixel count, x0, y0, x1, y1, cx, cy, pixel set)"""
    w, h = mask.size
    px = mask.load()
    seen = bytearray(w * h)
    out = []
    for y in range(h):
        for x in range(w):
            if seen[y * w + x] or not px[x, y]: continue
            stack = [(x, y)]; seen[y * w + x] = 1; pts = []
            while stack:
                u, v = stack.pop(); pts.append((u, v))
                for a, b in ((u + 1, v), (u - 1, v), (u, v + 1), (u, v - 1)):
                    if 0 <= a < w and 0 <= b < h and not seen[b * w + a] and px[a, b]:
                        seen[b * w + a] = 1; stack.append((a, b))
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
            out.append((len(pts), min(xs), min(ys), max(xs) + 1, max(ys) + 1, sum(xs) / len(xs), sum(ys) / len(ys), pts))
    return out


def _seams(alpha, n, axis, span):
    """cut lines between cells, each moved to the emptiest line within 15% of a cell of the even split"""
    import itertools
    w, h = alpha.size
    px = alpha.load()
    L = w if axis == 0 else h
    cuts = [0]
    for i in range(1, n):
        c = int(i * L / n); r = int(span * 0.15)
        best, bv = c, None
        for t in range(max(1, c - r), min(L - 1, c + r)):
            v = sum(px[t, y] for y in range(0, h, 2)) if axis == 0 else sum(px[x, t] for x in range(0, w, 2))
            if bv is None or v < bv: best, bv = t, v
        cuts.append(best)
    cuts.append(L)
    return cuts


def slice_seams(im, cols, rows, names, out):
    im = im.convert('RGBA'); a = im.getchannel('A')
    w, h = im.size
    xs = _seams(a, cols, 0, w / cols); ys = _seams(a, rows, 1, h / rows)
    pieces, problems = [], []
    for i, name in enumerate(names):
        cx, cy = i % cols, i // cols
        cell = im.crop((xs[cx], ys[cy], xs[cx + 1], ys[cy + 1]))
        bb = cell.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
        if not bb: problems.append('empty cell %s' % name); continue
        p = out.with_name('%s-%s.png' % (out.stem, name))
        cell.crop(bb).save(p); pieces.append(p)
    return pieces, problems


def slice_grid(im, spec, out):
    """Each piece is the set of blobs whose centre lies in its grid cell, so a piece that spills over its cell line is
    still cut whole. Only blobs that really run into each other are reported."""
    m = re.match(r'(\d+)x(\d+)\s+(.*)', spec)
    cols, rows, names = int(m.group(1)), int(m.group(2)), [n.strip() for n in m.group(3).split(',')]
    im = im.convert('RGBA')
    w, h = im.size; cw, ch = w / cols, h / rows
    k = 4                                              # find blobs on a quarter-size mask
    small = im.getchannel('A').resize((max(1, w // k), max(1, h // k)), Image.BILINEAR).point(lambda v: 255 if v > 24 else 0)
    blobs = [b for b in _components(small) if b[0] >= 6]
    total = sum(b[0] for b in blobs) or 1
    owner = {}
    for b in blobs:
        cell = min(cols - 1, int(b[5] * k / cw)) + cols * min(rows - 1, int(b[6] * k / ch))
        owner.setdefault(cell, []).append(b)
    problems, pieces = [], []
    alpha = im.getchannel('A')
    for i, name in enumerate(names):
        bs = owner.get(i, [])
        if not bs or sum(b[0] for b in bs) < total * 0.002:
            problems.append('empty cell %s' % name); continue
        # a blob reaching well into two cells means two pieces are joined
        for b in bs:
            if b[3] * k - b[1] * k > cw * 1.15 or b[4] * k - b[2] * k > ch * 1.15:
                problems.append('%s is joined to a neighbour' % name); break
        x0 = min(b[1] for b in bs) * k; y0 = min(b[2] for b in bs) * k
        x1 = max(b[3] for b in bs) * k; y1 = max(b[4] for b in bs) * k
        # keep only this piece's pixels (a neighbour's spill inside the box is cleared)
        keep = Image.new('L', small.size, 0)
        kp = keep.load()
        for b in bs:
            for (u, v) in b[7]: kp[u, v] = 255
        from PIL import ImageFilter
        keep = keep.filter(ImageFilter.MaxFilter(5)).resize((w, h), Image.BILINEAR).point(lambda v: 255 if v > 0 else 0)
        piece = im.copy()
        piece.putalpha(Image.composite(alpha, Image.new('L', (w, h), 0), keep))
        pad = int(max(x1 - x0, y1 - y0) * 0.04)
        bb = (max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad))
        p = out.with_name('%s-%s.png' % (out.stem, name))
        piece.crop(bb).save(p); pieces.append(p)
    if problems:
        # pieces whose edges or shadows meet: cut along the emptiest lines instead
        pieces, p2 = slice_seams(im, cols, rows, names, out)
        problems = ['pieces meet; cut along the emptiest line between them'] + p2
    return pieces, problems


def checker(size, s=16):
    im = Image.new('RGB', size, (40, 44, 52)); d = ImageDraw.Draw(im)
    for y in range(0, size[1], s):
        for x in range(0, size[0], s):
            if (x // s + y // s) % 2: d.rectangle((x, y, x + s - 1, y + s - 1), fill=(56, 60, 70))
    return im


def main():
    _, jobs = parse()
    rows, thumbs = [], []
    for j in jobs:
        src = RAW / (j['id'] + '.png')
        out = ROOT / j['out']
        # production art: full size goes to docs/stealth-ui/out/final; the game loads WebP copies (webify.py)
        if j['out'].startswith('public/ui/'): out = UI / 'out' / 'final' / j['out'][len('public/ui/'):]
        if not src.exists():
            rows.append((j['id'], 'MISSING', 'not generated')); continue
        im = Image.open(src); im.load()
        status, notes = 'OK', []
        if j.get('background') == 'transparent':
            if not has_alpha(im):
                k = key_magenta(im)
                if k is None: status = 'FAIL'; notes.append('no transparency and no flat magenta to key out')
                else: im = k; notes.append('magenta keyed')
        else:
            im = im.convert('RGB')
        if j.get('crop'): im = crop_ratio(im, j['crop'])
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out)
        if j.get('grid') and status == 'OK':
            pieces, problems = slice_grid(im, j['grid'], out)
            notes.append('%d pieces' % len(pieces))
            if problems: status = 'FAIL'; notes += problems
        rows.append((j['id'], status, '; '.join(notes) or '-'))
        t = im.copy(); t.thumbnail((360, 240))
        thumbs.append((j['id'], status, t))
    # contact sheet
    cols = 4; W, H = 380, 280
    sheet = Image.new('RGB', (cols * W, ((len(thumbs) + cols - 1) // cols) * H), (12, 14, 18)); d = ImageDraw.Draw(sheet)
    for i, (jid, st, t) in enumerate(thumbs):
        x, y = (i % cols) * W + 10, (i // cols) * H + 10
        bg = checker(t.size) if t.mode == 'RGBA' else None
        if bg: bg.paste(t, (0, 0), t); sheet.paste(bg, (x, y))
        else: sheet.paste(t, (x, y))
        d.text((x, y + 246), '%s  %s' % (jid, st), fill=(230, 237, 243) if st == 'OK' else (255, 74, 61))
    sheet.save(UI / 'out' / 'contact.png')
    rep = ['# UI generation report', '', '| job | status | notes |', '|---|---|---|'] + ['| %s | %s | %s |' % r for r in rows]
    rep += ['', 'Contact sheet: `docs/stealth-ui/out/contact.png`', '']
    (UI / 'out' / 'report.md').write_text('\n'.join(rep), encoding='utf-8')
    print('\n'.join(rep))


if __name__ == '__main__':
    main()
    import runpy
    runpy.run_path(str(HERE / 'webify.py'))
