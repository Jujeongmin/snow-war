# Outside: clapboard siding, trim, the roof under a blanket of snow, chimney, porch, the yard, the street, neighbours.
import math, random
import bpy, bmesh
from mathutils import Vector, noise
from lib import G, mat, emit, box, rbox, place, lathe, sweep, cyl, sphere, join, jitter, subsurf, coll, obj_from_bm, fix_normals, apply_mods, bool_cut, cutter
import furniture
from furniture import soft, frond, star_mesh

GROUND = -0.45
K = 0.6                  # roof pitch (rise / run)
SLAB = 6.05
EAVE_Z = 5.5
RAKE_X = 7.36
SIDING = 0x6d302c
TRIM = 0xe6dfcf
SHUTTER = 0x22382c
SNOW = 0xe9eef6
rng = random.Random(3)

GLOW = None
PANES = []         # lit windows the game draws: (x, y, z, w, h, nx, nz, (r, g, b))


def E(o, d=1.0):
    """move an object into the exterior collection, with a lightmap density"""
    for c in o.users_collection: c.objects.unlink(o)
    coll('ext').objects.link(o)
    o['lmd'] = d
    return o


def trim(r=0.45): return mat('paint', TRIM, r)


def roof_y(z):
    return SLAB + (5.0 - abs(z)) * K


def prism_x(name, sec, x0, x1, mats_fn=None, m=None):
    """extrude a (z, y) polygon along x"""
    bm = bmesh.new()
    a = [bm.verts.new(G(x0, y, z)) for z, y in sec]
    b = [bm.verts.new(G(x1, y, z)) for z, y in sec]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(sec)):
        j = (i + 1) % len(sec)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    fix_normals(bm)
    return obj_from_bm(name, bm, [m])


def prism_z(name, sec, z0, z1, m):
    """extrude an (x, y) polygon along z"""
    bm = bmesh.new()
    a = [bm.verts.new(G(x, y, z0)) for x, y in sec]
    b = [bm.verts.new(G(x, y, z1)) for x, y in sec]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(sec)):
        j = (i + 1) % len(sec)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    fix_normals(bm)
    return obj_from_bm(name, bm, [m])


# ------------------------------------------------------------------------------------------------ walls
def openings(level):
    out = []
    for o in level['map']['obstacles']:
        if o['kind'] == 'box' and o['tag'] == 'glass':
            out.append(('n' if o['z'] < 0 else 's', o['x'] - o['hw'], o['x'] + o['hw'], o['y0'], o['h']))
    out.append(('s', 1.2, 2.1, 0.0, 2.15))     # front door
    out.append(('e', 2.5, 3.5, 0.0, 2.1))      # back door (z range)
    return out


def siding(level):
    P = []
    sm = mat('paint', SIDING, 0.6)
    ops = openings(level)
    prof = [(0.0, 0.0), (0.024, 0.0), (0.024, 0.012), (0.004, 0.195), (0.0, 0.195)]
    rows = []
    y = 0.2
    while y < 5.55:
        rows.append(y); y += 0.18
    for side in ('n', 's', 'e', 'w'):
        parts = []
        L = 7.0 if side in ('n', 's') else 5.0
        holes = [(a0 - 0.1, a1 + 0.1, y0 - 0.08 if y0 > 0.1 else -0.1, y1 + 0.14) for (sd, a0, a1, y0, y1) in ops if sd == side]
        for y in rows:
            # the board runs the length of the wall, broken where a window or door is
            segs = [(-L, L)]
            for (h0, h1, v0, v1) in holes:
                if y + 0.195 <= v0 or y >= v1: continue
                out = []
                for (u0, u1) in segs:
                    if h1 <= u0 or h0 >= u1: out.append((u0, u1)); continue
                    if h0 > u0: out.append((u0, h0))
                    if h1 < u1: out.append((h1, u1))
                segs = out
            for (u0, u1) in segs:
                if u1 - u0 < 0.03: continue
                if side == 's': path = [(u0, y, 5.0), (u1, y, 5.0)]
                elif side == 'n': path = [(u1, y, -5.0), (u0, y, -5.0)]
                elif side == 'e': path = [(7.0, y, u1), (7.0, y, u0)]
                else: path = [(-7.0, y, u0), (-7.0, y, u1)]
                parts.append(sweep('sd', prof, path, sm, cap=True))
        P.append(join(parts, 'siding_' + side))
    # gables: rows narrowing to the ridge
    for s in (-1, 1):
        parts = []
        y = 5.55
        while True:
            half = 5.0 - (y + 0.19 - SLAB) / K
            if half < 0.15: break
            half = min(half, 5.0)
            path = [(s * 7.0, y, half), (s * 7.0, y, -half)] if s > 0 else [(-7.0, y, -half), (-7.0, y, half)]
            parts.append(sweep('gs', prof, path, sm))
            y += 0.18
        g = join(parts, 'gable_siding')
        # the gable wall behind it
        sec = [(-5.0, 5.8), (5.0, 5.8), (0.0, roof_y(0.0))]
        gw = prism_x('gable', [(z, y) for z, y in sec], s * 6.7 if s > 0 else -7.0, 7.0 if s > 0 else -6.7, m=mat('paint', 0x2a1a18))
        # a louvred attic vent
        vx = s * 7.03
        P.append(g); P.append(gw)
        P += vent(vx, 7.75, s)
    # corner boards, water table, frieze
    t = trim()
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 7.0, sz * 5.0
            # one board on the end wall, one on the long wall lapping over its edge
            P.append(box('cb', min(x, x + sx * 0.035), max(x, x + sx * 0.035), -0.02, 5.6, min(z, z - sz * 0.13), max(z, z - sz * 0.13), t, bevel=0.004, seg=1))
            P.append(box('cb', min(x - sx * 0.13, x + sx * 0.035), max(x - sx * 0.13, x + sx * 0.035), -0.02, 5.6, min(z, z + sz * 0.035), max(z, z + sz * 0.035), t, bevel=0.004, seg=1))
    for s in (-1, 1):
        zr = (min(s * 5.0, s * 5.035), max(s * 5.0, s * 5.035))
        xr = (min(s * 7.0, s * 7.035), max(s * 7.0, s * 7.035))
        for (a, b) in (((-7.04, 1.09), (2.21, 7.04)) if s > 0 else ((-7.04, 7.04),)):
            P.append(box('wt', a, b, -0.02, 0.2, *zr, t, bevel=0.004, seg=1))
        for (a, b) in (((-5.0, 2.39), (3.61, 5.0)) if s > 0 else ((-5.0, 5.0),)):
            P.append(box('wt', *xr, -0.02, 0.2, a, b, t, bevel=0.004, seg=1))
        P.append(box('frz', -7.04, 7.04, 5.55, 6.06, min(s * 5.0, s * 5.03), max(s * 5.0, s * 5.03), t, bevel=0.004, seg=1))
        P.append(box('frz', min(s * 7.0, s * 7.03), max(s * 7.0, s * 7.03), 5.55, 6.05, -5.0, 5.0, t, bevel=0.004, seg=1))
    # cut the door openings out of the water table
    return P


