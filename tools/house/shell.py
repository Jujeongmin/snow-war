# The structure of the house: every wall, floor and ceiling box of the level unioned into one solid, then each face
# given the finish of the room it faces (wallpaper, tile, boards, plaster, painted reveals, foundation stone).
# The same mesh gives the paths for the mouldings: wherever a papered wall meets a floor (skirting) or a ceiling
# (cornice), the shared edges are chained into polylines.
import math
import bpy, bmesh
from mathutils import Vector
from lib import G, mat, box, cutter, coll, obj_from_bm, bm_box, fix_normals

F2 = 3.0
CEIL = (2.8, 5.8)
FLOORS = (0.0, F2)

ROOMS = None


def game(v):
    return (v.x, v.z, -v.y)


def room_at(x, y, z):
    for r in ROOMS:
        R = r['rect']
        if abs(y - (r['y'] + 1.4)) < 1.45 and R['x0'] + 0.1 <= x <= R['x1'] - 0.1 and R['z0'] + 0.1 <= z <= R['z1'] - 0.1:
            return r['id']
    return None


# wall bands: (axis the wall runs along, fixed-coordinate range, extra test)
XRUN = [(-5.0, -4.7, None), (4.7, 5.0, None), (-0.15, 0.15, lambda x, y, z: y > 3.0 and x < 1.0)]
ZRUN = [(-7.0, -6.7), (6.7, 7.0), (0.85, 1.15), (3.35, 3.65)]

# finishes
C = dict(
    ceil=0xd9d1c1, trim=0xe3dccb, siding_bg=0x2a1a18, stone=0x6d6862, soot=0x1b1715,
    living=0x4f6a56, hall=0xb09872, kitchen=0xd2c7a3, mina=0xc99aa2, parents=0x7d8aa0, landing=0xa9977a, bath=0xa9cbc4,
    boards=0x8a5a3a, boards_up=0x7d5236, bath_floor=0xcfc9bc,
)


def in_xrun(x, y, z):
    return any(a <= z <= b and (f is None or f(x, y, z)) for a, b, f in XRUN)


def in_zrun(x, y, z):
    return any(a <= x <= b for a, b in ZRUN)


def inside_fp(x, z, m=0.0):
    return -7 + m < x < 7 - m and -5 + m < z < 5 - m


def finish(c, n):
    """material for a face of the shell (centre c, normal n, game coords); None = drop the face"""
    x, y, z = c
    nx, ny, nz = n
    if abs(ny) > 0.7:
        if y > 5.85: return None
        if y < -0.3: return None
        if ny > 0 and any(abs(y - f) < 0.02 for f in FLOORS) and inside_fp(x, z, 0.29):
            r = room_at(x, y + 0.5, z)
            if r == 'kitchen': return mat('checker', 0xffffff, 0.35)
            if r == 'bath': return mat('tile', C['bath_floor'], 0.3)
            return mat('planks', C['boards'] if y < 1 else C['boards_up'], 0.55)
        if ny < 0 and any(abs(y - f) < 0.02 for f in CEIL) and inside_fp(x, z, 0.29):
            return mat('plaster', C['ceil'])
        if not inside_fp(x, z, -0.01): return mat('stone', C['stone'])
        return mat('paint', C['trim'], 0.5)
    # vertical
    p = (x + nx * 0.08, y, z + nz * 0.08)
    if y > 5.85: return None
    if not inside_fp(p[0], p[2]):
        return mat('stone', C['stone']) if y < 0 else mat('paint', C['siding_bg'])
    # the firebox
    if -6.86 < p[0] < -6.0 and abs(p[2]) < 0.62 and y < 1.02: return mat('soot', C['soot'])
    if abs(nx) > 0.7 and in_xrun(x, y, z): return mat('paint', C['trim'], 0.5)
    if abs(nz) > 0.7 and in_zrun(x, y, z): return mat('paint', C['trim'], 0.5)
    if 2.75 < y < 3.05 and not any(f[0] - 0.01 < y < f[1] + 0.01 for f in [(0, 2.79), (3.01, 5.8)]):
        return mat('paint', C['trim'], 0.5)    # edge of the upper floor round the stairwell
    r = room_at(*p)
    if r is None: return mat('paint', C['trim'], 0.5)
    if r == 'bath': return mat('tile', C['bath'], 0.3)
    return mat('paper', C[r])


