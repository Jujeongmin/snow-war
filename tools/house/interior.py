# Inside the house: mouldings, doors, windows, the stair, the fireplace. Furniture and dressing are in furniture.py.
import math, random
import bpy, bmesh
from mathutils import Vector
from lib import G, mat, emit, box, rbox, place, lathe, sweep, cyl, sphere, join, jitter, displace_noise, subsurf, coll, obj_from_bm, bm_box, fix_normals
import shell, furniture

F = 3.0
TRIM = 0xe3dccb
WOOD_D = 0x4a2f20
rng = random.Random(11)

GLOW = []          # bulbs the game draws itself: (x, y, z, r, (r, g, b), twinkle)
BAKE_ONLY = []     # emitters for the bake, not exported


def trim(rough=0.45):
    return mat('paint', TRIM, rough)


# ------------------------------------------------------------------------------------------------ profiles (u = out of the wall, v = up)
SKIRT = [(-0.01, 0), (0.017, 0), (0.017, 0.095), (0.012, 0.108), (0.012, 0.118), (0.007, 0.128), (0.0, 0.132), (-0.01, 0.132)]
CROWN = [(-0.01, 0.0), (-0.01, -0.12), (0.006, -0.12), (0.006, -0.105), (0.018, -0.095), (0.034, -0.07), (0.05, -0.04),
         (0.062, -0.026), (0.075, -0.018), (0.082, -0.008), (0.09, 0.0)]
RAIL = [(-0.01, -0.035), (0.01, -0.035), (0.02, -0.022), (0.024, -0.005), (0.02, 0.012), (0.012, 0.022), (-0.01, 0.022)]
CASING = [(0.0, -0.01), (0.0, 0.075), (0.01, 0.075), (0.016, 0.06), (0.018, 0.04), (0.02, 0.012), (0.024, 0.0), (0.024, -0.01)]


def offset_path(pts, d):
    """move a chain sideways (towards the room) by d"""
    out = []
    n = len(pts)
    for i, p in enumerate(pts):
        a = Vector(pts[max(i - 1, 0)]); b = Vector(pts[min(i + 1, n - 1)])
        t = (b - a).normalized(); s = Vector((t.z, 0, -t.x))
        s = Vector((-t.z, 0, t.x)) * -1
        out.append(tuple(Vector(p) + s * d))
    return out


def mouldings(sh):
    parts = []
    for pts, mname in shell.chains(sh, 'floor'):
        if len(pts) < 2: continue
        parts.append(sweep('skirt', SKIRT, pts, trim()))
    for pts, mname in shell.chains(sh, 'ceil'):
        if len(pts) < 2: continue
        parts.append(sweep('crown', CROWN, pts, trim()))
    # dado: panelling to rail height in the living room and the hall
    papers = {'p20_%06x' % shell.C['living'], 'p20_%06x' % shell.C['hall']}
    for pts, mname in shell.chains(sh, 'floor'):
        if mname not in papers or pts[0][1] > 1: continue
        up = [(x, 0.9, z) for x, y, z in pts]
        parts.append(sweep('rail', RAIL, up, trim()))
        for a, b in zip(pts, pts[1:]):
            wainscot(parts, Vector(a), Vector(b), mname)
    return join(parts, 'mouldings')


def wainscot(parts, a, b, mname):
    L = (b - a).length
    if L < 0.25: return
    t = (b - a) / L; s = Vector((-t.z, 0, t.x))       # the room side: t x up
    pm = mat('paint', 0xd8cfbd, 0.5)

    def slab(u0, u1, y0, y1, d0, d1, m):
        p = [a + t * u0 + s * d0, a + t * u1 + s * d0, a + t * u1 + s * d1, a + t * u0 + s * d1]
        x0 = min(q.x for q in p); x1 = max(q.x for q in p); z0 = min(q.z for q in p); z1 = max(q.z for q in p)
        parts.append(box('wsc', x0, x1, y0, y1, z0, z1, m, bevel=0.002, seg=1))
    slab(0, L, 0.13, 0.87, -0.005, 0.006, pm)
    n = max(1, round(L / 0.62)); w = L / n
    for i in range(n + 1):
        u = i * w
        slab(max(0, u - 0.035), min(L, u + 0.035), 0.2, 0.8, 0.0, 0.012, trim(0.5))
    slab(0, L, 0.13, 0.2, 0.0, 0.014, trim(0.5)); slab(0, L, 0.8, 0.87, 0.0, 0.014, trim(0.5))
    for i in range(n):
        u0, u1 = i * w + 0.07, (i + 1) * w - 0.07
        if u1 - u0 < 0.1: continue
        slab(u0, u1, 0.26, 0.74, 0.006, 0.016, pm)