def vent(x, y, s):
    P = []
    t = trim()
    sec = [(-0.45, y), (0.45, y), (0.0, y + 0.55)]
    P.append(prism_x('vf', sec, min(x, x + s * 0.03), max(x, x + s * 0.03), m=t))
    for i in range(5):
        yy = 0.06 + i * 0.09
        half = 0.45 * (1 - yy / 0.55) - 0.06
        if half < 0.05: continue
        P.append(box('vl', min(x + s * 0.03, x + s * 0.05), max(x + s * 0.03, x + s * 0.05), y + yy, y + yy + 0.04, -half, half, mat('paint', 0x2a2422, 0.6)))
    return P


def window_out(level):
    P = []
    t = trim()
    sh = mat('paint', SHUTTER, 0.5)
    for (side, a0, a1, y0, y1) in openings(level):
        if side in ('n', 's'):
            s = 1 if side == 's' else -1
            z = 5.0 * s
            is_door = y0 < 0.1
            # casing boards
            P.append(box('oc', a0 - 0.11, a0, y0 if is_door else y0 - 0.04, y1 + 0.12, min(z, z + s * 0.04), max(z, z + s * 0.04), t, bevel=0.004, seg=1))
            P.append(box('oc', a1, a1 + 0.11, y0 if is_door else y0 - 0.04, y1 + 0.12, min(z, z + s * 0.04), max(z, z + s * 0.04), t, bevel=0.004, seg=1))
            P.append(box('oh', a0 - 0.14, a1 + 0.14, y1, y1 + 0.16, min(z, z + s * 0.045), max(z, z + s * 0.045), t, bevel=0.004, seg=1))
            P.append(box('dc', a0 - 0.16, a1 + 0.16, y1 + 0.16, y1 + 0.2, min(z, z + s * 0.08), max(z, z + s * 0.08), t, bevel=0.01, seg=2))
            # a little snow on the drip cap
            P.append(soft('sdc', (a0 + a1) / 2, y1 + 0.215, z + s * 0.045, a1 - a0 + 0.3, 0.04, 0.07, mat('snow', SNOW), e=0.5, puff=0.6, seed=int(a0 * 10)))
            if is_door:
                # pediment over the front door
                sec = [(a0 - 0.2, y1 + 0.2), (a1 + 0.2, y1 + 0.2), ((a0 + a1) / 2, y1 + 0.55)]
                P.append(prism_z('ped', sec, min(z, z + s * 0.09), max(z, z + s * 0.09), t))
                continue
            # sill, sloped, with a lump of snow on it
            sec = [(z, y0 - 0.075), (z + s * 0.07, y0 - 0.075), (z + s * 0.07, y0 - 0.045), (z - s * 0.15, y0)]
            P.append(prism_x('sill', [(zz, yy) for zz, yy in sec], a0 - 0.14, a1 + 0.14, m=t))
            P.append(soft('ssn', (a0 + a1) / 2, y0 + 0.01, z + s * 0.02, a1 - a0 + 0.2, 0.06, 0.16, mat('snow', SNOW), e=0.45, puff=0.7, seed=int(a1 * 10), sag=0.05))
            # louvred shutters, both sides
            w = (a1 - a0) / 2 + 0.02
            for sd in (-1, 1):
                xc = (a0 - 0.12 - w / 2) if sd < 0 else (a1 + 0.12 + w / 2)
                zz = z + s * 0.05
                for (u0, u1, v0, v1) in [(-w / 2, w / 2, y1 - 0.06, y1), (-w / 2, w / 2, y0, y0 + 0.06), (-w / 2, -w / 2 + 0.06, y0 + 0.06, y1 - 0.06), (w / 2 - 0.06, w / 2, y0 + 0.06, y1 - 0.06),
                                         (-w / 2 + 0.06, w / 2 - 0.06, (y0 + y1) / 2 - 0.03, (y0 + y1) / 2 + 0.03)]:
                    P.append(box('shf', xc + u0, xc + u1, v0, v1, min(zz, zz + s * 0.035), max(zz, zz + s * 0.035), sh, bevel=0.004, seg=1))
                n = int((y1 - y0 - 0.18) / 0.06)
                for i in range(n):
                    yy = y0 + 0.08 + i * (y1 - y0 - 0.16) / n
                    if abs(yy - (y0 + y1) / 2) < 0.05: continue
                    sl = box('sl', xc - w / 2 + 0.06, xc + w / 2 - 0.06, yy, yy + 0.05, min(zz, zz + s * 0.025), max(zz, zz + s * 0.025), sh)
                    sl.rotation_euler[0] = 0.0
                    P.append(sl)
                # the little snow on the shutter top
                P.append(soft('ssh', xc, y1 + 0.015, zz + s * 0.018, w + 0.02, 0.03, 0.05, mat('snow', SNOW), e=0.5, puff=0.5, seed=int(xc * 7)))
        else:
            x = 7.0
            P.append(box('oc', x, x + 0.04, 0.0, y1 + 0.12, a0 - 0.11, a0, t, bevel=0.004, seg=1))
            P.append(box('oc', x, x + 0.04, 0.0, y1 + 0.12, a1, a1 + 0.11, t, bevel=0.004, seg=1))
            P.append(box('oh', x, x + 0.045, y1, y1 + 0.16, a0 - 0.14, a1 + 0.14, t, bevel=0.004, seg=1))
            P.append(box('dc', x, x + 0.08, y1 + 0.16, y1 + 0.2, a0 - 0.16, a1 + 0.16, t, bevel=0.01, seg=2))
    return P