def build(level):
    global ROOMS
    ROOMS = level['rooms']
    obs = level['map']['obstacles']
    parts = []
    for o in obs:
        if o['kind'] != 'box': continue
        t = o['tag']
        keep = t in ('wall', 'floor', 'brick') or (t == 'peak' and o['y0'] < 6.0)
        if not keep: continue
        parts.append(cutter(o['x'] - o['hw'], o['x'] + o['hw'], o['y0'], o['h'], o['z'] - o['hd'], o['z'] + o['hd']))
    # the ground floor slab and foundation
    parts.append(cutter(-7, 7, -0.45, 0.0, -5, 5))
    base = parts.pop(0)
    base.name = 'shell'
    cl = bpy.data.collections.new('shell_parts'); bpy.context.scene.collection.children.link(cl)
    for p in parts:
        for c in p.users_collection: c.objects.unlink(p)
        cl.objects.link(p)
    md = base.modifiers.new('u', 'BOOLEAN'); md.operation = 'UNION'; md.operand_type = 'COLLECTION'; md.collection = cl; md.solver = 'EXACT'
    from lib import apply_mods
    apply_mods(base)
    for p in list(cl.objects): bpy.data.objects.remove(p, do_unlink=True)
    bpy.data.collections.remove(cl)
    # front and back doors: cut through the outer walls (the level keeps them shut)
    cuts = [cutter(1.2, 2.1, 0.0, 2.15, 4.6, 5.1), cutter(6.6, 7.1, 0.0, 2.1, 2.5, 3.5)]
    md = None
    for c in cuts:
        md = base.modifiers.new('c', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = c; md.solver = 'EXACT'
    apply_mods(base)
    for c in cuts: bpy.data.objects.remove(c, do_unlink=True)
    base.hide_render = False

    # finishes per face
    me = base.data
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges, delimit={'NORMAL'})
    # split along the room lines so one face never spans two rooms
    for co, no in [((1.0, 0, 0), (1, 0, 0)), ((3.5, 0, 0), (1, 0, 0)), ((0, 0, 0), (0, 1, 0))]:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=co, plane_no=no)
    mats, idx = [], {}
    drop = []
    for f in bm.faces:
        c = game(f.calc_center_median()); n = game(f.normal)
        m = finish(c, n)
        if m is None: drop.append(f); continue
        if m.name not in idx: idx[m.name] = len(mats); mats.append(m)
        f.material_index = idx[m.name]
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    me.materials.clear()
    bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for c in base.users_collection: c.objects.unlink(base)
    coll('int').objects.link(base)
    return base


# ------------------------------------------------------------------------------------------------ moulding paths
def chains(ob, kind):
    """polylines (game coords) along edges where a papered/tiled wall meets the floor ('floor') or ceiling ('ceil').
    Each chain is oriented so the room lies to the left of the run (side = t x up points into the room)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    names = [m.name for m in me.materials]
    is_wall = lambda f: abs(f.normal.z) < 0.3 and (names[f.material_index].startswith('p20_') or names[f.material_index].startswith('p5_'))
    segs = []
    levels = FLOORS if kind == 'floor' else CEIL
    for e in bm.edges:
        a, b = e.verts
        ga, gb = game(a.co), game(b.co)
        if abs(ga[1] - gb[1]) > 1e-4: continue
        if not any(abs(ga[1] - l) < 1e-3 for l in levels): continue
        walls = [f for f in e.link_faces if is_wall(f)]
        others = [f for f in e.link_faces if abs(f.normal.z) > 0.7]
        if not walls or not others: continue
        n = game(walls[0].normal)
        # orient: t = up x n  -> (n.z, 0, -n.x)
        t = (n[2], 0, -n[0])
        d = (gb[0] - ga[0], 0, gb[2] - ga[2])
        if d[0] * t[0] + d[2] * t[2] < 0: ga, gb = gb, ga
        segs.append((tuple(round(v, 4) for v in ga), tuple(round(v, 4) for v in gb), n, names[walls[0].material_index]))
    bm.free()
    # chain
    start = {}
    for s in segs: start.setdefault(s[0], []).append(s)
    used = set(); out = []
    ends = {s[1] for s in segs}
    order = [s for s in segs if s[0] not in ends] + segs
    for s in order:
        if id(s) in used: continue
        pts = [s[0], s[1]]; used.add(id(s)); cur = s
        while True:
            nxt = [q for q in start.get(pts[-1], []) if id(q) not in used]
            if not nxt: break
            cur = nxt[0]; used.add(id(cur)); pts.append(cur[1])
            if pts[-1] == pts[0]: break
        out.append((simplify(pts), s[3]))
    return out


def simplify(pts):
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = Vector(out[-1]), Vector(pts[i]), Vector(pts[i + 1])
        if (b - a).normalized().cross((c - b).normalized()).length < 1e-4: continue
        out.append(pts[i])
    out.append(pts[-1])
    return out