# ------------------------------------------------------------------------------------------------ doors
def casing_frame(x, z, w, top, axis, base=0.0, faces=(1, -1), wall_t=0.3):
    """architrave round an opening centred at (x, z) in a wall running along `axis` ('x' or 'z')"""
    parts = []
    for sgn in faces:
        off = wall_t / 2
        # the opening in local terms: along u from -w/2..w/2, up to top
        def P(u, y, d):
            return (x + u, base + y, z + sgn * (off + d)) if axis == 'x' else (x + sgn * (off + d), base + y, z + u)
        prof = [(p[0], p[1]) for p in CASING]
        # sweep up the left jamb, across the head, down the right: path on the wall face
        h = top
        pts = [P(-w / 2 - 0.0, 0, 0), P(-w / 2, h, 0), P(w / 2, h, 0), P(w / 2, 0, 0)]
        # the profile's u must point away from the opening: sweep's side = t x n_wall; with the wall normal as 'up'
        nrm = (0, 0, sgn) if axis == 'x' else (sgn, 0, 0)
        tf = sgn if axis == 'x' else -sgn          # +1 when the sweep's side points into the opening
        ob = sweep('casing', [(-tf * (0.075 - p[1]), p[0]) for p in CASING], pts, trim(), up=nrm)
        parts.append(ob)
        # plinth blocks
        for u in (-w / 2 - 0.06, w / 2 + 0.06):
            cx, cy, cz = P(u, 0, 0.012)
            if axis == 'x': parts.append(box('plinth', cx - 0.045, cx + 0.045, base, base + 0.16, cz - 0.014, cz + 0.014, trim(0.5), bevel=0.003, seg=1))
            else: parts.append(box('plinth', cx - 0.014, cx + 0.014, base, base + 0.16, cz - 0.045, cz + 0.045, trim(0.5), bevel=0.003, seg=1))
    return parts


def panel_door(w, h, t, color, glass=False):
    """a four-panel door leaf in local coords: hinge edge at x=0, leaf along +x, faces ±z"""
    m = mat('paint', color, 0.45)
    md = mat('paint', shade(color, 0.86), 0.45)
    parts = [box('leaf', 0, w, 0, h, -t / 2 + 0.008, t / 2 - 0.008, md, bevel=0.002, seg=1)]
    st = 0.11
    for s in (-1, 1):
        z0, z1 = (t / 2 - 0.012, t / 2) if s > 0 else (-t / 2, -t / 2 + 0.012)
        for (x0, x1, y0, y1) in [(0, st, 0, h), (w - st, w, 0, h), (st, w - st, h - st, h), (st, w - st, 0, 0.2),
                                 (st, w - st, h * 0.55 - 0.05, h * 0.55 + 0.05), (w / 2 - st / 2, w / 2 + st / 2, 0.2, h - st)]:
            parts.append(box('st', x0, x1, y0, y1, z0, z1, m, bevel=0.003, seg=1))
        # raised fields
        for (x0, x1, y0, y1) in [(st + 0.02, w / 2 - st / 2 - 0.02, 0.22, h * 0.55 - 0.07), (w / 2 + st / 2 + 0.02, w - st - 0.02, 0.22, h * 0.55 - 0.07),
                                 (st + 0.02, w / 2 - st / 2 - 0.02, h * 0.55 + 0.07, h - st - 0.02), (w / 2 + st / 2 + 0.02, w - st - 0.02, h * 0.55 + 0.07, h - st - 0.02)]:
            if glass and y0 > h * 0.5:
                parts.append(box('gl', x0, x1, y0, y1, -0.004, 0.004, mat('paint', 0x26303c, 0.1)))
                continue
            zz = (t / 2 - 0.012, t / 2 - 0.004) if s > 0 else (-t / 2 + 0.004, -t / 2 + 0.012)
            parts.append(box('fld', x0, x1, y0, y1, zz[0], zz[1], m, bevel=0.006, seg=1))
    # knob, both sides
    brass = mat('metal', 0xb8933e, 0.3)
    for s in (-1, 1):
        k = lathe('knob', [(0.0, 0), (0.025, 0), (0.025, 0.006), (0.008, 0.012), (0.008, 0.04), (0.026, 0.05), (0.03, 0.062), (0.022, 0.07), (0.0, 0.072)], brass, 14)
        place(k, w - 0.07, 0.98, s * (t / 2), pitch=s * math.pi / 2)
        parts.append(k)
    return join(parts, 'door')


def shade(h, k):
    r, g, b = (h >> 16) & 255, (h >> 8) & 255, h & 255
    return (min(255, int(r * k)) << 16) | (min(255, int(g * k)) << 8) | min(255, int(b * k))


def doors():
    parts = []
    # openings in the inside walls: (x, z, width, top, axis, base, leaf: None | (angle, colour))
    ops = [
        (1.0, -0.1, 2.6, 2.3, 'z', 0.0, None),               # living | hall arch
        (3.5, -3.3, 1.0, 2.15, 'z', 0.0, (1.7, 0xe0d8c8)),    # hall | kitchen
        (1.0, -1.2, 0.9, 2.1, 'z', F, (-1.25, 0xe8e0d2)),     # Mina's door, ajar
        (1.0, 1.45, 0.9, 2.1, 'z', F, (0.0, 0xe8e0d2)),       # parents', shut
        (3.5, -3.15, 0.9, 2.1, 'z', F, (1.9, 0xe8e0d2)),      # bathroom, open
    ]
    for x, z, w, top, axis, base, leaf in ops:
        parts += casing_frame(x, z, w, top, axis, base)
        if leaf:
            ang, col = leaf
            d = panel_door(w - 0.02, top - 0.01, 0.04, col)
            # hinge at the north jamb, the leaf swings into the room on the -x side
            hx, hz = (x if ang == 0 else x + 0.1 if ang > 0 else x - 0.1), z - w / 2 + 0.01
            place(d, hx, base, hz, yaw=-math.pi / 2 + ang)
            parts.append(d)
    # front door (south wall, hall) and back door (east wall, kitchen), set in the outer wall
    fd = panel_door(0.88, 2.14, 0.05, 0x2c4636)
    place(fd, 1.21, 0.0, 4.80); parts.append(fd)
    parts += casing_frame(1.65, 4.85, 0.9, 2.15, 'x', 0.0, faces=(-1,))
    bd = panel_door(0.98, 2.09, 0.05, 0xd8d0c0, glass=True)
    place(bd, 6.82, 0.0, 2.51, yaw=-math.pi / 2); parts.append(bd)
    parts += casing_frame(6.85, 3.0, 1.0, 2.1, 'z', 0.0, faces=(-1,))
    # jamb linings for the outer door openings
    m = trim()
    parts.append(box('jamb', 1.2, 2.1, 2.15, 2.17, 4.7, 5.0, m))
    parts.append(box('thr', 1.18, 2.12, -0.01, 0.015, 4.7, 5.02, mat('wood', 0x5a3a24, 0.5), bevel=0.004, seg=1))
    parts.append(box('thr', 6.7, 7.02, -0.01, 0.015, 2.48, 3.52, mat('wood', 0x5a3a24, 0.5), bevel=0.004, seg=1))
    # a wreath inside the front door
    wr = wreath(0.2)
    place(wr, 1.65, 1.62, 4.74, pitch=math.pi / 2); parts.append(wr)
    return join(parts, 'doors')