# ------------------------------------------------------------------------------------------------ roof and snow
def roof():
    P = []
    bot = lambda z: roof_y(z)
    th = 0.16 / math.cos(math.atan(K))
    sec = [(EAVE_Z, bot(EAVE_Z)), (EAVE_Z, bot(EAVE_Z) + th), (0.0, bot(0.0) + th), (-EAVE_Z, bot(EAVE_Z) + th), (-EAVE_Z, bot(EAVE_Z)), (0.0, bot(0.0))]
    deck = prism_x('deck', sec, -RAKE_X, RAKE_X, m=mat('shingle', 0x3a3438, 0.7))
    # underside and edges painted
    bm = bmesh.new(); bm.from_mesh(deck.data)
    deck.data.materials.append(mat('paint', 0xd8d0c0, 0.6))
    for f in bm.faces:
        if f.normal.z < 0.3: f.material_index = 1
    bm.to_mesh(deck.data); bm.free()
    P.append(deck)
    t = trim()
    # fascia along the eaves, barge boards up the gables
    for s in (-1, 1):
        y = bot(EAVE_Z)
        P.append(box('fas', -RAKE_X - 0.03, RAKE_X + 0.03, y - 0.08, y + th + 0.02, min(s * EAVE_Z, s * (EAVE_Z + 0.035)), max(s * EAVE_Z, s * (EAVE_Z + 0.035)), t, bevel=0.005, seg=1))
        for sx in (-1, 1):
            x = sx * RAKE_X
            P.append(barge(x, s, th, t))
        # soffit: flat under the eave from the wall to the fascia
        P.append(box('sof', -RAKE_X, RAKE_X, bot(EAVE_Z) - 0.02, bot(EAVE_Z), min(s * 5.03, s * EAVE_Z), max(s * 5.03, s * EAVE_Z), mat('paint', 0xd8d0c0, 0.6)))
        # gutter and downpipes
        gm = mat('metal', 0x5a5a58, 0.45)
        gp = [(-RAKE_X + 0.05, bot(EAVE_Z) - 0.02, s * (EAVE_Z + 0.09)), (RAKE_X - 0.05, bot(EAVE_Z) - 0.05, s * (EAVE_Z + 0.09))]
        prof = [(math.cos(a) * 0.065, -math.sin(a) * 0.065 + 0.0) for a in [i / 8 * math.pi for i in range(9)]]
        prof = prof + [(p[0] * 0.85, p[1] * 0.85) for p in reversed(prof)]
        P.append(sweep('gut', prof, gp, gm, smooth=True))
        for sx in (-1, 1):
            x = sx * (RAKE_X - 0.25)
            z = s * (EAVE_Z + 0.09)
            pipe = [(math.cos(a) * 0.04, math.sin(a) * 0.04) for a in [i / 8 * math.tau for i in range(8)]]
            P.append(sweep('dp', pipe, [(x, bot(EAVE_Z) - 0.05, z), (x, bot(EAVE_Z) - 0.35, z), (sx * 7.06, bot(EAVE_Z) - 0.6, s * 5.08), (sx * 7.06, GROUND + 0.25, s * 5.08), (sx * 7.06 + sx * 0.0, GROUND + 0.1, s * 5.25)], gm, up=(1, 0, 0), smooth=True))
            for yy in (1.5, 3.5):
                P.append(box('dpb', sx * 7.06 - 0.05, sx * 7.06 + 0.05, yy, yy + 0.03, s * 5.08 - 0.05, s * 5.08 + 0.05, gm))
    P += roof_snow(th)
    return P


def barge(x, s, th, m):
    bot = lambda z: roof_y(z)
    z0, z1 = s * (EAVE_Z + 0.03), 0.0
    sec = [(z0, bot(z0) - 0.12), (z0, bot(z0) + th + 0.03), (z1, bot(z1) + th + 0.03), (z1, bot(z1) - 0.12)]
    return prism_x('barge', sec, min(x, x + math.copysign(0.035, x)), max(x, x + math.copysign(0.035, x)), m=m)


