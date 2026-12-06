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


def slice_grid(im, spec, out):
    m = re.match(r'(\d+)x(\d+)\s+(.*)', spec)
    cols, rows, names = int(m.group(1)), int(m.group(2)), [n.strip() for n in m.group(3).split(',')]
    w, h = im.size; cw, ch = w / cols, h / rows
    problems, pieces = [], []
    a = im.getchannel('A') if im.mode == 'RGBA' else None
    for i, name in enumerate(names):
        cx, cy = i % cols, i // cols
        box = (int(cx * cw), int(cy * ch), int((cx + 1) * cw), int((cy + 1) * ch))
        cell = im.crop(box)
        bb = cell.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox() if a else cell.getbbox()
        if not bb:
            problems.append('empty cell %s' % name); continue
        if bb[0] <= 1 or bb[1] <= 1 or bb[2] >= cell.width - 1 or bb[3] >= cell.height - 1:
            problems.append('%s touches its cell edge (may overlap a neighbour)' % name)
        pad = int(max(bb[2] - bb[0], bb[3] - bb[1]) * 0.06)
        bb = (max(0, bb[0] - pad), max(0, bb[1] - pad), min(cell.width, bb[2] + pad), min(cell.height, bb[3] + pad))
        p = out.with_name('%s-%s.png' % (out.stem, name))
        cell.crop(bb).save(p); pieces.append(p)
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