def wreath(r):
    parts = []
    g = mat('needles', 0x1d3a25)
    for i in range(36):
        a = i / 36 * math.tau
        s = sphere('wr', math.cos(a) * r, 0, math.sin(a) * r, 0.055, g, 1.1, 0.7, 1.2, segs=8, rings=5)
        jitter(s, 0.008, i)
        parts.append(s)
    for i in range(9):
        a = i / 9 * math.tau + 0.2
        parts.append(sphere('berry', math.cos(a) * r * 1.05, 0.05, math.sin(a) * r * 1.05, 0.018, mat('paint', 0xa01822, 0.3), segs=8, rings=5))
    bow = rbox('bow', 0, 0.04, r + 0.02, 0.12, 0.03, 0.07, 0.012, mat('fabric', 0xa01822), seg=2)
    parts.append(bow)
    o = join(parts, 'wreath')
    for p in o.data.polygons: p.use_smooth = True
    return o


# ------------------------------------------------------------------------------------------------ windows
def windows(level):
    parts = []
    for o in level['map']['obstacles']:
        if o['kind'] != 'box' or o['tag'] != 'glass': continue
        x0, x1, y0, y1, s = o['x'] - o['hw'], o['x'] + o['hw'], o['y0'], o['h'], (1 if o['z'] > 0 else -1)
        parts += window(x0, x1, y0, y1, s, level)
    return join(parts, 'windows')


def window(x0, x1, y0, y1, s, level):
    """frame, sashes and bars at the glass, a stool and apron inside, casing, curtains, a radiator under it"""
    P = []
    m = trim(0.4)
    zg = s * 4.85           # glass plane
    zi = s * 4.7            # inside face of the wall
    zo = s * 5.0
    w = x1 - x0; xm = (x0 + x1) / 2; ym = (y0 + y1) / 2
    fr = 0.055

    def zb(a, b):          # depth band measured inward from the glass
        za, zb_ = zg - s * a, zg - s * b
        return min(za, zb_), max(za, zb_)
    # outer frame on the glass plane
    for (a0, a1, b0, b1) in [(x0, x1, y1 - fr, y1), (x0, x1, y0, y0 + fr), (x0, x0 + fr, y0 + fr, y1 - fr), (x1 - fr, x1, y0 + fr, y1 - fr)]:
        P.append(box('wf', a0, a1, b0, b1, *zb(-0.035, 0.035), m, bevel=0.004, seg=1))
    # two sashes, the lower one in front: meeting rail
    P.append(box('mr', x0 + fr, x1 - fr, ym - 0.03, ym + 0.03, *zb(-0.025, 0.045), m, bevel=0.004, seg=1))
    # glazing bars: three lights across each sash, the panes taller than wide
    nb = 2 if w > 1.0 else 1
    for i in range(1, nb + 1):
        bx = x0 + fr + (w - 2 * fr) * i / (nb + 1)
        for (b0, b1) in ((y0 + fr, ym - 0.03), (ym + 0.03, y1 - fr)):
            P.append(box('bar', bx - 0.013, bx + 0.013, b0, b1, *zb(-0.012, 0.012), m, bevel=0.003, seg=1))
    for yy in ((y0 + fr + ym) / 2, (ym + y1 - fr) / 2):
        if y1 - y0 > 0.9:
            P.append(box('bar', x0 + fr, x1 - fr, yy - 0.011, yy + 0.011, *zb(-0.01, 0.01), m, bevel=0.003, seg=1))
    # stool (inside sill) and apron
    za, zb2 = sorted((zi - s * 0.05, zg))
    P.append(box('stool', x0 - 0.07, x1 + 0.07, y0 - 0.035, y0, za, zb2, m, bevel=0.006, seg=2))
    za, zb2 = sorted((zi, zi - s * 0.016))
    P.append(box('apron', x0 - 0.03, x1 + 0.03, y0 - 0.13, y0 - 0.035, za, zb2, m, bevel=0.004, seg=1))
    # casing round the inside of the opening
    nrm = (0, 0, -s)
    pts = [(x0, y0, zi), (x0, y1, zi), (x1, y1, zi), (x1, y0, zi)]
    if s < 0: pts = pts[::-1]
    P.append(sweep('wcase', [(0.075 - p[1], p[0]) for p in CASING], pts, m, up=nrm))
    # outside: casing, sill with snow, shutters (done in exterior.py, which knows the siding)
    room = shell.room_at(xm, y0, zi - s * 0.5)
    if room and room != 'bath':
        P += curtains(x0, x1, y0, y1, s, room)
    if room in ('living', 'mina', 'kitchen', 'hall', 'parents') and y0 < 4.1 and not (room == 'kitchen' and s < 0):
        P.append(radiator(xm, (y0 - 1.0) + (0 if y0 < 2 else 0), zi, s, min(w, 1.1), base=0.0 if y0 < 2 else F))
    return P