def roof_snow(th):
    """a blanket of snow on each slope, rolling over the eaves, with icicles under the roll"""
    P = []
    sn = mat('snow', SNOW, 0.7)
    ice = mat('paint', 0xcfe2f0, 0.05)
    for s in (-1, 1):
        bm = bmesh.new()
        nx, ns = 72, 22
        grid = []
        for i in range(nx + 1):
            x = -RAKE_X - 0.02 + (2 * RAKE_X + 0.04) * i / nx
            row = []
            # profile: from the ridge down the slope, then over the eave in a roll
            endk = min(1.0, (RAKE_X + 0.02 - abs(x)) / 0.25)
            for j in range(ns + 1):
                v = j / ns
                if v < 0.8:
                    zz = (v / 0.8) * (EAVE_Z + 0.02)
                    depth = 0.2 * (0.6 + 0.4 * endk) * (0.85 + 0.3 * noise.noise(Vector((x * 0.5, zz * 0.7, s))))
                    yy = roof_y(zz) + th + depth * (0.4 + 0.6 * min(1, zz / 0.6))
                else:
                    a = (v - 0.8) / 0.2 * math.pi * 0.85
                    rr = 0.11 * (0.6 + 0.4 * endk)
                    zz = EAVE_Z + 0.02 + math.sin(a) * rr * 0.9
                    yy = roof_y(EAVE_Z) + th + 0.2 * 0.85 - rr + math.cos(a) * rr - (1 - math.cos(a)) * 0.04
                row.append((zz, yy))
            grid.append((x, row))
        top = [[bm.verts.new(G(x, y, s * z)) for z, y in row] for x, row in grid]
        # underside: straight on the deck
        bottom = [[bm.verts.new(G(x, roof_y(min(z, EAVE_Z)) + th - 0.005 - (0.0 if z <= EAVE_Z else 0.0), s * min(z, EAVE_Z + 0.02))) for z, y in row] for x, row in grid]
        for i in range(nx):
            for j in range(ns):
                bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
                bm.faces.new((bottom[i][j + 1], bottom[i + 1][j + 1], bottom[i + 1][j], bottom[i][j]))
        for i in range(nx):
            bm.faces.new((top[i][ns], top[i + 1][ns], bottom[i + 1][ns], bottom[i][ns]))
            bm.faces.new((bottom[i][0], bottom[i + 1][0], top[i + 1][0], top[i][0]))
        for i in (0, nx):
            for j in range(ns):
                bm.faces.new((top[i][j], top[i][j + 1], bottom[i][j + 1], bottom[i][j]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        fix_normals(bm)
        for f in bm.faces: f.smooth = True
        P.append(obj_from_bm('roofsnow', bm, [sn]))
        # icicles under the roll
        x = -RAKE_X + 0.2
        while x < RAKE_X - 0.2:
            L = rng.uniform(0.04, 0.12) + (rng.random() < 0.25) * rng.uniform(0.1, 0.32)
            z = s * (EAVE_Z + 0.09)
            y = roof_y(EAVE_Z) + th + 0.03
            ic = lathe('ice', [(0.0, -L), (0.008, -L * 0.6), (0.018, -L * 0.2), (0.022, 0.0), (0.0, 0.0)], ice, 6)
            place(ic, x, y - 0.04, z)
            P.append(ic)
            x += rng.uniform(0.08, 0.3)
    return P


def chimney():
    P = []
    br = mat('brick', 0x8a4636)
    x0, x1, z0, z1 = -6.92, -5.95, -0.55, 0.55
    top = roof_y(0.0) + 0.95
    P.append(box('stack', x0, x1, roof_y(0.6) - 0.2, top, z0, z1, br))
    P.append(box('corb', x0 - 0.05, x1 + 0.05, top, top + 0.075, z0 - 0.05, z1 + 0.05, br, bevel=0.004, seg=1))
    P.append(box('corb', x0 - 0.09, x1 + 0.09, top + 0.075, top + 0.15, z0 - 0.09, z1 + 0.09, br, bevel=0.004, seg=1))
    P.append(box('crown', x0 - 0.11, x1 + 0.11, top + 0.15, top + 0.22, z0 - 0.11, z1 + 0.11, mat('stone', 0x8a8680, 0.7), bevel=0.02, seg=2))
    for z in (-0.22, 0.22):
        pot = lathe('pot', [(0, 0), (0.12, 0), (0.12, 0.05), (0.1, 0.08), (0.11, 0.38), (0.13, 0.42), (0.13, 0.46), (0.09, 0.46), (0.09, 0.1), (0.0, 0.1)], pt(0xa05a3a, 0.7), 16)
        place(pot, (x0 + x1) / 2, top + 0.22, z)
        P.append(pot)
        P.append(soft('psn', (x0 + x1) / 2, top + 0.69, z, 0.25, 0.05, 0.25, mat('snow', SNOW), e=0.5, puff=0.4, seed=int(z * 10) + 9)) if z < 0 else None
    P.append(soft('csn', (x0 + x1) / 2, top + 0.24, 0.0, x1 - x0 + 0.24, 0.07, z1 - z0 + 0.24, mat('snow', SNOW), e=0.4, puff=0.5, seed=3))
    # lead flashing where it meets the roof
    for s in (-1, 1):
        y = roof_y(s * 0.6)
        P.append(box('fl', x0 - 0.04, x1 + 0.04, y + 0.12, y + 0.24, min(s * 0.55, s * 0.6), max(s * 0.55, s * 0.6), mat('metal', 0x5a5e62, 0.6)))
    return P


def pt(c, r=0.45): return mat('paint', c, r)


# ------------------------------------------------------------------------------------------------ porch and steps
def porch():
    P = []
    t = trim()
    deck = mat('wood', 0x7a6a5a, 0.6)
    x0, x1, z0, z1 = 0.55, 2.75, 5.0, 6.35
    P.append(box('pdeck', x0, x1, -0.06, -0.02, z0, z1, deck, bevel=0.006, seg=1))
    P.append(box('pskirt', x0 + 0.02, x1 - 0.02, GROUND, -0.06, z0, z1 - 0.02, mat('paint', 0x3a2a24, 0.6)))
    P.append(box('pfas', x0, x1, -0.2, -0.02, z1 - 0.02, z1 + 0.01, t, bevel=0.004, seg=1))
    for i, (zz, yy) in enumerate(((6.65, -0.17), (6.95, -0.31))):
        P.append(box('step', 1.05, 2.25, GROUND, yy, z1, zz, mat('stone', 0x7a7672, 0.7), bevel=0.012, seg=2))
        P.append(soft('stsn', 1.12, yy + 0.02, zz - 0.15, 0.12, 0.06, 0.28, mat('snow', SNOW), e=0.5, puff=0.5, seed=i))
        P.append(soft('stsn', 2.18, yy + 0.02, zz - 0.15, 0.12, 0.06, 0.28, mat('snow', SNOW), e=0.5, puff=0.5, seed=i + 5))
    # posts and the little gable roof
    for x in (x0 + 0.1, x1 - 0.1):
        P.append(box('ppost', x - 0.07, x + 0.07, -0.02, 2.62, z1 - 0.17, z1 - 0.03, t, bevel=0.01, seg=2))
        P.append(box('pcap', x - 0.09, x + 0.09, 2.6, 2.7, z1 - 0.19, z1 - 0.01, t, bevel=0.01, seg=2))
        P.append(box('pbase', x - 0.09, x + 0.09, -0.02, 0.2, z1 - 0.19, z1 - 0.01, t, bevel=0.01, seg=2))
        # rails between the posts and the wall
        P.append(box('prail', x - 0.03, x + 0.03, 0.85, 0.9, 5.0, z1 - 0.17, t, bevel=0.005, seg=1))
        P.append(box('prail', x - 0.03, x + 0.03, 0.1, 0.14, 5.0, z1 - 0.17, t, bevel=0.005, seg=1))
        for k in range(8):
            zz = 5.08 + k * 0.14
            P.append(box('pbal', x - 0.018, x + 0.018, 0.14, 0.85, zz - 0.018, zz + 0.018, t))
        P.append(soft('prsn', x, 0.92, (5.0 + z1 - 0.17) / 2, 0.08, 0.04, z1 - 5.2, mat('snow', SNOW), e=0.5, puff=0.6, seed=int(x * 9)))
    P.append(box('pbeam', x0 + 0.02, x1 - 0.02, 2.62, 2.78, z1 - 0.2, z1, t, bevel=0.008, seg=1))
    xm = (x0 + x1) / 2
    hw = (x1 - x0) / 2 + 0.2
    rise = 0.75
    sec = [(xm - hw, 2.78), (xm + hw, 2.78), (xm + hw, 2.86), (xm, 2.86 + rise), (xm - hw, 2.86)]
    P.append(prism_z('proof', sec, 5.0, z1 + 0.25, mat('shingle', 0x3a3438, 0.7)))
    P.append(prism_z('ptri', [(xm - hw + 0.15, 2.78), (xm + hw - 0.15, 2.78), (xm, 2.78 + rise * 0.85)], z1 + 0.0, z1 + 0.03, t))
    for sx in (-1, 1):
        # snow on each pitch
        bm = bmesh.new()
        n = 10
        top, bot = [], []
        for i in range(n + 1):
            z = 5.0 + (z1 + 0.3 - 5.0) * i / n
            row_t, row_b = [], []
            for j in range(7):
                u = j / 6
                x = xm + sx * (hw + 0.04) * u
                y = 2.86 + rise * (1 - u) + 0.04
                d = 0.1 * math.sin(min(1, u * 1.15) * math.pi * 0.95 + 0.1) * (0.8 + 0.2 * math.sin(i * 1.7))
                row_t.append(bm.verts.new(G(x, y + d, z))); row_b.append(bm.verts.new(G(x, y - 0.01, z)))
            top.append(row_t); bot.append(row_b)
        for i in range(n):
            for j in range(6):
                bm.faces.new((top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]))
                bm.faces.new((bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1], bot[i][j]))
            bm.faces.new((top[i][6], bot[i][6], bot[i + 1][6], top[i + 1][6]))
        for j in range(6):
            bm.faces.new((top[n][j], top[n][j + 1], bot[n][j + 1], bot[n][j]))
            bm.faces.new((bot[0][j], bot[0][j + 1], top[0][j + 1], top[0][j]))
        fix_normals(bm)
        for f in bm.faces: f.smooth = True
        P.append(obj_from_bm('psnow', bm, [mat('snow', SNOW)]))
    # porch lantern beside the door, doormat, a wreath on the door, the house number
    lm = mat('metal', 0x1e1e1e, 0.4)
    P.append(box('lnb', 2.3, 2.42, 1.85, 2.15, 5.0, 5.03, lm))
    P.append(box('lnarm', 2.34, 2.38, 2.0, 2.04, 5.03, 5.15, lm))
    P.append(place(lathe('lan', [(0, 0), (0.06, 0), (0.07, 0.02), (0.07, 0.2), (0.09, 0.22), (0.05, 0.28), (0.012, 0.3), (0.0, 0.3)], lm, 4), 2.36, 1.82, 5.18, yaw=math.pi / 4))
    GLOW.append((2.36, 1.95, 5.18, 0.05, (2.0, 1.3, 0.6), 0.0))
    P.append(box('mat', 1.25, 2.05, -0.02, -0.005, 5.05, 5.6, mat('carpet', 0x4a3426), bevel=0.004, seg=1))
    from interior import wreath
    wr = wreath(0.22); place(wr, 1.65, 1.6, 4.86, pitch=-math.pi / 2); P.append(wr)
    P.append(box('num', 0.85, 1.0, 2.0, 2.1, 5.03, 5.04, mat('metal', 0xb8933e, 0.3)))
    # back door stoop
    for i, (xx, yy) in enumerate(((7.4, -0.05), (7.7, -0.25))):
        P.append(box('bst', 7.0, xx, GROUND, yy, 2.35, 3.65, mat('stone', 0x7a7672, 0.7), bevel=0.012, seg=2))
    P.append(soft('bss', 7.5, -0.22, 3.55, 0.6, 0.12, 0.3, mat('snow', SNOW), e=0.5, puff=0.6, seed=4))
    return P


