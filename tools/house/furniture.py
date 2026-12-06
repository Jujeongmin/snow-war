# Furniture and dressing. Every piece that the level has a box for sits exactly in that box.
import math, random
import bpy, bmesh
from mathutils import Vector, Matrix
from lib import G, mat, emit, box, rbox, place, lathe, sweep, cyl, sphere, join, jitter, displace_noise, subsurf, coll, obj_from_bm, fix_normals, apply_mods, bool_cut, cutter

F = 3.0
rng = random.Random(5)
GLOW = None
WOOD = 0x6e4a30
WOOD_D = 0x4a2f20
CREAM = 0xe3dccb


def wd(c=WOOD, r=0.5): return mat('wood', c, r)
def pt(c, r=0.45): return mat('paint', c, r)
def fb(c): return mat('fabric', c)


def shade(h, k):
    r, g, b = (h >> 16) & 255, (h >> 8) & 255, h & 255
    return (min(255, int(r * k)) << 16) | (min(255, int(g * k)) << 8) | min(255, int(b * k))


# ------------------------------------------------------------------------------------------------ shapes
def soft(name, cx, cy, cz, w, h, d, m, e=0.28, puff=0.0, yaw=0.0, pitch=0.0, roll=0.0, cuts=6, sag=0.0, seed=0, wob=0.0):
    """a stuffed shape: a superellipsoid box with puffed faces (cushions, mattresses, pillows, upholstery)"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    f = lambda t: math.copysign(abs(t) ** e, t)
    r = random.Random(seed)
    for v in bm.verts:
        n = v.co.normalized()
        gx, gy, gz = n.x, n.z, -n.y          # blender -> game local
        x, y, z = f(gx), f(gy), f(gz)
        k = (1 - x * x) * (1 - z * z)
        yy = y * h / 2 * (1 + puff * k) - sag * k * (1 if y > 0 else 0.3) * h
        xx = x * w / 2 * (1 + puff * 0.25 * (1 - y * y) * (1 - z * z))
        zz = z * d / 2 * (1 + puff * 0.25 * (1 - y * y) * (1 - x * x))
        if wob:
            xx += math.sin(z * 5 + seed) * wob * (1 - y * y); zz += math.sin(x * 4 + seed * 2) * wob * (1 - y * y)
        v.co = G(xx, yy, zz)
    for fc in bm.faces: fc.smooth = True
    fix_normals(bm)
    ob = obj_from_bm(name, bm, [m])
    place(ob, cx, cy, cz, yaw, pitch, roll)
    return ob


def leg_turned(x, y0, z, h, r, m, segs=10):
    prof = [(0.0, 0), (r * 0.6, 0), (r * 0.75, h * 0.08), (r * 0.6, h * 0.2), (r * 0.9, h * 0.45), (r * 1.0, h * 0.7), (r * 0.8, h * 0.82), (r * 1.1, h * 0.9), (r * 1.1, h), (0.0, h)]
    return place(lathe('leg', prof, m, segs), x, y0, z)


def bun_foot(x, y0, z, r, h, m):
    return place(lathe('foot', [(0, 0), (r * 0.7, 0), (r, h * 0.4), (r * 0.8, h * 0.85), (r * 0.9, h), (0, h)], m, 12), x, y0, z)


def drape_sheet(name, x0, x1, z0, z1, top, hang, m, thick=0.02, seed=0, sides=('n', 's', 'e', 'w'), fold=0.025, step=0.05):
    """a cloth laid over a box top (x0..x1, z0..z1 at height `top`) and falling `hang` over the given sides"""
    bm = bmesh.new()
    ext = {s: (hang if s in sides else 0.0) for s in ('n', 's', 'e', 'w')}
    X0, X1, Z0, Z1 = x0 - ext['w'], x1 + ext['e'], z0 - ext['n'], z1 + ext['s']
    nx = max(4, int((X1 - X0) / step)); nz = max(4, int((Z1 - Z0) / step))
    from mathutils import noise
    rows = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            gx = X0 + (X1 - X0) * i / nx; gz = Z0 + (Z1 - Z0) * j / nz
            dx = max(x0 - gx, gx - x1, 0.0); dz = max(z0 - gz, gz - z1, 0.0)
            dd = math.hypot(dx, dz)
            # roll over the edge on a small radius, then hang straight
            rr = 0.03
            if dd < rr * math.pi / 2:
                a = dd / rr
                off, dy = rr * math.sin(a), rr * (1 - math.cos(a))
            else:
                off, dy = rr, rr + (dd - rr * math.pi / 2)
            k = (off / dd) if dd > 1e-6 else 0
            px = min(max(gx, x0), x1) + (gx - min(max(gx, x0), x1)) * k
            pz = min(max(gz, z0), z1) + (gz - min(max(gz, z0), z1)) * k
            n = noise.noise(Vector((gx * 6 + seed, gz * 6, seed * 0.3)))
            hangk = min(1.0, dd / 0.15)
            px += n * fold * hangk * (1 if dx > dz else 0.3)
            pz += n * fold * hangk * (1 if dz >= dx else 0.3)
            py = top - dy + noise.noise(Vector((gx * 3, gz * 3, seed))) * 0.008
            row.append(bm.verts.new(G(px, py, pz)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(nx):
            bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
    for fc in bm.faces: fc.smooth = True
    ob = obj_from_bm(name, bm, [m])
    md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = thick; md.offset = 1.0
    apply_mods(ob)
    bm = bmesh.new(); bm.from_mesh(ob.data); fix_normals(bm); bm.to_mesh(ob.data); bm.free()
    return ob


def shaker_front(x0, x1, y0, y1, plane, axis, sgn, m, knob=None, stile=0.06, depth=0.018):
    """a cabinet door / drawer front: frame + recessed panel, on a carcass face at `plane` (x or z = plane)"""
    P = []
    def B(u0, u1, v0, v1, d0, d1, mm, bv=0.003):
        if axis == 'z':      # face normal along z
            za, zb = sorted((plane + sgn * d0, plane + sgn * d1))
            return box('sf', u0, u1, v0, v1, za, zb, mm, bevel=bv, seg=1)
        xa, xb = sorted((plane + sgn * d0, plane + sgn * d1))
        return box('sf', xa, xb, v0, v1, u0, u1, mm, bevel=bv, seg=1)
    P.append(B(x0, x1, y0, y1, 0.0, depth * 0.45, m))
    st = min(stile, (x1 - x0) / 4, (y1 - y0) / 4)
    for (a0, a1, b0, b1) in [(x0, x0 + st, y0, y1), (x1 - st, x1, y0, y1), (x0 + st, x1 - st, y0, y0 + st), (x0 + st, x1 - st, y1 - st, y1)]:
        P.append(B(a0, a1, b0, b1, 0.0, depth, m))
    if knob:
        u, v = knob
        kn = mat('metal', 0x8a7a5a, 0.3)
        if axis == 'z': P.append(sphere('kn', u, v, plane + sgn * (depth + 0.012), 0.014, kn, segs=10, rings=7))
        else: P.append(sphere('kn', plane + sgn * (depth + 0.012), v, u, 0.014, kn, segs=10, rings=7))
    return P


def books(x0, x1, y, zb, zf, P, seed=0, along='x', sgn=1):
    """a shelf of books from x0 to x1 standing at y, spines towards zf"""
    r = random.Random(seed)
    cols = [0x7a2a2a, 0x2a4a6a, 0x3a5a3a, 0x8a7a5a, 0x5a3a5a, 0xc8b890, 0x2a2a30, 0x9a5a2a, 0x6a7a8a, 0x4a3020]
    x = x0 + 0.01
    lean = 0.0
    while x < x1 - 0.03:
        if r.random() < 0.07 and x < x1 - 0.25:      # a gap, with the last book leaning into it
            gap = r.uniform(0.08, 0.2)
            if P and lean == 0:
                pass
            x += gap; continue
        if r.random() < 0.06 and x < x1 - 0.3:       # a lying stack
            for k in range(r.randint(2, 4)):
                w = r.uniform(0.18, 0.26); t = r.uniform(0.025, 0.045)
                c = cols[r.randrange(len(cols))]
                d = abs(zf - zb) * r.uniform(0.7, 0.9)
                zc = (zb + zf) / 2
                P.append(rbox('bk', x + w / 2, y + t / 2 + k * t, zc, w, t, d, 0.004, pt(c, 0.6), seg=1, yaw=r.uniform(-0.08, 0.08)))
                y_top = y + (k + 1) * t
            x += 0.28; continue
        w = r.uniform(0.022, 0.05); h = r.uniform(0.17, 0.29); d = abs(zf - zb) * r.uniform(0.65, 0.92)
        c = cols[r.randrange(len(cols))]
        tilt = 0.0
        if r.random() < 0.08: tilt = r.uniform(0.12, 0.3)
        zc = zf - math.copysign(d / 2, zf - zb)
        b = rbox('bk', x + w / 2, y + h / 2, zc, w, h, d, 0.003, pt(c, 0.6), seg=1, roll=0.0)
        if tilt:
            b.rotation_euler[1] = -tilt
            b.location = G(x + w / 2 + math.sin(tilt) * h / 2, y + math.cos(tilt) * h / 2, zc)
            x += math.sin(tilt) * h
        P.append(b)
        # a pale band on some spines
        if r.random() < 0.4 and not tilt:
            fz = zf + math.copysign(0.0015, zf - zb)
            P.append(box('band', x + 0.004, x + w - 0.004, y + h * 0.7, y + h * 0.76, min(fz, fz + math.copysign(0.002, zf - zb)), max(fz, fz + math.copysign(0.002, zf - zb)), pt(0xd8c890, 0.5)))
        x += w + 0.002


def rug(x, z, w, d, y, c, border, fringe=True, yaw=0.0):
    P = []
    P.append(rbox('rug', x, y + 0.006, z, w, 0.012, d, 0.005, mat('carpet', c), seg=1, yaw=yaw))
    P.append(rbox('rugb', x, y + 0.0125, z, w - 0.24, 0.002, d - 0.24, 0.001, mat('carpet', border), seg=1, yaw=yaw))
    P.append(rbox('rugc', x, y + 0.0135, z, w - 0.4, 0.002, d - 0.4, 0.001, mat('carpet', c), seg=1, yaw=yaw))
    if fringe:
        for s in (-1, 1):
            P.append(rbox('fr', x + s * (w / 2 + 0.03), y + 0.003, z, 0.06, 0.004, d - 0.04, 0.001, mat('fabric', 0xd8ccb0), seg=1, yaw=yaw))
    return P


# ------------------------------------------------------------------------------------------------ living room
def living(P):
    # ---- sofa (the level: seat x -3.375..-2.425, back x -2.63..-2.41 to 0.92, arms z ±1.13..1.31 to 0.66); it faces -x
    S = 0x7a2328
    sf = fb(S); sf2 = fb(shade(S, 1.12))
    P.append(soft('sbase', -2.92, 0.19, 0.0, 0.92, 0.2, 2.56, sf, e=0.18))
    P.append(soft('sback', -2.52, 0.6, 0.0, 0.22, 0.66, 2.56, sf, e=0.2, puff=0.1))
    for s in (-1, 1):
        P.append(soft('sarm', -2.92, 0.42, s * 1.21, 0.92, 0.42, 0.2, sf, e=0.22, puff=0.05))
        roll = cyl('sroll', 0, 0, 0, 0.12, 0.12, 0.96, sf, 16)
        place(roll, -3.4, 0.6, s * 1.22, yaw=math.pi / 2, roll=-math.pi / 2)
        P.append(roll)
        P.append(soft('seat', -3.0, 0.36, s * 0.55, 0.74, 0.17, 1.08, sf2, e=0.3, puff=0.25, seed=s))
        P.append(soft('bcush', -2.69, 0.66, s * 0.55, 0.2, 0.46, 1.06, sf2, e=0.3, puff=0.3, roll=-0.12 * 0, pitch=0, yaw=0, seed=3 + s))
    for z in (-1.18, 1.18):
        for x in (-3.3, -2.5):
            P.append(bun_foot(x, 0.0, z, 0.035, 0.09, wd(WOOD_D)))
    P.append(soft('pil', -2.78, 0.74, -0.75, 0.13, 0.36, 0.38, mat('knit', 0xd8c8a0), e=0.35, puff=0.4, yaw=0.1, roll=0.18, seed=7))
    P.append(soft('pil', -2.8, 0.72, 0.85, 0.12, 0.34, 0.36, fb(0x2f4a3a), e=0.35, puff=0.4, yaw=-0.15, roll=0.22, seed=8))
    # ---- wing chair (seat x -4.75..-3.85, z -4.2..-3.3; back z -4.21..-4.03 to 0.95), facing +z
    A = 0x9a7a3a
    af = fb(A)
    P.append(soft('abase', -4.3, 0.22, -3.78, 0.84, 0.24, 0.84, af, e=0.2))
    P.append(soft('aseat', -4.3, 0.4, -3.72, 0.6, 0.14, 0.66, fb(shade(A, 1.1)), e=0.3, puff=0.25))
    P.append(soft('aback', -4.3, 0.72, -4.1, 0.66, 0.62, 0.18, af, e=0.22, puff=0.15, pitch=-0.1))
    for s in (-1, 1):
        P.append(soft('aarm', -4.3 + s * 0.38, 0.45, -3.75, 0.12, 0.32, 0.82, af, e=0.25, puff=0.1))
        P.append(soft('awing', -4.3 + s * 0.4, 0.85, -3.98, 0.1, 0.5, 0.34, af, e=0.3, puff=0.1, yaw=-s * 0.35))
        for z in (-4.15, -3.4):
            P.append(leg_turned(-4.3 + s * 0.36, 0.0, z, 0.1, 0.02, wd(WOOD_D)))
    P.append(drape_sheet('throw', -4.6, -4.0, -3.9, -3.55, 0.48, 0.18, mat('knit', 0x2f4a3a), seed=3, sides=('w',), fold=0.02))
    # ---- coffee table (x -4.86..-4.24, z ±0.575, to 0.42): top, apron, turned legs, a shelf with books
    tw = wd(0x6e4a30, 0.45)
    P.append(box('ctop', -4.86, -4.24, 0.385, 0.42, -0.575, 0.575, tw, bevel=0.012, seg=2))
    P.append(box('capr', -4.81, -4.29, 0.31, 0.385, -0.53, 0.53, tw, bevel=0.004, seg=1))
    for x in (-4.8, -4.3):
        for z in (-0.51, 0.51):
            P.append(leg_turned(x, 0.0, z, 0.31, 0.024, tw))
    P.append(box('csh', -4.8, -4.3, 0.08, 0.1, -0.51, 0.51, tw, bevel=0.004, seg=1))
    for i, c in enumerate((0x2a4a6a, 0x7a2a2a, 0xc8b890)):
        P.append(rbox('cb', -4.55, 0.11 + i * 0.03, -0.2, 0.22, 0.028, 0.3, 0.004, pt(c, 0.6), seg=1, yaw=0.1 * i))
    # ---- bookcase (x -2.3..-0.5, z -4.82..-4.42, to 1.95), against the north wall, facing +z
    bw = wd(0x5a3c26, 0.5)
    zf, zb = -4.42, -4.7
    P.append(box('bsl', -2.3, -2.27, 0.0, 1.9, zb, zf, bw, bevel=0.004, seg=1))
    P.append(box('bsr', -0.53, -0.5, 0.0, 1.9, zb, zf, bw, bevel=0.004, seg=1))
    P.append(box('bsmid', -1.415, -1.385, 0.08, 1.9, zb, zf - 0.01, bw))
    P.append(box('bback', -2.27, -0.53, 0.08, 1.9, zb, zb + 0.01, wd(0x4a3020)))
    P.append(box('bplinth', -2.31, -0.49, 0.0, 0.08, zb, zf + 0.005, bw, bevel=0.004, seg=1))
    P.append(box('btop', -2.34, -0.46, 1.9, 1.95, zb, zf + 0.035, bw, bevel=0.01, seg=2))
    for y in (0.08, 0.53, 0.98, 1.43):
        P.append(box('bsh', -2.27, -0.53, y, y + 0.022, zb, zf - 0.005, bw, bevel=0.003, seg=1))
        books(-2.27, -1.415, y + 0.022, zb + 0.01, zf - 0.02, P, seed=int(y * 100))
        books(-1.385, -0.53, y + 0.022, zb + 0.01, zf - 0.02, P, seed=int(y * 100) + 1)
    # a vase and a little box on the top
    v = lathe('vase', [(0, 0), (0.05, 0), (0.07, 0.06), (0.05, 0.16), (0.03, 0.2), (0.035, 0.22), (0.0, 0.22)], pt(0x3a5a6a, 0.25), 16)
    P.append(place(v, -2.0, 1.95, -4.56))
    P.append(rbox('bx', -0.8, 2.0, -4.58, 0.18, 0.1, 0.12, 0.01, wd(0x7a2a2a, 0.4), seg=2))
    # ---- sideboard (x 0.05..0.75, z 3.675..4.125, to 0.8), facing north, a lamp and photos on it
    sbw = pt(0x34443d, 0.4)
    P.append(box('sbc', 0.07, 0.73, 0.1, 0.76, 3.69, 4.12, sbw, bevel=0.004, seg=1))
    P.append(box('sbt', 0.05, 0.75, 0.76, 0.8, 3.675, 4.125, wd(0x5a3c26, 0.4), bevel=0.008, seg=2))
    for x in (0.1, 0.7):
        for z in (3.72, 4.08):
            P.append(leg_turned(x, 0.0, z, 0.1, 0.018, sbw))
    P += shaker_front(0.09, 0.395, 0.14, 0.72, 3.69, 'z', -1, sbw, knob=(0.36, 0.45))
    P += shaker_front(0.405, 0.71, 0.14, 0.72, 3.69, 'z', -1, sbw, knob=(0.44, 0.45))
    lb = lathe('lamp', [(0, 0), (0.07, 0), (0.075, 0.02), (0.05, 0.05), (0.07, 0.15), (0.06, 0.25), (0.02, 0.29), (0.012, 0.34), (0, 0.34)], pt(0x9a8a70, 0.3), 16)
    P.append(place(lb, 0.25, 0.8, 3.9))
    ls = lathe('lsh', [(0.16, 0), (0.165, 0), (0.11, 0.2), (0.105, 0.2), (0.155, 0.005)], fb(0xe8dcc0), 24, closed_top=False, closed_bot=False)
    P.append(place(ls, 0.25, 1.1, 3.9))
    for i, (x, z, yaw) in enumerate(((0.55, 3.85, 0.3), (0.65, 3.98, -0.2))):
        fr = rbox('ph', x, 0.8 + 0.09, z, 0.12, 0.17, 0.015, 0.004, wd(WOOD_D, 0.4), seg=1, yaw=yaw, pitch=-0.15)
        P.append(fr)
    # ---- floor lamp in the corner by the wing chair (off)
    fl = mat('metal', 0x3a3430, 0.35)
    P.append(place(lathe('flb', [(0, 0), (0.15, 0), (0.15, 0.015), (0.03, 0.04), (0.012, 0.05), (0, 0.05)], fl, 20), -5.15, 0.0, -4.35))
    P.append(cyl('flp', -5.15, 0.05, -4.35, 0.011, 0.011, 1.4, fl, 8))
    P.append(place(lathe('fls', [(0.2, 0), (0.205, 0), (0.13, 0.24), (0.125, 0.24), (0.195, 0.005)], fb(0xe0d2b4), 24, closed_top=False, closed_bot=False), -5.15, 1.3, -4.35))
    # ---- rugs
    P += rug(-4.0, 0.2, 2.6, 3.0, 0.0, 0x6b2228, 0x8a3a30)
    # ---- pictures, a mirror
    from interior import picture
    P += picture(-1.5, 1.75, 4.69, 0.8, 0.55, 'z', -1, 0x4a5a7a)
    P += picture(0.84, 1.7, -2.7, 0.5, 0.4, 'x', -1, 0x6a7a5a)
    P += picture(0.84, 1.62, -2.05, 0.32, 0.42, 'x', -1, 0x8a6a4a)
    P += picture(-6.69, 1.7, -2.8, 0.6, 0.8, 'x', 1, 0x5a4a3a)


# ------------------------------------------------------------------------------------------------ the tree
def frond(P0, P1, w0, w1, droop, m, n=6, curl=0.04):
    """a tapering spray of needles from P0 to P1 (game coords), drooping in the middle, tip turned up"""
    bm = bmesh.new()
    d = P1 - P0
    L = d.length
    t = d.normalized()
    side = t.cross(Vector((0, 1, 0)))
    if side.length < 1e-4: side = Vector((1, 0, 0))
    side.normalize()
    up = side.cross(t).normalized()
    rings = []
    for i in range(n + 1):
        u = i / n
        c = P0 + d * u + Vector((0, -droop * math.sin(u * math.pi) + curl * u * u, 0))
        w = w0 + (w1 - w0) * u
        hgt = w * 0.35
        ring = [c + side * w + up * hgt * 0.4, c + up * hgt, c - side * w + up * hgt * 0.4, c - up * hgt * 0.5]
        rings.append([bm.verts.new(G(p.x, p.y, p.z)) for p in ring])
    for a, b in zip(rings, rings[1:]):
        for j in range(4):
            k = (j + 1) % 4
            bm.faces.new((a[j], a[k], b[k], b[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    fix_normals(bm)
    for fc in bm.faces: fc.smooth = True
    return obj_from_bm('frond', bm, [m])


def xmas_tree(P):
    tx, tz = -5.3, 3.6
    r = random.Random(21)
    needles = [mat('needles', 0x1d4a2c), mat('needles', 0x24553a), mat('needles', 0x1a4028)]
    # stand: a red enamel bucket with a skirt of cloth around it
    P.append(place(lathe('pot', [(0, 0), (0.24, 0), (0.25, 0.01), (0.28, 0.26), (0.29, 0.28), (0.27, 0.28), (0.25, 0.04), (0, 0.04)], pt(0x8a2a24, 0.35), 24), tx, 0.0, tz))
    P.append(place(lathe('soil', [(0, 0), (0.26, 0), (0.26, 0.01), (0, 0.01)], mat('soot', 0x2a2018), 20), tx, 0.25, tz))
    P.append(cyl('trunk', tx, 0.2, tz, 0.06, 0.012, 2.5, mat('bark', 0x4a3020), 10))
    parts = []
    # a dark inner cone: the gaps between branches show needles, not the wall behind
    core = lathe('core', [(0.0, 0.0), (0.5, 0.0), (0.3, 0.9), (0.1, 1.6), (0.0, 1.95)], needles[2], 14)
    place(core, tx, 0.45, tz); parts.append(core)
    tiers = 12
    for i in range(tiers):
        t = i / (tiers - 1)
        y = 0.5 + t * 1.95
        R = 0.95 * (1 - t) ** 0.95 + 0.1
        nb = max(4, int(8 - t * 4))
        for b in range(nb):
            a = b / nb * math.tau + i * 0.7 + r.uniform(-0.2, 0.2)
            Rb = R * r.uniform(0.85, 1.05)
            dirv = Vector((math.cos(a), 0, math.sin(a)))
            P0 = Vector((tx, y, tz)) + dirv * 0.03
            P1 = Vector((tx, y - 0.06 - R * 0.12, tz)) + dirv * Rb
            m = needles[r.randrange(3)]
            parts.append(frond(P0, P1, 0.05, 0.02, 0.05 * Rb, m, n=5, curl=0.06))
            # side sprays
            for k in range(3 if Rb > 0.35 else 1):
                u = 0.35 + k * 0.2
                base = P0 + (P1 - P0) * u + Vector((0, -0.05 * Rb * math.sin(u * math.pi), 0))
                for s in (-1, 1):
                    a2 = a + s * r.uniform(0.6, 0.9)
                    L2 = Rb * (1 - u) * r.uniform(0.6, 0.85)
                    tip = base + Vector((math.cos(a2), 0, math.sin(a2))) * L2 + Vector((0, r.uniform(-0.05, 0.02), 0))
                    parts.append(frond(base, tip, 0.035, 0.012, 0.02, needles[r.randrange(3)], n=3, curl=0.03))
            # lights and baubles near the tips
            tip = P1 + Vector((0, 0.03, 0))
            c = [(1.9, 0.35, 0.2), (1.9, 1.3, 0.35), (0.35, 0.7, 1.9), (0.5, 1.7, 0.6), (1.9, 0.6, 1.2)][(b + i) % 5]
            GLOW.append((tip.x, tip.y, tip.z, 0.022, c, 0.55))
            mid = P0 + (P1 - P0) * 0.6
            GLOW.append((mid.x, mid.y + 0.04, mid.z, 0.02, [(1.9, 1.3, 0.35), (1.9, 0.35, 0.2)][b % 2], 0.55))
            if (b + i) % 2 == 0 and Rb > 0.25:
                bp = P0 + (P1 - P0) * 0.78 + Vector((0, -0.11, 0))
                col = [0xa01c22, 0xc8a040, 0x24468a, 0xe8e0d0, 0x2a6a3a][(b * 3 + i) % 5]
                P.append(sphere('baub', bp.x, bp.y, bp.z, 0.04 if Rb > 0.5 else 0.032, mat('metal', col, 0.2), segs=12, rings=8))
                P.append(cyl('bcap', bp.x, bp.y + 0.032, bp.z, 0.01, 0.01, 0.018, mat('metal', 0xc8b070, 0.3), 6))
    tr = join(parts, 'tree_branches')
    P.append(tr)
    # garland of beads spiralling round
    for k in range(3):
        pts = []
        for i in range(60):
            u = i / 59
            y = 0.65 + k * 0.6 + u * 0.55
            R = (0.95 * (1 - (y - 0.5) / 1.95) ** 0.95 + 0.1) * 0.85
            a = u * math.tau * 1.1 + k * 2.0
            pts.append((tx + math.cos(a) * R, y - 0.04 * math.sin(u * math.pi * 6) ** 2, tz + math.sin(a) * R))
        P.append(sweep('bead', [(math.cos(a) * 0.008, math.sin(a) * 0.008) for a in [i / 6 * math.tau for i in range(6)]], pts, mat('metal', 0xd8c070, 0.25), smooth=True))
    # star
    star = star_mesh(0.14, 0.06, 0.03, mat('metal', 0xd8b048, 0.25))
    place(star, tx, 2.62, tz)
    P.append(star)
    GLOW.append((tx, 2.62, tz, 0.07, (2.2, 1.7, 0.6), 0.15))
    # presents already under the tree
    for (x, z, w, h, d, yaw, c, rib) in [(-5.9, 3.1, 0.35, 0.25, 0.3, 0.4, 0x2a4a7a, 0xd8c8a0), (-4.75, 4.2, 0.28, 0.3, 0.28, -0.3, 0x3a6a3a, 0xb02a2a),
                                          (-5.85, 4.3, 0.24, 0.18, 0.4, 0.9, 0xd8c8b0, 0xb02a2a), (-5.55, 4.45, 0.2, 0.14, 0.2, 0.2, 0xb02a2a, 0xd8c070)]:
        P.append(rbox('pr', x, h / 2, z, w, h, d, 0.012, mat('paint', c, 0.5), seg=2, yaw=yaw))
        P.append(rbox('rb', x, h / 2, z, w + 0.006, h + 0.006, 0.035, 0.003, fb(rib), seg=1, yaw=yaw))
        P.append(rbox('rb', x, h / 2, z, 0.035, h + 0.006, d + 0.006, 0.003, fb(rib), seg=1, yaw=yaw))
        for s in (-1, 1):
            lp = soft('bow', x, h + 0.025, z, 0.08, 0.04, 0.05, fb(rib), e=0.5, yaw=yaw + s * 0.6)
            P.append(lp)
    # tree skirt
    P.append(drape_sheet('skirt', tx - 0.5, tx + 0.5, tz - 0.5, tz + 0.5, 0.02, 0.0, mat('knit', 0xa8262c), seed=9, sides=(), fold=0.0))


def star_mesh(r0, r1, t, m):
    bm = bmesh.new()
    n = 5
    ring = []
    for i in range(n * 2):
        a = i / (n * 2) * math.tau + math.pi / 2
        rr = r0 if i % 2 == 0 else r1
        ring.append((math.cos(a) * rr, math.sin(a) * rr))
    f = bm.verts.new(G(0, 0, t)); b = bm.verts.new(G(0, 0, -t))
    vs = [bm.verts.new(G(x, y, 0)) for x, y in ring]
    for i in range(len(vs)):
        j = (i + 1) % len(vs)
        bm.faces.new((f, vs[i], vs[j])); bm.faces.new((b, vs[j], vs[i]))
    fix_normals(bm)
    return obj_from_bm('star', bm, [m])


# ------------------------------------------------------------------------------------------------ kitchen
def kitchen(P):
    door = pt(0x8fa79a, 0.4)          # sage painted shaker fronts
    carc = pt(0x7f978a, 0.45)
    top = mat('stone', 0x2f2c2a, 0.25)
    # north run: x 3.9..6.7, z -4.7..-4.21 ; east run: x 6.11..6.7, z -4.21..-0.5
    P.append(box('kpl', 3.95, 6.7, 0.0, 0.1, -4.7, -4.27, mat('paint', 0x2a2624, 0.6)))
    P.append(box('kpl', 6.17, 6.7, 0.0, 0.1, -4.27, -0.55, mat('paint', 0x2a2624, 0.6)))
    P.append(box('kc', 3.9, 6.7, 0.1, 0.88, -4.7, -4.23, carc))
    P.append(box('kc', 6.13, 6.7, 0.1, 0.88, -4.23, -0.5, carc))
    # worktop, the sink cut out of it
    wt = box('kwt', 3.88, 6.7, 0.88, 0.92, -4.7, -4.19, top, bevel=0.008, seg=2)
    wt2 = box('kwt', 6.09, 6.7, 0.88, 0.92, -4.19, -0.48, top, bevel=0.008, seg=2)
    bool_cut(wt, [cutter(4.62, 5.38, 0.8, 1.0, -4.62, -4.3)])
    P += [wt, wt2]
    # Belfast sink
    sink = box('sink', 4.6, 5.4, 0.62, 0.9, -4.64, -4.2, pt(0xf0ede6, 0.2), bevel=0.02, seg=3)
    bool_cut(sink, [cutter(4.64, 5.36, 0.66, 1.0, -4.6, -4.25)])
    P.append(sink)
    P.append(cyl('drain', 5.0, 0.661, -4.42, 0.03, 0.03, 0.004, mat('metal', 0xa8a8a8, 0.3), 12))
    # bridge mixer
    ch = mat('metal', 0xc8c8c8, 0.15)
    for x in (4.9, 5.1):
        P.append(cyl('tap', x, 0.92, -4.62, 0.016, 0.016, 0.16, ch, 10))
        P.append(place(lathe('hd', [(0, 0), (0.02, 0), (0.02, 0.02), (0.035, 0.03), (0.0, 0.05)], ch, 6), x, 1.08, -4.62))
    P.append(sweep('bridge', [(math.cos(a) * 0.012, math.sin(a) * 0.012) for a in [i / 8 * math.tau for i in range(8)]],
                   [(4.9, 1.04, -4.62), (5.1, 1.04, -4.62)], ch, smooth=True))
    P.append(sweep('spout', [(math.cos(a) * 0.012, math.sin(a) * 0.012) for a in [i / 8 * math.tau for i in range(8)]],
                   [(5.0, 1.04, -4.62), (5.0, 1.18, -4.58), (5.0, 1.2, -4.5), (5.0, 1.12, -4.42)], ch, smooth=True))
    # fronts along the north run (facing +z at z -4.23): doors below, drawers above
    xs = [3.92, 4.58, 5.42, 6.1]
    for a, b in zip(xs, xs[1:]):
        if a == 4.58:      # under the sink: the sink's apron is the front, two doors below it
            P += shaker_front(a + 0.03, (a + b) / 2 - 0.005, 0.13, 0.6, -4.23, 'z', 1, door, knob=((a + b) / 2 - 0.05, 0.5))
            P += shaker_front((a + b) / 2 + 0.005, b - 0.03, 0.13, 0.6, -4.23, 'z', 1, door, knob=((a + b) / 2 + 0.05, 0.5))
            continue
        P += shaker_front(a + 0.005, b - 0.005, 0.13, 0.68, -4.23, 'z', 1, door, knob=((a + b) / 2, 0.6))
        P += shaker_front(a + 0.005, b - 0.005, 0.7, 0.86, -4.23, 'z', 1, door)
        P.append(box('pull', (a + b) / 2 - 0.06, (a + b) / 2 + 0.06, 0.775, 0.79, -4.21, -4.195, mat('metal', 0x8a7a5a, 0.3), bevel=0.004, seg=1))
    # east run (facing -x at x 6.13): doors, the range, more doors
    zs = [-4.21, -3.55, -2.9, -2.3, -1.7, -1.1, -0.52]
    for a, b in zip(zs, zs[1:]):
        if a == -2.3:
            continue
        P += shaker_front(a + 0.005, b - 0.005, 0.13, 0.68, 6.13, 'x', -1, door, knob=((a + b) / 2, 0.6))
        P += shaker_front(a + 0.005, b - 0.005, 0.7, 0.86, 6.13, 'x', -1, door)
        P.append(box('pull', 6.095, 6.11, 0.775, 0.79, (a + b) / 2 - 0.06, (a + b) / 2 + 0.06, mat('metal', 0x8a7a5a, 0.3), bevel=0.004, seg=1))
    # range cooker between z -2.3 and -1.7
    en = pt(0xe8e2d6, 0.25)
    P.append(box('rng', 6.1, 6.68, 0.06, 0.9, -2.3, -1.7, en, bevel=0.01, seg=2))
    P.append(box('ovw', 6.085, 6.1, 0.22, 0.6, -2.2, -1.8, mat('paint', 0x1a1c20, 0.1), bevel=0.01, seg=2))
    P.append(place(cyl('ovh', 0, 0, 0, 0.012, 0.012, 0.42, ch, 8), 6.04, 0.68, -2.21, pitch=math.pi / 2))
    for i in range(4):
        P.append(place(lathe('knob', [(0, 0), (0.02, 0), (0.02, 0.02), (0.0, 0.025)], mat('paint', 0x2a2a2a, 0.4), 10), 6.1, 0.8, -2.2 + i * 0.13 + 0.005, pitch=0, roll=math.pi / 2))
    for (dx, dz, rr) in ((0.2, 0.15, 0.08), (0.2, -0.15, 0.06), (-0.12, 0.15, 0.06), (-0.12, -0.15, 0.08)):
        P.append(place(lathe('burn', [(0, 0), (rr, 0), (rr, 0.01), (rr * 0.7, 0.018), (0, 0.02)], mat('metal', 0x222222, 0.5), 14), 6.39 + dx * 0.6, 0.9, -2.0 + dz))
    # hood over the range
    P.append(place(lathe('hood', [(0.0, 0), (0.33, 0), (0.33, 0.06), (0.12, 0.38), (0.12, 1.2), (0.0, 1.2)], mat('paint', 0xe8e2d6, 0.35), 4), 6.48, 1.55, -2.0, yaw=math.pi / 4))
    # wall cabinets on the east wall, open shelves on the north
    for (a, b) in ((-4.7, -3.25), (-3.25, -2.6), (-1.4, -0.55)):
        P.append(box('wc', 6.36, 6.7, 1.48, 2.22, a, b, carc, bevel=0.003, seg=1))
        P += shaker_front(a + 0.01, b - 0.01, 1.5, 2.2, 6.36, 'x', -1, door, knob=(b - 0.08 if a < -2 else a + 0.08, 1.56))
        P.append(box('wcc', 6.33, 6.7, 2.22, 2.27, a - 0.02, b + 0.02, carc, bevel=0.005, seg=1))
    for y in (1.5, 1.85):
        P.append(box('ksh', 3.66, 4.3, y, y + 0.03, -4.7, -4.45, wd(0x6e4a30, 0.5), bevel=0.004, seg=1))
    for i, (x, y, c) in enumerate(((3.75, 1.53, 0xd8d0c0), (3.88, 1.53, 0x2a5a6a), (4.02, 1.53, 0xd8d0c0), (4.15, 1.53, 0xb04a2a), (3.8, 1.88, 0xe8e0d0), (4.0, 1.88, 0xe8e0d0))):
        P.append(place(lathe('jar', [(0, 0), (0.045, 0), (0.05, 0.01), (0.05, 0.12), (0.03, 0.14), (0.035, 0.16), (0, 0.16)], pt(c, 0.25), 14), x, y, -4.57))
    # tiled splashback
    P.append(box('spl', 3.88, 6.7, 0.92, 1.48, -4.7, -4.69, mat('tile', 0xe6e2d8, 0.25)))
    P.append(box('spl', 6.69, 6.7, 0.92, 1.48, -4.7, -0.48, mat('tile', 0xe6e2d8, 0.25)))
    # fridge (x 5.975..6.725, z 1.025..1.775, to 1.85), doors facing -x
    fw = pt(0xe2e0d8, 0.3)
    P.append(box('fr', 6.0, 6.7, 0.03, 1.85, 1.03, 1.77, fw, bevel=0.03, seg=3))
    P.append(box('frd', 5.975, 6.0, 0.06, 1.18, 1.045, 1.755, fw, bevel=0.012, seg=2))
    P.append(box('frd', 5.975, 6.0, 1.21, 1.82, 1.045, 1.755, fw, bevel=0.012, seg=2))
    for (y0, y1) in ((0.5, 1.1), (1.28, 1.6)):
        P.append(box('frh', 5.94, 5.955, y0, y1, 1.69, 1.71, ch, bevel=0.005, seg=1))
        for y in (y0 + 0.02, y1 - 0.02):
            P.append(box('frhs', 5.955, 5.975, y - 0.01, y + 0.01, 1.693, 1.707, ch))
    # magnets and a child's drawing
    for i, (y, z, c) in enumerate(((1.55, 1.3, 0xc03030), (1.4, 1.2, 0x3060c0), (0.95, 1.4, 0xe0b030), (1.7, 1.48, 0x30a050))):
        P.append(rbox('mag', 5.972, y, z, 0.01, 0.04, 0.04, 0.008, pt(c, 0.3), seg=1))
    P.append(box('drw', 5.968, 5.972, 0.75, 1.0, 1.15, 1.4, pt(0xf4f0e6, 0.8)))
    P.append(box('drw2', 5.967, 5.968, 0.8, 0.9, 1.2, 1.3, pt(0x3a7ad0, 0.8)))
    # dispenser panel with its little light (the level's fridge light)
    P.append(box('disp', 5.97, 5.98, 0.86, 1.08, 1.3, 1.5, mat('paint', 0x1a1e22, 0.2), bevel=0.006, seg=1))
    e = box('led', 5.965, 5.972, 1.04, 1.055, 1.33, 1.47, emit(0xd8f0ff, 30))
    e.users_collection[0].objects.unlink(e); coll('bake').objects.link(e)
    GLOW.append((5.968, 1.048, 1.4, 0.012, (0.8, 1.2, 1.6), 0.0))
    # table (x 4.35..5.65, z -1.325..-0.475, to 0.76) and three chairs
    tw = wd(0x7a5236, 0.45)
    P.append(box('kt', 4.35, 5.65, 0.72, 0.76, -1.325, -0.475, tw, bevel=0.012, seg=2))
    P.append(box('kta', 4.42, 5.58, 0.62, 0.72, -1.26, -0.54, tw, bevel=0.004, seg=1))
    for x in (4.43, 5.57):
        for z in (-1.25, -0.55):
            P.append(leg_turned(x, 0.0, z, 0.62, 0.03, tw))
    P.append(drape_sheet('runner', 4.5, 5.5, -1.0, -0.8, 0.765, 0.12, fb(0xb8342e), sides=('e', 'w'), seed=4, fold=0.01, thick=0.004))
    bowl = lathe('fbowl', [(0, 0), (0.06, 0), (0.12, 0.05), (0.13, 0.07), (0.12, 0.07), (0.05, 0.015), (0, 0.015)], pt(0xe0d8c8, 0.3), 20)
    P.append(place(bowl, 5.0, 0.77, -0.9))
    for i in range(5):
        a = i * 1.3
        P.append(sphere('fruit', 5.0 + math.cos(a) * 0.05, 0.82 + (i == 4) * 0.04, -0.9 + math.sin(a) * 0.05, 0.035, pt([0xd8762a, 0xb02a24, 0xd8762a, 0xc8b030, 0xb02a24][i], 0.4), segs=10, rings=7))
    for (x, z, yaw) in ((5.0, -1.65, 0.0), (5.0, -0.15, math.pi), (4.1, -0.9, -math.pi / 2)):
        P += chair(x, 0.0, z, yaw, tw)
    # dog bed (cyl at 5.9, 4.0, r 0.5, to 0.14) and bowls
    db = fb(0x6a4030)
    ring = place(lathe('dbr', [(0.3, 0.0), (0.42, 0.0), (0.49, 0.05), (0.5, 0.1), (0.46, 0.15), (0.39, 0.16), (0.34, 0.12), (0.33, 0.06), (0.3, 0.06)], db, 28), 5.9, 0.0, 4.0)
    P.append(subsurf(ring, 1))
    P.append(soft('dbc', 5.9, 0.05, 4.0, 0.62, 0.08, 0.62, mat('knit', 0x9a3a32), e=0.6, puff=0.3))
    for (x, z, c) in ((5.15, 4.42, 0xb03a2e), (5.35, 4.45, 0x3a5a8a)):
        P.append(place(lathe('bowl', [(0, 0), (0.08, 0), (0.1, 0.06), (0.085, 0.065), (0.07, 0.02), (0, 0.02)], pt(c, 0.25), 18), x, 0.0, z))
    P.append(soft('bone', 5.6, 0.02, 3.55, 0.14, 0.035, 0.04, pt(0xe8e0c8, 0.6), e=0.5, yaw=0.6))
    # calendar and a clock
    P.append(box('cal', 3.66, 3.67, 1.3, 1.7, -1.8, -1.5, pt(0xf0ece2, 0.8)))
    P.append(box('calp', 3.67, 3.672, 1.48, 1.68, -1.78, -1.52, pt(0xb04a3a, 0.8)))
    ck = place(lathe('ck', [(0, 0), (0.15, 0), (0.15, 0.04), (0.0, 0.04)], pt(0xf0ece2, 0.4), 24), 4.6, 2.2, 4.69, pitch=-math.pi / 2)
    P.append(ck)
    P += rug(4.9, 3.5, 1.0, 0.65, 0.0, 0x4a5a3a, 0x6a7a5a, fringe=False)


def chair(x, y, z, yaw, m):
    """a kitchen chair with a spindle back; local front is -z (it faces the table when turned by yaw)"""
    P = []
    seat = box('cs', -0.21, 0.21, 0.42, 0.46, -0.21, 0.21, m, bevel=0.01, seg=2)
    P.append(seat)
    for lx in (-0.18, 0.18):
        for lz in (-0.18, 0.18):
            P.append(place(lathe('cl', [(0, 0), (0.016, 0), (0.019, 0.2), (0.016, 0.42), (0, 0.42)], m, 8), lx, 0.0, lz))
    for lz, yy in ((0.18, 0.46),):
        for lx in (-0.18, 0.18):
            P.append(place(lathe('cp', [(0, 0), (0.017, 0), (0.017, 0.5), (0.02, 0.52), (0, 0.54)], m, 8), lx, yy, lz))
        P.append(box('crail', -0.2, 0.2, 0.88, 0.95, lz - 0.015, lz + 0.015, m, bevel=0.006, seg=1))
        for i in range(5):
            sx = -0.12 + i * 0.06
            P.append(cyl('sp', sx, 0.46, lz, 0.008, 0.008, 0.43, m, 6))
    P.append(box('str', -0.18, 0.18, 0.15, 0.17, -0.005, 0.005, m))
    ch = join(P, 'chair')
    place(ch, x, y, z, yaw=yaw)
    return [ch]


# ------------------------------------------------------------------------------------------------ hall
def hall(P):
    from interior import picture
    # coat rail on the living-room wall by the front door, coats and a scarf, boots on a tray
    P.append(box('crb', 1.15, 1.17, 1.6, 1.74, 3.2, 4.5, wd(0x5a3c26, 0.45), bevel=0.004, seg=1))
    for i, z in enumerate((3.35, 3.65, 3.95, 4.3)):
        P.append(sweep('hook', [(math.cos(a) * 0.007, math.sin(a) * 0.007) for a in [k / 6 * math.tau for k in range(6)]],
                       [(1.17, 1.68, z), (1.22, 1.66, z), (1.25, 1.7, z)], mat('metal', 0x3a3430, 0.4), smooth=True))
    for i, (z, c, L) in enumerate(((3.35, 0x3a3a46, 0.95), (3.65, 0x7a2a2a, 0.75), (3.95, 0x5a4a32, 0.9))):
        coat = soft('coat', 1.27, 1.66 - L / 2, z, 0.16, L, 0.36, fb(c), e=0.5, puff=0.15, seed=i, wob=0.02, sag=-0.1)
        sh = soft('cshd', 1.26, 1.62, z, 0.12, 0.1, 0.34, fb(shade(c, 1.1)), e=0.5)
        P += [coat, sh]
    P.append(sweep('scarf', [(-0.03, -0.005), (0.03, -0.005), (0.03, 0.005), (-0.03, 0.005)],
                   [(1.24, 1.7, 4.3), (1.26, 1.4, 4.28), (1.24, 1.1, 4.32)], mat('knit', 0xb02a2a), up=(1, 0, 0)))
    P.append(box('tray', 1.18, 1.55, 0.0, 0.025, 3.25, 4.25, mat('paint', 0x2a2420, 0.6), bevel=0.006, seg=1))
    for (z, c, k) in ((3.4, 0x2a2420, 1.0), (3.55, 0x2a2420, 1.0), (3.85, 0x6a3a2a, 0.7), (3.98, 0x6a3a2a, 0.7)):
        P.append(soft('boot', 1.33, 0.13 * k + 0.025, z, 0.11, 0.26 * k, 0.1, pt(c, 0.5), e=0.5))
        P.append(soft('toe', 1.43, 0.06, z, 0.2, 0.08, 0.1, pt(c, 0.5), e=0.5))
    # an umbrella stand in the corner
    P.append(place(lathe('ust', [(0, 0), (0.11, 0), (0.12, 0.45), (0.11, 0.45), (0.1, 0.03), (0, 0.03)], pt(0x2a3a4a, 0.3), 16), 1.35, 0.0, -4.45))
    P.append(cyl('umb', 1.38, 0.0, -4.45, 0.02, 0.035, 0.85, fb(0x1a1a22), 8))
    P.append(sweep('umbh', [(math.cos(a) * 0.009, math.sin(a) * 0.009) for a in [k / 6 * math.tau for k in range(6)]],
                   [(1.38, 0.85, -4.45), (1.38, 0.95, -4.45), (1.42, 1.0, -4.45), (1.46, 0.96, -4.45)], wd(0x5a3c26), smooth=True))
    # runner
    P += rug(2.25, -3.0, 1.2, 2.2, 0.0, 0x3a4a5a, 0x5a6a7a)
    # pictures up the stair wall (x 3.35, facing -x) and a mirror opposite the door
    for i, (z, y, c) in enumerate(((3.2, 1.55, 0x7a4a3a), (2.3, 2.1, 0x4a6a5a), (1.4, 2.6, 0x6a5a7a))):
        P += picture(3.33, y, z, 0.38, 0.48, 'x', -1, c)
    P += picture(1.16, 1.65, -3.0, 0.45, 0.6, 'x', 1, 0x8a9aa8)


# ------------------------------------------------------------------------------------------------ upstairs
def mina(P):
    pw = pt(0xe6dccb, 0.4)
    # bed: x -6.1..-5.0, z -4.75..-2.75, to F+0.52; headboard at z -4.83..-4.73 to F+1.05
    for (z, h) in ((-4.76, 1.05), (-2.74, 0.72)):
        for x in (-6.08, -5.02):
            P.append(box('bpost', x - 0.025, x + 0.025, F, F + h, z - 0.025, z + 0.025, pw, bevel=0.008, seg=2))
            P.append(sphere('bfin', x, F + h + 0.02, z, 0.032, pw, segs=10, rings=7))
        P.append(box('brail', -6.06, -5.04, F + h - 0.08, F + h - 0.03, z - 0.02, z + 0.02, pw, bevel=0.006, seg=1))
        P.append(box('brail', -6.06, -5.04, F + 0.3, F + 0.36, z - 0.02, z + 0.02, pw, bevel=0.006, seg=1))
        for i in range(7):
            x = -5.93 + i * 0.145
            P.append(cyl('bsp', x, F + 0.36, z, 0.012, 0.012, h - 0.44, pw, 8))
    for x in (-6.08, -5.02):
        P.append(box('bside', x - 0.02, x + 0.02, F + 0.18, F + 0.32, -4.74, -2.76, pw, bevel=0.006, seg=1))
    P.append(soft('mat', -5.55, F + 0.39, -3.75, 1.02, 0.16, 1.96, fb(0xece6da), e=0.25, puff=0.05))
    P.append(drape_sheet('quilt', -6.02, -5.08, -3.95, -2.8, F + 0.48, 0.24, mat('knit', 0xc85a6e), seed=2, sides=('e', 'w', 's'), fold=0.02))
    P.append(soft('fold', -5.55, F + 0.5, -3.95, 1.05, 0.05, 0.18, fb(0xf2eee6), e=0.4, puff=0.3))
    P.append(soft('pillow', -5.55, F + 0.55, -4.5, 0.66, 0.13, 0.36, fb(0xf2eee6), e=0.35, puff=0.4, seed=4))
    # plush rabbit by the pillow
    rab = fb(0xd8c8b8)
    P.append(soft('rb', -5.18, F + 0.58, -4.35, 0.14, 0.16, 0.12, rab, e=0.6, puff=0.2))
    P.append(sphere('rh', -5.18, F + 0.72, -4.36, 0.07, rab, segs=12, rings=8))
    for s in (-1, 1):
        P.append(soft('re', -5.18 + s * 0.03, F + 0.84, -4.37, 0.04, 0.14, 0.025, rab, e=0.6, roll=s * 0.2))
    # nightstand (x -6.82..-6.42, z -1.3..-0.9, to F+0.5) with the night light
    P.append(box('ns', -6.7, -6.42, F + 0.08, F + 0.47, -1.29, -0.91, pw, bevel=0.006, seg=1))
    P.append(box('nst', -6.7, -6.41, F + 0.47, F + 0.5, -1.3, -0.9, pw, bevel=0.008, seg=2))
    for x, z in ((-6.67, -1.27), (-6.45, -1.27), (-6.67, -0.93), (-6.45, -0.93)):
        P.append(leg_turned(x, F, z, 0.08, 0.014, pw))
    P += shaker_front(-1.27, -0.93, F + 0.3, F + 0.45, -6.42, 'x', 1, pw, knob=(-1.1, F + 0.375))
    mush = mat('paint', 0xf0b0a0, 0.3)
    P.append(cyl('mstem', -6.56, F + 0.5, -1.1, 0.025, 0.03, 0.08, pt(0xf0e8d8, 0.4), 12))
    cap = place(lathe('mcap', [(0, 0), (0.075, 0), (0.07, 0.03), (0.05, 0.055), (0.0, 0.065)], mush, 20), -6.56, F + 0.575, -1.1)
    P.append(cap)
    for i in range(5):
        a = i * 1.26
        P.append(sphere('dot', -6.56 + math.cos(a) * 0.045, F + 0.62, -1.1 + math.sin(a) * 0.045, 0.01, pt(0xf8f0e8, 0.4), segs=6, rings=4))
    GLOW.append((-6.56, F + 0.6, -1.1, 0.05, (1.6, 1.0, 0.6), 0.0))
    P.append(rbox('nbk', -6.5, F + 0.51, -1.18, 0.12, 0.02, 0.16, 0.003, pt(0x3a6a9a, 0.6), seg=1, yaw=0.3))
    # wardrobe (x -3.85..-2.55, z -4.955..-4.405, to F+1.9)
    P.append(box('wr', -3.84, -2.56, F + 0.08, F + 1.85, -4.7, -4.43, pw, bevel=0.004, seg=1))
    P.append(box('wrc', -3.87, -2.53, F + 1.85, F + 1.92, -4.7, -4.4, pw, bevel=0.01, seg=2))
    P.append(box('wrp', -3.86, -2.54, F, F + 0.08, -4.7, -4.415, pw, bevel=0.004, seg=1))
    P += shaker_front(-3.83, -3.205, F + 0.1, F + 1.83, -4.43, 'z', 1, pw, knob=(-3.25, F + 1.0), stile=0.08)
    P += shaker_front(-3.195, -2.57, F + 0.1, F + 1.83, -4.43, 'z', 1, pw, knob=(-3.15, F + 1.0), stile=0.08)
    # desk (x -1.5..-0.3, z -4.85..-4.25, to F+0.74), chair, lamp, drawings
    dw = pt(0xd8e4ea, 0.4)
    P.append(box('dk', -1.5, -0.3, F + 0.71, F + 0.74, -4.7, -4.25, dw, bevel=0.008, seg=2))
    for x in (-1.46, -0.34):
        for z in (-4.66, -4.29):
            P.append(box('dl', x - 0.02, x + 0.02, F, F + 0.71, z - 0.02, z + 0.02, dw, bevel=0.005, seg=1))
    P.append(box('dd', -0.85, -0.36, F + 0.6, F + 0.71, -4.68, -4.28, dw, bevel=0.004, seg=1))
    P += shaker_front(-0.84, -0.37, F + 0.61, F + 0.7, -4.28, 'z', 1, dw, knob=(-0.6, F + 0.655))
    P += chair(-0.95, F, -3.95, math.pi, pt(0xe8d8a0, 0.45))
    P.append(place(lathe('dlamp', [(0, 0), (0.07, 0), (0.07, 0.015), (0.012, 0.025), (0.012, 0.3), (0, 0.3)], pt(0xd04a3a, 0.35), 14), -1.35, F + 0.74, -4.55))
    P.append(place(lathe('dlsh', [(0.0, 0), (0.03, 0.0), (0.08, -0.1), (0.075, -0.1), (0.025, -0.005)], pt(0xd04a3a, 0.35), 16, closed_top=False, closed_bot=False), -1.28, F + 1.06, -4.5, pitch=0.5))
    for i, (x, z, c) in enumerate(((-0.95, -4.45, 0xf4f0e6), (-0.7, -4.5, 0xf4f0e6))):
        P.append(rbox('paper', x, F + 0.742, z, 0.3, 0.002, 0.21, 0.0005, pt(c, 0.8), seg=1, yaw=0.2 - i * 0.35))
    P.append(place(lathe('cup', [(0, 0), (0.035, 0), (0.035, 0.1), (0.032, 0.1), (0.032, 0.005), (0, 0.005)], pt(0x3a8a6a, 0.3), 14), -0.45, F + 0.74, -4.55))
    for i in range(5):
        P.append(cyl('crayon', -0.45 + math.cos(i * 1.3) * 0.015, F + 0.76, -4.55 + math.sin(i * 1.3) * 0.015, 0.005, 0.005, 0.14, pt([0xd03030, 0x3060d0, 0xe0c030, 0x30a050, 0x9040c0][i], 0.5), 6))
    # drawings and a letter to Santa on the wall above the desk
    for i, (x, y, c) in enumerate(((-1.2, F + 1.35, 0x88a8c8), (-0.65, F + 1.45, 0xe8a0a8), (-0.9, F + 1.05, 0xf0e8d0))):
        P.append(box('dr', x - 0.15, x + 0.15, y - 0.11, y + 0.11, -4.7, -4.695, pt(0xf4f0e6, 0.8)))
        P.append(box('dr2', x - 0.09, x + 0.07, y - 0.06, y + 0.05, -4.695, -4.694, pt(c, 0.8)))
        P.append(sphere('pin', x, y + 0.09, -4.693, 0.008, pt(0xd03030, 0.3), segs=6, rings=4))
    # toy shelf against the landing wall (x 0.42..0.82, z -3.9..-2.9, to F+0.9)
    tsw = pt(0xf0d8a8, 0.45)
    P.append(box('ts', 0.42, 0.85, F, F + 0.9, -3.9, -2.9, tsw, bevel=0.006, seg=1))
    bool_cut(P[-1], [cutter(0.4, 0.83, F + 0.06, F + 0.42, -3.86, -2.94), cutter(0.4, 0.83, F + 0.46, F + 0.84, -3.86, -2.94)])
    for i, (y, z, c) in enumerate(((F + 0.06, -3.6, 0x3a6aa8), (F + 0.06, -3.15, 0xc8a040), (F + 0.46, -3.7, 0xb03a3a), (F + 0.46, -3.25, 0x4a8a5a))):
        P.append(rbox('toy', 0.62, y + 0.1, z, 0.22, 0.2, 0.22, 0.03, pt(c, 0.4), seg=2, yaw=0.2 * i))
    P.append(soft('teddy', 0.62, F + 0.98, -3.4, 0.2, 0.18, 0.2, fb(0x9a6a3a), e=0.6, puff=0.2))
    P.append(sphere('teddyh', 0.62, F + 1.14, -3.4, 0.08, fb(0x9a6a3a), segs=12, rings=8))
    # paper stars strung across the wall over the bed
    pts = [(-6.69, F + 2.1 - 0.12 * math.sin(i / 20 * math.pi), -4.6 + i / 20 * 1.9) for i in range(21)]
    pts = [(-6.68, y, z) for (_, y, z) in pts]
    P.append(sweep('string', [(0.002, 0.002), (-0.002, 0.002), (-0.002, -0.002), (0.002, -0.002)], pts, pt(0xe8e0d0, 0.5)))
    for i in range(0, 21, 3):
        x, y, z = pts[i]
        s = star_mesh(0.05, 0.022, 0.006, pt([0xe8c040, 0xe8a0b0, 0x88b8e8][i % 3], 0.5))
        place(s, x + 0.01, y - 0.06, z, yaw=math.pi / 2)
        P.append(s)
    P += rug(-3.6, -2.6, 1.6, 1.1, F, 0xb8a6c8, 0xd8c8e0, fringe=False)
    from interior import picture
    P += picture(0.84, F + 1.5, -3.4, 0.4, 0.5, 'x', -1, 0xd8a0b0)


def parents(P):
    w = wd(0x6a4a34, 0.45)
    P.append(box('pb', -5.9, -4.1, F, F + 0.3, 2.15, 4.25, w, bevel=0.01, seg=2))
    P.append(box('pbh', -5.95, -4.05, F, F + 1.1, 4.25, 4.32, w, bevel=0.01, seg=2))
    P.append(soft('pmat', -5.0, F + 0.4, 3.2, 1.75, 0.2, 2.05, fb(0xe6e0d4), e=0.25))
    P.append(drape_sheet('pq', -5.85, -4.15, 2.2, 3.7, F + 0.52, 0.25, mat('knit', 0x4a5a7a), seed=6, sides=('e', 'w', 'n')))
    for x in (-5.45, -4.55):
        P.append(soft('pp', x, F + 0.58, 3.95, 0.6, 0.13, 0.32, fb(0xf2eee6), e=0.35, puff=0.4))
    for x in (-6.3, -3.7):
        P.append(box('pns', x - 0.22, x + 0.22, F, F + 0.55, 3.9, 4.3, w, bevel=0.006, seg=1))


def bath(P):
    por = pt(0xf2f0ea, 0.15)
    ch = mat('metal', 0xc8c8c8, 0.15)
    # clawfoot tub (x 5.4..6.8, z -3.975..-3.225, to F+0.55)
    tub = soft('tub', 6.05, F + 0.36, -3.6, 1.3, 0.42, 0.72, por, e=0.35)
    bool_cut(tub, [soft('tubin', 6.05, F + 0.5, -3.6, 1.18, 0.5, 0.6, por, e=0.4)])
    P.append(tub)
    for x in (5.55, 6.55):
        for z in (-3.85, -3.35):
            P.append(place(lathe('claw', [(0, 0), (0.04, 0), (0.03, 0.06), (0.02, 0.15), (0, 0.15)], mat('metal', 0xb8933e, 0.3), 10), x, F, z))
    P.append(cyl('ttap', 6.62, F + 0.55, -3.6, 0.015, 0.015, 0.2, ch, 10))
    P.append(soft('duck', 5.65, F + 0.6, -3.3, 0.1, 0.07, 0.07, pt(0xf0c020, 0.3), e=0.7))
    P.append(sphere('duckh', 5.69, F + 0.66, -3.3, 0.035, pt(0xf0c020, 0.3), segs=10, rings=7))
    # pedestal sink (x 3.9..4.5, z 4.15..4.65, to F+0.85), mirror cabinet over it
    P.append(place(lathe('ped', [(0, 0), (0.12, 0), (0.08, 0.1), (0.07, 0.6), (0.1, 0.72), (0, 0.72)], por, 18), 4.2, F, 4.48))
    basin = soft('basin', 4.2, F + 0.79, 4.42, 0.58, 0.12, 0.46, por, e=0.35)
    bool_cut(basin, [soft('bin', 4.2, F + 0.85, 4.42, 0.46, 0.14, 0.32, por, e=0.5)])
    P.append(basin)
    P.append(cyl('stap', 4.2, F + 0.84, 4.62, 0.012, 0.012, 0.14, ch, 8))
    P.append(box('mir', 3.92, 4.48, F + 1.15, F + 1.75, 4.56, 4.7, pt(0xe8e4dc, 0.35), bevel=0.01, seg=2))
    P.append(box('mirg', 3.96, 4.44, F + 1.19, F + 1.71, 4.555, 4.56, mat('metal', 0x8a98a0, 0.05)))
    # towel rail with towels, a bath mat
    P.append(cyl('trl', 0, 0, 0, 0.01, 0.01, 0.7, ch, 8))
    place(P[-1], 4.55, F + 1.0, 4.66, roll=-math.pi / 2)
    P.append(drape_sheet('towel', 4.65, 5.05, 4.6, 4.66, F + 1.01, 0.45, fb(0x6a9a9a), sides=('n', 's'), seed=11, fold=0.01, thick=0.012))
    P.append(drape_sheet('towel2', 5.8, 6.2, -3.98, -3.95, F + 0.56, 0.3, fb(0xe8e0d0), sides=('n', 's'), seed=12, fold=0.01, thick=0.012))
    P += rug(6.0, -2.9, 0.8, 0.5, F, 0x88b0b0, 0xa8c8c8, fringe=False)
    # toilet against the east wall (x 6.2..6.65, z 0.3..0.9)
    P.append(place(lathe('wc', [(0, 0), (0.12, 0), (0.1, 0.2), (0.18, 0.38), (0.19, 0.42), (0, 0.42)], por, 18), 6.35, F, 0.6))
    P.append(soft('wcs', 6.35, F + 0.43, 0.6, 0.42, 0.04, 0.36, pt(0xe8e4dc, 0.3), e=0.5))
    P.append(box('cist', 6.5, 6.69, F + 0.42, F + 0.85, 0.38, 0.82, por, bevel=0.02, seg=2))


def landing(P):
    P += rug(1.7, -2.6, 0.7, 3.4, F, 0x5a3a4a, 0x7a5a6a, fringe=False)
    from interior import picture
    P += picture(1.16, F + 1.6, -2.4, 0.5, 0.65, 'x', 1, 0x6a8a7a)
    # a small chest of drawers at the end of the landing, a plant on it
    cw = wd(0x5a3c26, 0.45)
    P.append(box('chest', 2.4, 3.3, F, F + 0.8, -4.7, -4.25, cw, bevel=0.006, seg=1))
    for i in range(3):
        y0 = F + 0.08 + i * 0.235
        P += shaker_front(2.42, 3.28, y0, y0 + 0.22, -4.25, 'z', 1, cw, stile=0.04)
        P.append(box('pull', 2.8, 2.9, y0 + 0.1, y0 + 0.12, -4.235, -4.22, mat('metal', 0x8a7a5a, 0.3), bevel=0.004, seg=1))
    P.append(place(lathe('pot', [(0, 0), (0.08, 0), (0.1, 0.16), (0, 0.16)], pt(0xb8623a, 0.6), 14), 2.85, F + 0.8, -4.5))
    for i in range(7):
        a = i / 7 * math.tau
        P.append(sphere('lf', 2.85 + math.cos(a) * 0.08, F + 1.02 + (i % 2) * 0.05, -4.5 + math.sin(a) * 0.08, 0.07, mat('needles', 0x2a5a32), 1.0, 0.5, 1.6, segs=8, rings=5))


def build(level, glow):
    global GLOW
    GLOW = glow
    for name, fn in (('living', living), ('tree', xmas_tree), ('kitchen', kitchen), ('hall', hall), ('mina', mina), ('parents', parents), ('bath', bath), ('landing', landing)):
        P = []
        fn(P)
        P = [p for p in P if p is not None and p.name in bpy.data.objects]
        join(P, 'f_' + name)