def curtains(x0, x1, y0, y1, s, room):
    col = {'mina': 0xe7c6cf, 'kitchen': 0xd9cfaa, 'living': 0x7d2527, 'parents': 0x56627a, 'hall': 0xc9bfa8}.get(room, 0xc8c0b0)
    P = []
    zi = s * 4.7
    zc = zi - s * 0.1
    top = y1 + 0.28
    base = 0.0 if y0 < 2 else F
    bottom = base + 0.03 if room in ('living', 'parents', 'mina') else y0 - 0.15
    # pole and finials
    wm = mat('wood', WOOD_D, 0.5)
    pole = cyl('pole', 0, 0, 0, 0.014, 0.014, (x1 - x0) + 0.7, wm, 10)
    place(pole, x0 - 0.35, top, zc, roll=-math.pi / 2)
    P.append(pole)
    for xx in (x0 - 0.37, x1 + 0.37):
        P.append(sphere('fin', xx, top, zc, 0.028, wm, segs=10, rings=7))
    for xx in (x0 - 0.2, x1 + 0.2):
        za, zb = sorted((zi, zc))
        P.append(box('brk', xx - 0.012, xx + 0.012, top - 0.03, top + 0.005, za, zb, mat('metal', 0x3a3430, 0.4)))
    # two drawn-back panels: pleats gathered by a tie-back at sill height
    for side in (-1, 1):
        edge = x0 - 0.3 if side < 0 else x1 + 0.3
        width = 0.42
        P.append(drape(edge, width, side, top - 0.02, bottom, zc, s, col, y0 + 0.1 if y0 < 2 else y0 + 0.05))
    return P