# ------------------------------------------------------------------------------------------------ the yard, the street, trees, neighbours
def up(bm):
    """an open sheet: recalc_face_normals cannot tell its sides apart, so turn every face to the sky"""
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    bm.normal_update()


def ground():
    P = []
    sn = mat('snow', SNOW, 0.75)
    # near ground: a grid with soft drifts, lower round the path and porch
    bm = bmesh.new()
    X0, X1, Z0, Z1 = -16.0, 16.0, -13.0, 22.0
    nx, nz = 64, 70
    def h(x, z):
        d = 0.0
        # drifts against the house walls
        dx = max(abs(x) - 7.0, 0); dz = max(abs(z) - 5.0, 0)
        dw = math.hypot(dx, dz)
        if abs(x) < 7.0 and abs(z) < 5.0: return GROUND
        d += 0.32 * math.exp(-dw / 0.55) * (0.7 + 0.3 * noise.noise(Vector((x * 0.7, z * 0.7, 1))))
        # the shovelled path from the porch to the gate, and the road
        if 1.0 < x < 2.3 and 6.9 < z < 12.4: d = -0.02
        if 2.3 <= x < 2.9 and 6.9 < z < 12.4: d += 0.15 * (1 - (x - 2.3) / 0.6)
        if 0.4 < x <= 1.0 and 6.9 < z < 12.4: d += 0.15 * (1 - (1.0 - x) / 0.6)
        if 0.5 < x < 2.8 and 5.0 < z < 6.9: d = -0.02
        if 13.2 < z < 19.0: d = -0.05
        if 12.5 < z <= 13.2 or 19.0 <= z < 20.0: d += 0.25
        if 7.0 < x < 8.0 and 2.3 < z < 3.7: d = -0.02
        d += 0.05 * noise.noise(Vector((x * 0.25, z * 0.25, 3))) + 0.015 * noise.noise(Vector((x * 1.5, z * 1.5, 5)))
        return GROUND + d
    verts = [[None] * (nx + 1) for _ in range(nz + 1)]
    for j in range(nz + 1):
        for i in range(nx + 1):
            x = X0 + (X1 - X0) * i / nx; z = Z0 + (Z1 - Z0) * j / nz
            verts[j][i] = bm.verts.new(G(x, h(x, z), z))
    for j in range(nz):
        for i in range(nx):
            x = X0 + (X1 - X0) * (i + 0.5) / nx; z = Z0 + (Z1 - Z0) * (j + 0.5) / nz
            if abs(x) < 6.9 and abs(z) < 4.9: continue
            bm.faces.new((verts[j][i], verts[j + 1][i], verts[j + 1][i + 1], verts[j][i + 1]))
    up(bm)
    for f in bm.faces: f.smooth = True
    g = obj_from_bm('ground', bm, [sn])
    # path and road get their own finish
    g.data.materials.append(mat('stone', 0x8a8e96, 0.6))
    g.data.materials.append(mat('snow', 0xb8c0cc, 0.6))
    for p in g.data.polygons:
        c = p.center; x, z = c.x, -c.y
        if (1.0 < x < 2.3 and 6.9 < z < 12.4): p.material_index = 1
        elif 13.2 < z < 19.0: p.material_index = 2
    P.append(E(g, 0.35))
    # far ground: one big flat ring of snow (barely any lightmap)
    bm = bmesh.new()
    R = 140.0
    o = [bm.verts.new(G(x, GROUND - 0.03, z)) for x, z in ((-R, -R), (R, -R), (R, R), (-R, R))]
    i_ = [bm.verts.new(G(x, GROUND - 0.03, z)) for x, z in ((X0 + 0.5, Z0 + 0.5), (X1 - 0.5, Z0 + 0.5), (X1 - 0.5, Z1 - 0.5), (X0 + 0.5, Z1 - 0.5))]
    for k in range(4):
        bm.faces.new((o[k], o[(k + 1) % 4], i_[(k + 1) % 4], i_[k]))
    up(bm)
    P.append(E(obj_from_bm('farground', bm, [sn]), 0.02))
    return P


def fence():
    P = []
    pm = mat('paint', 0xe8e2d4, 0.5)
    sn = mat('snow', SNOW)
    runs = [((-13.0, 12.6), (0.9, 12.6)), ((2.4, 12.6), (13.0, 12.6)), ((13.0, 12.6), (13.0, -10.0)), ((-13.0, -10.0), (-13.0, 12.6)), ((13.0, -10.0), (-13.0, -10.0))]
    for (a, b) in runs:
        A, B = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1]))
        L = (B - A).length; t = (B - A) / L
        n = int(L / 0.16)
        pick = []
        for i in range(n):
            p = A + t * (i + 0.5) * L / n
            h = 0.95 + 0.03 * math.sin(i * 0.9)
            ob = prism_z('pk', [(-0.04, GROUND), (0.04, GROUND), (0.04, GROUND + h), (0.0, GROUND + h + 0.06), (-0.04, GROUND + h)], -0.012, 0.012, pm)
            ob.location = G(p.x, 0, p.z); ob.rotation_euler[2] = 0.0 if abs(t.x) > 0.5 else math.pi / 2
            pick.append(ob)
        P.append(E(join(pick, 'pickets'), 0.25))
        rails = []
        for y in (0.25, 0.75):
            rails.append(sweep('fr', [(-0.035, -0.04), (0.0, -0.04), (0.0, 0.04), (-0.035, 0.04)], [(A.x, GROUND + y, A.z), (B.x, GROUND + y, B.z)], pm))
        np_ = int(L / 2.4) + 1
        for i in range(np_ + 1):
            p = A + t * min(L, i * L / np_)
            rails.append(box('fp', p.x - 0.05, p.x + 0.05, GROUND, GROUND + 1.15, p.z - 0.05, p.z + 0.05, pm, bevel=0.006, seg=1))
            rails.append(soft('fps', p.x, GROUND + 1.18, p.z, 0.13, 0.08, 0.13, sn, e=0.6, puff=0.6, seed=i + int(A.x)))
        # snow along the top of the pickets
        rails.append(sweep('fts', [(-0.035, 0.0), (0.035, 0.0), (0.03, 0.03), (0.0, 0.045), (-0.03, 0.03)], [(A.x, GROUND + 0.99, A.z), (B.x, GROUND + 0.99, B.z)], sn, smooth=True))
        P.append(E(join(rails, 'fence'), 0.25))
    # the gate, open a little
    g = []
    for i in range(7):
        g.append(box('gp', 0.06 + i * 0.17, 0.14 + i * 0.17, GROUND + 0.05, GROUND + 0.95, -0.012, 0.012, pm))
    g.append(box('gr', 0.0, 1.2, GROUND + 0.25, GROUND + 0.32, 0.012, 0.04, pm)); g.append(box('gr', 0.0, 1.2, GROUND + 0.7, GROUND + 0.77, 0.012, 0.04, pm))
    gate = join(g, 'gate'); place(gate, 1.0, 0.0, 12.6, yaw=-0.5)
    P.append(E(gate, 0.25))
    # mailbox on a post by the gate
    mb = []
    mb.append(box('mbp', 2.95, 3.05, GROUND, GROUND + 1.0, 13.0, 13.1, mat('wood', 0x4a3a2a, 0.7)))
    body = prism_z('mb', [(-0.12, 0.0), (0.12, 0.0), (0.12, 0.16)] + [(math.cos(a) * 0.12, 0.16 + math.sin(a) * 0.12) for a in [i / 8 * math.pi for i in range(1, 8)]] + [(-0.12, 0.16)], -0.24, 0.24, mat('paint', 0x2a3a5a, 0.4))
    place(body, 3.0, GROUND + 1.0, 13.05); mb.append(body)
    mb.append(box('flag', 3.12, 3.14, GROUND + 1.1, GROUND + 1.35, 13.1, 13.18, mat('paint', 0xb02a24, 0.4)))
    mb.append(soft('mbs', 3.0, GROUND + 1.3, 13.05, 0.28, 0.07, 0.5, sn, e=0.5, puff=0.6))
    P.append(E(join(mb, 'mailbox'), 0.5))
    return P


def snowman(x, z, yaw):
    sn = mat('snow', SNOW, 0.8)
    P = [sphere('s0', x, GROUND + 0.32, z, 0.38, sn, 1, 0.92, 1, segs=20, rings=12),
         sphere('s1', x, GROUND + 0.82, z, 0.27, sn, segs=18, rings=10),
         sphere('s2', x, GROUND + 1.17, z, 0.18, sn, segs=16, rings=10)]
    for o in P: jitter(o, 0.01, 1)
    coal = mat('soot', 0x161412)
    for (dx, dy) in ((-0.06, 1.22), (0.06, 1.22)):
        P.append(sphere('eye', 0, 0, 0, 0.018, coal, segs=6, rings=4))
        place(P[-1], x + dx, GROUND + dy, z + 0.17)
    for i in range(3):
        P.append(sphere('btn', x, GROUND + 0.72 + i * 0.12, z + 0.26 - i * 0.012, 0.022, coal, segs=6, rings=4))
    nose = lathe('nose', [(0.0, 0.0), (0.022, 0.0), (0.0, 0.14)], mat('paint', 0xe06a20, 0.5), 8)
    place(nose, x, GROUND + 1.17, z + 0.17, pitch=math.pi / 2); P.append(nose)
    P.append(sweep('scarf', [(-0.04, -0.012), (0.04, -0.012), (0.04, 0.012), (-0.04, 0.012)],
                   [(x + math.cos(a) * 0.19, GROUND + 1.0, z + math.sin(a) * 0.19) for a in [i / 16 * math.tau for i in range(17)]], mat('knit', 0xb02a2a)))
    P.append(soft('tail', x + 0.1, GROUND + 0.88, z + 0.16, 0.07, 0.22, 0.02, mat('knit', 0xb02a2a), e=0.6, roll=0.2))
    for s in (-1, 1):
        arm = sweep('arm', [(math.cos(a) * 0.01, math.sin(a) * 0.01) for a in [i / 5 * math.tau for i in range(5)]],
                    [(x + s * 0.22, GROUND + 0.88, z), (x + s * 0.45, GROUND + 1.0, z + 0.05), (x + s * 0.55, GROUND + 1.1, z + 0.02)], mat('bark', 0x3a2a1c))
        P.append(arm)
    hat = lathe('hat', [(0, 0), (0.16, 0), (0.16, 0.015), (0.1, 0.02), (0.1, 0.2), (0, 0.2)], mat('paint', 0x1a1a1e, 0.6), 18)
    place(hat, x, GROUND + 1.32, z, pitch=-0.1); P.append(hat)
    o = join(P, 'snowman'); return o


def skirt(x, y, z, Rt, droop, th, lobes, rot, K, M, needles, snow, r):
    """one whorl of a spruce: a drooping, lobed skirt of needles; snow lies on its upper face, thinning to the tips"""
    bm = bmesh.new()
    ph = [r.uniform(0, math.tau) for _ in range(3)]
    def edge(a):
        lob = abs(math.sin(lobes * (a + rot) / 2)) ** 0.6
        return Rt * (0.72 + 0.28 * lob + 0.06 * math.sin(3 * a + ph[0]) + 0.04 * math.sin(7 * a + ph[1]))
    def snowline(a):
        return 0.4 + 0.25 * (0.5 + 0.5 * math.sin(5 * a + ph[2])) + 0.1 * math.sin(11 * a + ph[0])
    top, bot = [], []
    for k in range(K):
        a = k / K * math.tau
        e = edge(a); ca, sa = math.cos(a), math.sin(a)
        lob = abs(math.sin(lobes * (a + rot) / 2)) ** 0.6
        rt, rb = [], []
        for j in range(M + 1):
            u = j / M
            rr = 0.05 + (e - 0.05) * u
            yy = y - droop * (u ** 1.6) * (0.8 + 0.4 * lob) + 0.12 * droop * u ** 6
            sl = snowline(a)
            lift = 0.035 * Rt * (1 - u / max(sl, 0.01)) if u < sl else 0.0
            rt.append(bm.verts.new(G(x + ca * rr, yy + lift, z + sa * rr)))
            rb.append(bm.verts.new(G(x + ca * rr * 0.96, yy - th * (1 - 0.75 * u), z + sa * rr * 0.96)))
        top.append(rt); bot.append(rb)
    faces_snow = []
    for k in range(K):
        k2 = (k + 1) % K
        a = (k + 0.5) / K * math.tau
        for j in range(M):
            f = bm.faces.new((top[k][j], top[k][j + 1], top[k2][j + 1], top[k2][j]))
            if (j + 0.5) / M < snowline(a): faces_snow.append(f)
            bm.faces.new((bot[k2][j], bot[k2][j + 1], bot[k][j + 1], bot[k][j]))
        bm.faces.new((top[k][M], bot[k][M], bot[k2][M], top[k2][M]))
    bmesh.ops.reverse_faces(bm, faces=bm.faces)     # built clockwise seen from above: turn them to face up and out
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
        f.material_index = 1 if f in faces_snow else 0
    return obj_from_bm('skirt', bm, [needles, snow])