def drape(edge, width, side, top, bottom, zc, s, col, tie_y):
    nu, nv = 22, 14
    bm = bmesh.new()
    rows = []
    for j in range(nv + 1):
        v = j / nv
        y = top + (bottom - top) * v
        # gathered at the tie-back, flaring below it
        tie = (top - tie_y) / (top - bottom)
        if v < tie: k = 1 - 0.55 * (v / tie) ** 1.4
        else: k = 0.45 + 0.35 * ((v - tie) / (1 - tie)) ** 0.8
        row = []
        for i in range(nu + 1):
            u = i / nu
            x = edge - side * width * k * u if side > 0 else edge + width * k * u
            x = edge + (-side) * width * k * u
            amp = 0.028 * (0.6 + 0.4 * (1 - abs(v - tie) * 1.2))
            d = math.sin(u * math.pi * 7) * amp + 0.006 * math.sin(v * 9 + u * 3)
            row.append(bm.verts.new(G(x, y, zc - s * d)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(nu):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for f in bm.faces: f.smooth = True
    # give it thickness so both sides bake
    ob = obj_from_bm('drape', bm, [mat('fabric', col)])
    md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = 0.008
    from lib import apply_mods
    apply_mods(ob)
    fix_ob_normals(ob)
    return ob


def fix_ob_normals(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()


def radiator(xm, _y, zi, s, w, base=0.0):
    """cast-iron column radiator standing under the window"""
    m = mat('metal', 0xd8d2c4, 0.5)
    parts = []
    n = max(6, int(w / 0.065))
    d = 0.11
    zc = zi - s * (0.04 + d / 2)
    for i in range(n):
        x = xm - w / 2 + (i + 0.5) * w / n
        parts.append(rbox('col', x, base + 0.42, zc, w / n * 0.8, 0.56, d, 0.02, m, seg=2))
    parts.append(rbox('top', xm, base + 0.67, zc, w, 0.04, d * 0.7, 0.015, m, seg=2))
    parts.append(rbox('bot', xm, base + 0.17, zc, w, 0.04, d * 0.7, 0.015, m, seg=2))
    for xx in (xm - w / 2 + 0.05, xm + w / 2 - 0.05):
        parts.append(cyl('foot', xx, base, zc, 0.018, 0.018, 0.15, m, 8))
    v = cyl('valve', xm + w / 2 + 0.04, base + 0.16, zc, 0.016, 0.016, 0.1, mat('metal', 0xb8933e, 0.3), 8)
    parts.append(v)
    return join(parts, 'radiator')


# ------------------------------------------------------------------------------------------------ stairs
def stairs(level):
    P = []
    steps = sorted([o for o in level['map']['obstacles'] if o['tag'] == 'stair'], key=lambda o: o['h'])
    x0, x1 = 2.13, 3.35
    tread = mat('wood', 0x6b4329, 0.45)
    paint = trim(0.45)
    runner = mat('carpet', 0x6a2228)
    prev = 0.0
    for o in steps:
        z0, z1, top = o['z'] - o['hd'], o['z'] + o['hd'], o['h']
        # tread with a rounded nosing over the riser (the flight climbs north, so the nosing faces +z)
        P.append(box('tread', x0 - 0.02, x1, top - 0.03, top, z0, z1 + 0.025, tread, bevel=0.01, seg=2))
        P.append(box('riser', x0, x1, prev, top - 0.03, z1 - 0.02, z1, paint, bevel=0.002, seg=1))
        # a runner down the middle, held by brass rods
        P.append(box('run', 2.42, 3.08, top, top + 0.008, z0, z1 + 0.03, runner, bevel=0.003, seg=1))
        P.append(box('runr', 2.42, 3.08, prev + 0.03, top, z1 + 0.02, z1 + 0.03, runner))
        rod = cyl('rod', 0, 0, 0, 0.006, 0.006, 0.72, mat('metal', 0xb8933e, 0.3), 8)
        place(rod, 2.39, prev + 0.035, z1 + 0.035, roll=-math.pi / 2); P.append(rod)
        prev = top
    # the nosing line: (z 3.85, y 0.6) .. (z 0.01, y 3.0)
    def Y(z): return 0.6 + (3.85 - z) * 0.625
    def prism(q, xa, xb, m, name):
        bm = bmesh.new()
        vs = [[bm.verts.new(G(xx, y, z)) for z, y in q] for xx in (xa, xb)]
        bm.faces.new(vs[0]); bm.faces.new(list(reversed(vs[1])))
        for i in range(len(q)):
            j = (i + 1) % len(q)
            bm.faces.new((vs[0][i], vs[0][j], vs[1][j], vs[1][i]))
        fix_normals(bm)
        return obj_from_bm(name, bm, [m])
    # the open side: a closed string, the triangle under the flight boarded and panelled
    P.append(prism([(4.75, 0.0), (4.75, 0.42), (3.85, 0.42), (3.85, 0.74), (0.01, 3.14), (-0.5, 3.14), (-0.5, 0.0)], x0 - 0.05, x0 - 0.005, paint, 'string'))
    pm = mat('paint', 0xd8cfbd, 0.5)
    zs = [3.75, 2.6, 1.45, 0.3, -0.45]
    for a, b in zip(zs, zs[1:]):
        top = Y(a) - 0.22
        P.append(box('pnl', x0 - 0.064, x0 - 0.05, 0.2, top, b + 0.07, a - 0.07, pm, bevel=0.006, seg=1))
        P.append(box('pst', x0 - 0.062, x0 - 0.05, 0.0, Y(b) + 0.1, b - 0.04, b + 0.04, paint, bevel=0.003, seg=1))
    P.append(box('psk', x0 - 0.068, x0 - 0.05, 0.0, 0.13, -0.5, 4.75, paint, bevel=0.003, seg=1))
    # the high end is solid down to the floor (the level's steps are): a boarded end with a cupboard door
    P.append(box('endw', x0 - 0.05, x1, 0.0, F - 0.03, -0.5, -0.47, paint))
    cd = panel_door(0.6, 1.6, 0.035, 0xd8cfbd)
    place(cd, 2.45, 0.0, -0.51); P.append(cd)
    P += casing_frame(2.75, -0.5, 0.62, 1.6, 'x', 0.0, faces=(-1,), wall_t=0.0)
    P.append(box('sk', x0 - 0.05, x1, 0.0, 0.13, -0.52, -0.5, paint, bevel=0.003, seg=1))
    # skirt board up the wall side
    P.append(prism([(4.75, 0.0), (4.75, 0.42), (3.85, 0.42), (3.85, 0.74), (0.01, 3.14), (0.01, 2.75), (4.41, 0.0)], x1 - 0.018, x1, paint, 'skirtb'))
    # balusters standing on the string, newels, the handrail along the pitch
    z = 4.0
    while z > -0.35:
        b = turned_baluster(0.72)
        place(b, x0 - 0.028, Y(z) + 0.115, z); P.append(b)
        z -= 0.13
    P.append(newel(x0 - 0.028, 0.0, 4.2, 1.25))
    P.append(newel(x0 - 0.028, F - 0.25, -0.47, 1.42))
    rail = [(-0.03, 0.0), (0.03, 0.0), (0.035, 0.03), (0.03, 0.055), (0.0, 0.065), (-0.03, 0.055), (-0.035, 0.03)]
    P.append(sweep('hrail', rail, [(x0 - 0.028, Y(z) + 0.84, z) for z in (4.15, -0.42)], mat('wood', 0x4a2c1a, 0.4), smooth=True))
    # upstairs: the balustrade round the well (x 2.05, z -0.5..4.75) and across its south end
    P += balustrade([(2.05, F, -0.47), (2.05, F, 4.78), (3.36, F, 4.78)], bal_h=0.86)
    return join(P, 'stairs')


def turned_baluster(h):
    m = trim(0.45)
    prof = [(0.0, 0), (0.022, 0), (0.022, 0.12), (0.016, 0.14), (0.013, 0.2), (0.019, 0.32), (0.021, 0.36), (0.013, 0.42),
            (0.011, 0.6), (0.016, 0.7), (0.013, 0.74), (0.02, 0.76), (0.02, h), (0.0, h)]
    b = lathe('bal', prof, m, 10)
    return b


def newel(x, y0, z, h):
    m = mat('wood', 0x4a2c1a, 0.4)
    parts = [box('nw', x - 0.05, x + 0.05, y0, y0 + h, z - 0.05, z + 0.05, m, bevel=0.008, seg=2)]
    cap = lathe('cap', [(0.0, 0), (0.065, 0), (0.065, 0.025), (0.05, 0.035), (0.055, 0.06), (0.04, 0.09), (0.02, 0.11), (0.0, 0.115)], m, 16)
    place(cap, x, y0 + h, z); parts.append(cap)
    for yy in (y0 + 0.18, y0 + h - 0.2):
        parts.append(box('nwb', x - 0.058, x + 0.058, yy, yy + 0.03, z - 0.058, z + 0.058, m, bevel=0.006, seg=1))
    return join(parts, 'newel')


def balustrade(pts, bal_h=0.86):
    P = []
    bal = turned_baluster(bal_h - 0.04)
    wm = mat('wood', 0x4a2c1a, 0.4)
    rail = [(-0.035, 0.0), (0.035, 0.0), (0.04, 0.03), (0.032, 0.058), (0.0, 0.068), (-0.032, 0.058), (-0.04, 0.03)]
    for a, b in zip(pts, pts[1:]):
        A, B = Vector(a), Vector(b)
        L = (B - A).length; n = int(L / 0.13)
        for i in range(1, n):
            p = A + (B - A) * (i / n)
            o = bal.copy(); o.data = bal.data.copy(); coll('int').objects.link(o)
            place(o, p.x, p.y + 0.04, p.z); P.append(o)
        P.append(box('shoe', min(A.x, B.x) - 0.03, max(A.x, B.x) + 0.03, A.y, A.y + 0.04, min(A.z, B.z) - 0.03, max(A.z, B.z) + 0.03, trim(), bevel=0.005, seg=1))
    bpy.data.objects.remove(bal, do_unlink=True)
    P.append(sweep('brail', rail, [(p[0], p[1] + bal_h, p[2]) for p in pts], wm, smooth=True))
    for p in pts[1:]:
        P.append(newel(p[0], p[1], p[2], bal_h + 0.18))
    return P


# ------------------------------------------------------------------------------------------------ fireplace
def fireplace():
    P = []
    brick = mat('brick', 0x8a4a3a)
    xf = -6.0        # face of the breast
    # brick slips round the opening, slightly proud
    P.append(box('bk', xf, xf + 0.02, 0.0, 1.0, -1.08, -0.6, brick))
    P.append(box('bk', xf, xf + 0.02, 0.0, 1.0, 0.6, 1.08, brick))
    P.append(box('bk', xf, xf + 0.02, 1.0, 1.14, -1.08, 1.08, brick))
    # brick arch soffit: a soldier course over the opening
    for i in range(16):
        z = -0.6 + (i + 0.5) * 1.2 / 16
        P.append(box('sold', xf - 0.02, xf + 0.025, 0.92, 1.0, z - 0.034, z + 0.034, mat('brick', 0x7a3e30), bevel=0.004, seg=1))
    # painted timber surround: pilasters, frieze, shelf
    wm = mat('paint', 0xe7e0d0, 0.4)
    for s in (-1, 1):
        zc = s * 0.98
        P.append(box('pil', xf + 0.02, xf + 0.075, 0.0, 1.16, zc - 0.13, zc + 0.13, wm, bevel=0.006, seg=2))
        P.append(box('pilf', xf + 0.075, xf + 0.085, 0.16, 1.0, zc - 0.08, zc + 0.08, wm, bevel=0.004, seg=1))
        P.append(box('plb', xf + 0.02, xf + 0.09, 0.0, 0.16, zc - 0.145, zc + 0.145, wm, bevel=0.006, seg=1))
        P.append(box('cap', xf + 0.02, xf + 0.095, 1.0, 1.05, zc - 0.15, zc + 0.15, wm, bevel=0.008, seg=2))
    P.append(box('frz', xf + 0.02, xf + 0.06, 1.0, 1.14, -0.85, 0.85, wm, bevel=0.005, seg=1))
    # shelf (the level's mantel box: x -6.01..-5.79, y 1.0..1.12) with a moulded edge
    P.append(box('shelf', -6.01, -5.79, 1.12, 1.17, -1.25, 1.25, mat('wood', 0x4f3322, 0.4), bevel=0.012, seg=3))
    P.append(sweep('shm', [(-0.0, 0.0), (0.025, 0.0), (0.03, 0.015), (0.02, 0.03), (0.0, 0.03)], [(-6.0, 1.09, 1.22), (-6.0, 1.09, -1.22)], wm, up=(0, 1, 0)))
    # hearth: a stone slab
    P.append(box('hearth', -6.02, -5.5, 0.0, 0.045, -0.85, 0.85, mat('stone', 0x5e5a56, 0.6), bevel=0.012, seg=2))
    P.append(box('hb', -6.85, -6.0, 0.0, 0.02, -0.6, 0.6, mat('stone', 0x3a3633, 0.8)))
    # firebox: splayed sides, firebrick back (sooted), a grate with logs and coals
    soot = mat('soot', 0x1c1816)
    for s in (-1, 1):
        bm = bmesh.new()
        q = [(-6.7, s * 0.45), (-6.0, s * 0.6)]
        vs = [bm.verts.new(G(x, y, z)) for (x, z) in q for y in (0.02, 0.98)]
        bm.faces.new((vs[0], vs[2], vs[3], vs[1]) if s < 0 else (vs[0], vs[1], vs[3], vs[2]))
        P.append(obj_from_bm('fbs', bm, [soot]))
    P.append(box('fbb', -6.72, -6.7, 0.02, 0.98, -0.46, 0.46, soot))
    # throat: the box narrows over the fire
    grate = mat('metal', 0x1e1c1b, 0.6)
    for z in (-0.28, 0.28):
        P.append(box('andi', -6.55, -6.12, 0.02, 0.05, z - 0.015, z + 0.015, grate, bevel=0.005, seg=1))
        P.append(cyl('andp', -6.13, 0.02, z, 0.02, 0.016, 0.24, grate, 8))
        P.append(sphere('andb', -6.13, 0.27, z, 0.026, mat('metal', 0x8a6a30, 0.3), segs=10, rings=7))
    for i in range(6):
        x = -6.5 + i * 0.07
        P.append(box('gb', x - 0.008, x + 0.008, 0.09, 0.105, -0.3, 0.3, grate))
    # burnt-down logs
    char = mat('bark', 0x1a1412)
    for i, (x, z, yaw, r) in enumerate([(-6.45, -0.05, 0.25, 0.05), (-6.33, 0.08, -0.4, 0.045), (-6.55, 0.15, 1.2, 0.04)]):
        lg = cyl('log', 0, 0, 0, r, r * 0.9, 0.48, char, 10)
        place(lg, x, 0.14 + i * 0.03, z, yaw=yaw, roll=math.pi / 2)
        jitter(lg, 0.004, i)
        P.append(lg)
    # coals: their glow is the game's (twinkling), and an emitter for the bake
    for i in range(14):
        x = -6.52 + (i % 4) * 0.08 + math.sin(i * 7.1) * 0.03
        z = -0.26 + (i // 4) * 0.17 + math.cos(i * 3.3) * 0.04
        GLOW.append((x, 0.12, z, 0.04, (2.0, 0.45 + (i % 3) * 0.1, 0.08), 0.6))
    e = sphere('coals', -6.38, 0.11, 0.0, 0.2, emit(0xff5a1a, 18), 1.0, 0.25, 1.4, segs=12, rings=6)
    e.users_collection[0].objects.unlink(e); coll('bake').objects.link(e)
    # a painting over the mantel, two stockings, a clock, a garland
    P += picture(-5.99, 2.05, 0.0, 1.0, 0.7, 'x', 1, 0x2b3d52, 'snow')
    for z, c in ((-0.75, 0x8a1e24), (0.75, 0x2a5a3a)):
        P.append(stocking(-5.77, 1.1, z, c))
    clock = rbox('clock', -5.92, 1.32, 0.0, 0.12, 0.3, 0.26, 0.04, mat('wood', 0x3a2416, 0.4), seg=3)
    face = cyl('face', 0, 0, 0, 0.085, 0.085, 0.006, mat('paint', 0xe8e0c8, 0.4), 20)
    place(face, -5.858, 1.36, 0.0, roll=-math.pi / 2)
    P += [clock, face]
    gar = []
    for i in range(41):
        t = i / 40; z = -1.2 + t * 2.4; y = 1.12 - math.sin(t * math.pi * 3) ** 2 * 0.12
        s = sphere('g', -5.79, y, z, 0.05, mat('needles', 0x1f3f26), 1.0, 0.9, 1.2, segs=7, rings=5)
        jitter(s, 0.012, i); gar.append(s)
        if i % 3 == 0:
            c = [(1.8, 0.3, 0.15), (1.8, 1.2, 0.3), (0.3, 0.6, 1.8), (0.4, 1.6, 0.5)][(i // 3) % 4]
            GLOW.append((-5.75, y - 0.05, z, 0.018, c, 0.5))
    P.append(join(gar, 'garland'))
    return join(P, 'fireplace')


def stocking(x, y, z, c):
    k = mat('knit', c); w = mat('knit', 0xeeeeea)
    parts = [rbox('leg', x, y - 0.2, z, 0.06, 0.32, 0.15, 0.04, k, seg=2),
             rbox('foot', x, y - 0.36, z + 0.06, 0.06, 0.1, 0.24, 0.04, k, seg=2),
             rbox('cuff', x, y - 0.02, z, 0.075, 0.08, 0.18, 0.03, w, seg=2)]
    o = join(parts, 'stocking')
    return subsurf(o, 1)


def picture(x, y, z, w, h, axis, sgn, col, kind='land'):
    """framed picture hung on a wall; axis = the wall's normal axis ('x' or 'z'), sgn = which way it faces"""
    fm = mat('wood', 0x3a2a1c, 0.4)
    parts = []
    d = 0.03; fw = 0.05
    def B(u0, u1, v0, v1, d0, d1, m):
        if axis == 'x': return box('pf', x + sgn * d0 if sgn > 0 else x - d1, x + sgn * d1 if sgn > 0 else x - d0, y + v0, y + v1, z + u0, z + u1, m, bevel=0.004, seg=1)
        return box('pf', x + u0, x + u1, y + v0, y + v1, z + sgn * d0 if sgn > 0 else z - d1, z + sgn * d1 if sgn > 0 else z - d0, m, bevel=0.004, seg=1)
    for (u0, u1, v0, v1) in [(-w / 2, w / 2, h / 2 - fw, h / 2), (-w / 2, w / 2, -h / 2, -h / 2 + fw), (-w / 2, -w / 2 + fw, -h / 2 + fw, h / 2 - fw), (w / 2 - fw, w / 2, -h / 2 + fw, h / 2 - fw)]:
        parts.append(B(u0, u1, v0, v1, 0, d, fm))
    # mount and the picture: a couple of colour fields so it reads as a painting, not a slab
    parts.append(B(-w / 2 + fw, w / 2 - fw, -h / 2 + fw, h / 2 - fw, 0, 0.008, mat('paint', 0xe8e2d2, 0.8)))
    iw, ih = w / 2 - fw - 0.04, h / 2 - fw - 0.04
    if kind == 'snow':
        parts.append(B(-iw, iw, -ih, ih * 0.1, 0.008, 0.01, mat('fabric', 0xd8dce6)))
        parts.append(B(-iw, iw, ih * 0.1, ih, 0.008, 0.01, mat('fabric', col)))
        for i in range(5):
            u = -iw + (i + 0.5) * 2 * iw / 5
            parts.append(B(u - 0.02, u + 0.02, -ih * 0.3, ih * (0.2 + 0.15 * (i % 2)), 0.01, 0.012, mat('fabric', 0x1f3a2a)))
    else:
        parts.append(B(-iw, iw, -ih, ih, 0.008, 0.01, mat('fabric', col)))
        parts.append(B(-iw, iw, -ih, -ih * 0.3, 0.01, 0.011, mat('fabric', shade(col, 0.7))))
        parts.append(B(-iw * 0.2, iw * 0.5, -ih * 0.2, ih * 0.6, 0.01, 0.012, mat('fabric', shade(col, 1.35))))
    return parts


# ------------------------------------------------------------------------------------------------ wall furniture: switches, sockets, pendants
def fittings():
    P = []
    plate = mat('paint', 0xeee8dc, 0.35)

    def sw(x, y, z, axis, sgn):
        if axis == 'x':
            P.append(box('sw', x, x + sgn * 0.008, y - 0.06, y + 0.06, z - 0.04, z + 0.04, plate, bevel=0.003, seg=1) if sgn > 0 else box('sw', x - 0.008, x, y - 0.06, y + 0.06, z - 0.04, z + 0.04, plate, bevel=0.003, seg=1))
            P.append(box('tg', x + sgn * 0.008 - 0.004, x + sgn * 0.008 + 0.004, y - 0.012, y + 0.012, z - 0.006, z + 0.006, plate))
        else:
            P.append(box('sw', x - 0.04, x + 0.04, y - 0.06, y + 0.06, min(z, z + sgn * 0.008), max(z, z + sgn * 0.008), plate, bevel=0.003, seg=1))
            P.append(box('tg', x - 0.006, x + 0.006, y - 0.012, y + 0.012, z + sgn * 0.008 - 0.004, z + sgn * 0.008 + 0.004, plate))
    # light switches by the doors
    sw(0.85, 1.25, -1.65, 'x', -1); sw(1.15, 1.25, 1.35, 'x', 1); sw(3.35, 1.25, -2.62, 'x', -1); sw(3.65, 1.25, -2.62, 'x', 1)
    sw(0.85, F + 1.25, -0.55, 'x', -1); sw(3.65, F + 1.25, -2.52, 'x', 1); sw(1.0, 1.25, 4.69, 'z', -1)
    # sockets on the skirting line
    for (x, y, z, a, s) in [(-1.0, 0.3, 4.69, 'z', -1), (-6.69, 0.3, 2.2, 'x', 1), (0.84, 0.3, 3.3, 'x', -1), (4.2, 0.3, 4.69, 'z', -1),
                            (-2.0, F + 0.3, -4.69, 'z', 1), (-6.69, F + 0.3, -2.3, 'x', 1), (6.69, 1.1, -3.4, 'x', -1)]:
        sw(x, y, z, a, s)
    # pendants (off): rose, flex, shade
    for (x, z, y, kind) in [(-3.5, 0.0, 2.8, 'drum'), (2.25, -2.6, 2.8, 'globe'), (5.0, -0.9, 2.8, 'dome'), (2.6, -2.5, 5.8, 'globe'), (-3.6, -2.4, 5.8, 'drum'), (5.3, -1.0, 5.8, 'globe')]:
        P.append(cyl('rose', x, y - 0.02, z, 0.06, 0.05, 0.02, plate, 16))
        P.append(cyl('flex', x, y - 0.5, z, 0.004, 0.004, 0.48, mat('paint', 0x222222, 0.5), 6))
        if kind == 'drum':
            s = lathe('shade', [(0.2, 0), (0.205, 0.0), (0.205, 0.22), (0.2, 0.22), (0.195, 0.215), (0.195, 0.005)], mat('fabric', 0xd9cba8), 24, closed_top=False, closed_bot=False)
            place(s, x, y - 0.74, z); P.append(s)
            P.append(cyl('cap', x, y - 0.53, z, 0.03, 0.03, 0.03, mat('metal', 0x8a7a50, 0.3), 10))
        elif kind == 'globe':
            P.append(sphere('glb', x, y - 0.62, z, 0.12, mat('paint', 0xe8e2d4, 0.15), segs=20, rings=12))
            P.append(cyl('gal', x, y - 0.52, z, 0.035, 0.03, 0.03, mat('metal', 0x8a7a50, 0.3), 12))
        else:
            s = lathe('shade', [(0.26, 0.0), (0.24, 0.04), (0.17, 0.12), (0.06, 0.19), (0.03, 0.2), (0.0, 0.2), (0.0, 0.19), (0.055, 0.18), (0.16, 0.11), (0.23, 0.035), (0.25, 0.0)], mat('metal', 0x2f4a3c, 0.35), 24, closed_top=False, closed_bot=False)
            place(s, x, y - 0.72, z); P.append(s)
    return join(P, 'fittings')


# ------------------------------------------------------------------------------------------------
def build(level, sh):
    mouldings(sh)
    doors()
    windows(level)
    stairs(level)
    fireplace()
    fittings()
    furniture.build(level, GLOW)