def pine(x, z, H, R, tiers=9, detail=1.0, seed=0):
    """a spruce under snow: whorls of lobed, drooping skirts, snow on their tops, a few sprays breaking the outline"""
    r = random.Random(seed)
    nd = [mat('needles', 0x173a24), mat('needles', 0x1d442b), mat('needles', 0x143220)]
    sn = mat('snow', SNOW, 0.8)
    parts = [cyl('trunk', x, GROUND - 0.1, z, 0.12 * H / 6, 0.02, H * 0.4, mat('bark', 0x3a2a1c), 8)]
    K, M = (40, 4) if detail > 0.6 else (18, 2)
    for i in range(tiers):
        t = i / (tiers - 1)
        y = GROUND + H * (0.2 + t * 0.74)
        Rt = R * (1 - t) ** 0.9 + 0.22
        droop = Rt * 0.55 + 0.15
        lobes = r.choice((6, 7, 8)) if Rt > 0.8 else 5
        parts.append(skirt(x, y, z, Rt, droop, 0.1 + 0.08 * Rt, lobes, r.uniform(0, math.tau), K, M, nd[i % 2], sn, r))
        if detail > 0.6 and Rt > 0.6:
            for b in range(lobes):
                if r.random() < 0.5: continue
                a = b / lobes * math.tau + r.uniform(-0.3, 0.3)
                d = Vector((math.cos(a), 0, math.sin(a)))
                P0 = Vector((x, y - droop * 0.35, z)) + d * Rt * 0.45
                P1 = Vector((x, y - droop * 1.05, z)) + d * Rt * r.uniform(1.0, 1.12)
                parts.append(frond(P0, P1, 0.09 * Rt + 0.03, 0.02, 0.05, nd[r.randrange(3)], n=3, curl=0.1))
    parts.append(lathe('top', [(0.0, 0.0), (0.12, 0.0), (0.0, H * 0.12)], nd[0], 8))
    place(parts[-1], x, GROUND + H * 0.93, z)
    return join(parts, 'pine')


def neighbour(cx, cz, w, d, H, yaw, col, seed, lit):
    """a neighbour's house in the same style: siding, trim, roof under snow, a chimney, lit windows"""
    r = random.Random(seed)
    P = []
    panes = []
    P.append(box('nw', -w / 2, w / 2, GROUND, H, -d / 2, d / 2, mat('siding', col, 0.7)))
    t = trim()
    for sx in (-1, 1):
        for sz in (-1, 1):
            P.append(box('ncb', sx * w / 2 - 0.08, sx * w / 2 + 0.08, GROUND, H, sz * d / 2 - 0.08, sz * d / 2 + 0.08, t))
    P.append(box('nfz', -w / 2 - 0.03, w / 2 + 0.03, H - 0.3, H, -d / 2 - 0.03, d / 2 + 0.03, t))
    rise = d / 2 * 0.65
    sec = [(-d / 2 - 0.4, H - 0.26), (0.0, H + rise), (d / 2 + 0.4, H - 0.26), (d / 2 + 0.4, H - 0.1), (0.0, H + rise + 0.16), (-d / 2 - 0.4, H - 0.1)]
    P.append(prism_x('nroof', [(z, y) for z, y in sec], -w / 2 - 0.3, w / 2 + 0.3, m=mat('shingle', 0x3a3438)))
    gsec = [(-d / 2, H), (d / 2, H), (0.0, H + rise)]
    for sx in (-1, 1):
        P.append(prism_x('ngab', [(z, y) for z, y in gsec], sx * w / 2 - 0.02 if sx > 0 else -w / 2, w / 2 if sx > 0 else -w / 2 + 0.02, m=mat('siding', col, 0.7)))
    # snow blanket
    for s in (-1, 1):
        ssec = []
        for j in range(9):
            v = j / 8
            z = s * (d / 2 + 0.42) * v
            y = H + rise - (rise + 0.16) * v + 0.17 + 0.14 * math.sin(min(v * 1.08, 1) * math.pi * 0.9 + 0.15)
            ssec.append((z, y))
        for j in reversed(range(9)):
            v = j / 8
            z = s * (d / 2 + 0.4) * v
            ssec.append((z, H + rise - (rise + 0.16) * v + 0.15))
        if s < 0: ssec = ssec[::-1]
        P.append(prism_x('nsnow', ssec, -w / 2 - 0.32, w / 2 + 0.32, m=mat('snow', SNOW)))
    # chimney
    cx0 = w / 2 * 0.5
    P.append(box('nch', cx0 - 0.35, cx0 + 0.35, H, H + rise + 1.0, -0.35, 0.35, mat('brick', 0x7a4234)))
    P.append(soft('nchs', cx0, H + rise + 1.04, 0.0, 0.8, 0.08, 0.8, mat('snow', SNOW), e=0.5, puff=0.4))
    # windows on the long sides, some lit, door on the front
    for s in (-1, 1):
        n = max(2, int(w / 2.2))
        for k in range(n):
            u = -w / 2 + (k + 0.5) * w / n
            for (y0, y1) in ((GROUND + 1.2, GROUND + 2.3), (GROUND + 3.4, GROUND + 4.4)) if H > 5 else ((GROUND + 1.2, GROUND + 2.3),):
                if s > 0 and k == n // 2 and y0 < 1: continue
                hw = 0.5
                z = s * (d / 2 + 0.01)
                for (a0, a1, b0, b1) in [(u - hw - 0.08, u - hw, y0 - 0.06, y1 + 0.08), (u + hw, u + hw + 0.08, y0 - 0.06, y1 + 0.08), (u - hw - 0.08, u + hw + 0.08, y1, y1 + 0.1), (u - hw - 0.12, u + hw + 0.12, y0 - 0.1, y0)]:
                    P.append(box('nwt', a0, a1, b0, b1, min(z, z + s * 0.05), max(z, z + s * 0.05), t))
                P.append(box('nwb', u - 0.025, u + 0.025, y0, y1, min(z, z + s * 0.03), max(z, z + s * 0.03), t))
                P.append(box('nwg', u - hw, u + hw, y0, y1, min(z - s * 0.02, z), max(z - s * 0.02, z), mat('paint', 0x141a24, 0.1)))
                P.append(soft('nws', u, y0 + 0.01, z + s * 0.05, 2 * hw + 0.2, 0.05, 0.12, mat('snow', SNOW), e=0.5, puff=0.6, seed=k + int(y0 * 10)))
                panes.append((u, (y0 + y1) / 2, z + s * 0.035, 2 * hw, y1 - y0, s, r.random() < lit))
        if s > 0:
            u = -w / 2 + (n // 2 + 0.5) * w / n
            P.append(box('ndoor', u - 0.45, u + 0.45, GROUND, GROUND + 2.1, d / 2, d / 2 + 0.04, mat('paint', [0x2c4636, 0x5a2424, 0x2a3a5a][seed % 3], 0.4)))
            P.append(box('ndc', u - 0.55, u + 0.55, GROUND + 2.1, GROUND + 2.25, d / 2, d / 2 + 0.06, t))
            P.append(soft('nds', u, GROUND + 2.27, d / 2 + 0.04, 1.2, 0.05, 0.12, mat('snow', SNOW), e=0.5, puff=0.5))
    o = join(P, 'neighbour')
    place(o, cx, 0.0, cz, yaw=yaw)
    # lit panes into world space
    cy, sy = math.cos(yaw), math.sin(yaw)
    for (u, y, z, pw, ph, s, on) in panes:
        if not on: continue
        # game yaw turns (x, z) by: x' = x cos + z sin, z' = -x sin + z cos
        wx = cx + u * cy + z * sy; wz = cz - u * sy + z * cy
        nx, nz = s * sy, s * cy
        warm = r.choice([(1.4, 0.8, 0.35), (1.2, 0.62, 0.28), (1.5, 0.95, 0.45)])
        PANES.append((wx, y, wz, pw - 0.08, ph - 0.06, nx, nz, warm, yaw))
    return o


def streetlamp(x, z):
    P = []
    m = mat('metal', 0x1c1e20, 0.4)
    P.append(place(lathe('slb', [(0, 0), (0.14, 0), (0.12, 0.3), (0.07, 0.4), (0.06, 3.2), (0.0, 3.2)], m, 12), x, GROUND, z))
    P.append(place(lathe('sll', [(0, 0), (0.08, 0), (0.17, 0.25), (0.2, 0.34), (0.06, 0.5), (0.0, 0.52)], m, 6), x, GROUND + 3.2, z))
    P.append(soft('sls', x, GROUND + 3.62, z, 0.36, 0.06, 0.36, mat('snow', SNOW), e=0.5, puff=0.6, seed=int(x)))
    GLOW.append((x, GROUND + 3.34, z, 0.12, (2.2, 1.5, 0.75), 0.0))
    e = sphere('slbulb', x, GROUND + 3.34, z, 0.1, emit(0xffc884, 60))
    for c in e.users_collection: c.objects.unlink(e)
    coll('bake').objects.link(e)
    o = join(P, 'streetlamp')
    return o


def yard():
    P = []
    P += ground()
    P += fence()
    P.append(E(snowman(-4.2, 9.4, 0.3), 0.5))
    # yard trees and a ring of woods beyond the street and behind the house
    for i, (x, z, H, R) in enumerate(((-10.5, 8.5, 6.5, 2.0), (10.0, 9.6, 5.5, 1.7), (-10.8, -6.5, 7.5, 2.2), (10.6, -7.2, 6.8, 2.0), (-9.6, 1.5, 5.0, 1.6))):
        P.append(E(pine(x, z, H, R, tiers=10, detail=1.0, seed=i), 0.18))
    r = random.Random(17)
    for i in range(30):
        a = r.uniform(0, math.tau); d = r.uniform(26, 60)
        x, z = math.cos(a) * d, math.sin(a) * d * 0.9
        if 10 < z < 32 and abs(x) < 40: z = -abs(z) - 14     # keep the street and the houses across it clear
        H = r.uniform(6, 11)
        P.append(E(pine(x, z, H, H * 0.3, tiers=7, detail=0.5, seed=100 + i), 0.03))
    # the street: lamps and the houses across it, and to either side
    for x in (-9.0, 6.0, 21.0):
        P.append(E(streetlamp(x, 19.6), 0.3))
    for i, (x, z, w, d, H, yaw, col, lit) in enumerate((
            (-16.0, 28.0, 9.0, 7.0, 6.0, math.pi, 0x3a4a5a, 0.5), (-3.0, 28.5, 8.0, 7.5, 6.5, math.pi, 0x5a4a3a, 0.6), (10.5, 28.0, 9.5, 7.0, 5.0, math.pi, 0x4a3a44, 0.4),
            (23.0, 27.0, 8.0, 7.0, 6.0, math.pi, 0x2f4a3a, 0.5), (-22.0, 2.0, 8.0, 7.0, 6.0, math.pi / 2, 0x4a3a3a, 0.4), (22.5, 0.0, 8.5, 7.0, 5.0, -math.pi / 2, 0x3a3f50, 0.35),
            (-14.0, -21.0, 9.0, 7.0, 6.0, 0.0, 0x4a4a3a, 0.25), (8.0, -22.0, 8.0, 7.0, 6.5, 0.0, 0x3a4a5a, 0.3))):
        P.append(E(neighbour(x, z, w, d, H, yaw, col, i, lit), 0.12))
    return P


# ------------------------------------------------------------------------------------------------
def eave_lights():
    """strings of bulbs hung along both eaves (the game twinkles them; the bake gets their light)"""
    for s in (-1, 1):
        n = 46
        for i in range(n + 1):
            t = i / n
            x = -7.3 + t * 14.6
            sag = math.sin(((t * 8) % 1) * math.pi) * 0.12
            c = [(1.9, 0.35, 0.2), (1.9, 1.3, 0.35), (0.35, 0.7, 1.9), (0.5, 1.7, 0.6)][i % 4]
            GLOW.append((x, roof_y(EAVE_Z) - 0.12 - sag, s * (EAVE_Z + 0.12), 0.045, c, 0.35))


def build(level, glow):
    global GLOW
    GLOW = glow
    P = []
    P += siding(level)
    P += window_out(level)
    P += roof()
    P += chimney()
    P += porch()
    P = [p for p in P if p is not None]
    house = join(P, 'house_ext')
    E(house, 1.0)
    yard()
    eave_lights()
