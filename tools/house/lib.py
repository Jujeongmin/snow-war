# Helpers for building the house in Blender. Everything is written in game coordinates (metres, y up, north = -z)
# and converted to Blender's (x, -z, y) on the way in, so the glTF export (+Y up) lands back on the game's axes.
import math, random
import bpy, bmesh
from mathutils import Vector, Matrix

rng = random.Random(7)


def G(x, y, z):
    """game -> blender"""
    return Vector((x, -z, y))


# ------------------------------------------------------------------------------------------------ materials
# Exported materials are named p<pattern>_<rrggbb>[_r<roughness>] and the game turns the name back into a colour and
# a surface pattern. 'glass' and 'e_*' (emitters, bake only) are special.
PAT = dict(none=0, wallpaper=1, planks=2, checker=3, brick=4, tile=5, carpet=6, wood=7, fabric=8, shingle=9,
           siding=10, plaster=11, snow=12, knit=13, paint=14, metal=15, stone=16, needles=17, bark=18, soot=19, paper=20)


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexrgb(h):
    return [srgb_to_lin(((h >> s) & 255) / 255) for s in (16, 8, 0)]


_mats = {}


def mat(pat, h, rough=None):
    name = 'p%d_%06x' % (PAT[pat] if isinstance(pat, str) else pat, h) + ('' if rough is None else '_r%02d' % int(rough * 99))
    m = _mats.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    r, g, bb = hexrgb(h)
    b.inputs['Base Color'].default_value = (r, g, bb, 1)
    b.inputs['Roughness'].default_value = 0.8 if rough is None else rough
    _mats[name] = m
    return m


def emit(h, strength, name=None):
    name = name or 'e_%06x_%g' % (h, strength)
    m = _mats.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    r, g, bb = hexrgb(h)
    e.inputs['Color'].default_value = (r, g, bb, 1); e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], o.inputs[0])
    _mats[name] = m
    return m


# ------------------------------------------------------------------------------------------------ objects
COLL = {}


def coll(name):
    c = COLL.get(name)
    if c: return c
    c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c); COLL[name] = c
    return c


def obj_from_bm(name, bm, mats, group='int'):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    coll(group).objects.link(ob)
    return ob


def bm_box(bm, x0, x1, y0, y1, z0, z1, mi=0, faces='all'):
    """axis-aligned box in game coords; faces: set of 'px','nx','py','ny','pz','nz' to keep"""
    c = [G(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    v = [bm.verts.new(p) for p in c]
    # index: x*4 + y*2 + z
    F = {
        'px': (4, 6, 7, 5), 'nx': (0, 1, 3, 2), 'py': (2, 3, 7, 6), 'ny': (0, 4, 5, 1), 'pz': (1, 5, 7, 3), 'nz': (0, 2, 6, 4),
    }
    out = []
    for k, ids in F.items():
        if faces != 'all' and k not in faces: continue
        f = bm.faces.new([v[i] for i in ids]); f.material_index = mi; out.append(f)
    return v, out


def fix_normals(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def box(name, x0, x1, y0, y1, z0, z1, m, bevel=0.0, seg=2, group='int'):
    bm = bmesh.new()
    bm_box(bm, x0, x1, y0, y1, z0, z1)
    fix_normals(bm)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01),
                        segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    return obj_from_bm(name, bm, [m], group)


def rbox(name, cx, cy, cz, w, h, d, r, m, seg=3, yaw=0.0, group='int', taper=0.0, pitch=0.0, roll=0.0):
    """rounded box centred at (cx, cy, cz), turned by yaw (game, about y). taper narrows the top (fraction)."""
    bm = bmesh.new()
    bm_box(bm, -w / 2, w / 2, -h / 2, h / 2, -d / 2, d / 2)
    fix_normals(bm)
    if taper:
        for v in bm.verts:
            if v.co.z > 0: v.co.x *= (1 - taper); v.co.y *= (1 - taper)
    r = min(r, w / 2.02, h / 2.02, d / 2.02)
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    ob = obj_from_bm(name, bm, [m], group)
    place(ob, cx, cy, cz, yaw, pitch, roll)
    return ob


def place(ob, x, y, z, yaw=0.0, pitch=0.0, roll=0.0, scale=None):
    ob.location = G(x, y, z)
    # game yaw about +y is blender rotation about +z (same handedness after the axis swap)
    ob.rotation_mode = 'YXZ'
    ob.rotation_euler = (pitch, -roll, yaw)
    if scale is not None: ob.scale = scale if hasattr(scale, '__len__') else (scale, scale, scale)
    return ob


def lathe(name, prof, m, segs=24, group='int', closed_top=True, closed_bot=True):
    """surface of revolution about the game y axis; prof = [(radius, y), ...] bottom to top"""
    bm = bmesh.new()
    rings = []
    for r, y in prof:
        ring = []
        for i in range(segs):
            a = i / segs * math.tau
            ring.append(bm.verts.new(G(math.cos(a) * r, y, math.sin(a) * r)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if closed_bot and prof[0][0] > 1e-4: bm.faces.new(list(reversed(rings[0])))
    if closed_top and prof[-1][0] > 1e-4: bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    fix_normals(bm)
    for f in bm.faces: f.smooth = True
    return obj_from_bm(name, bm, [m], group)


def sweep(name, prof, path, m, group='int', up=(0, 1, 0), closed=False, cap=True, smooth=False):
    """extrude a 2D profile [(u, v)] along a polyline path [(x, y, z)] (game coords). u runs sideways, v along `up`."""
    bm = bmesh.new()
    P = [Vector(p) for p in path]
    upv = Vector(up)
    rings = []
    n = len(P)
    for i in range(n):
        if closed:
            t = (P[(i + 1) % n] - P[i - 1]).normalized()
        else:
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        side = t.cross(upv)
        if side.length < 1e-6: side = t.cross(Vector((1, 0, 0)))
        side.normalize(); vv = side.cross(t).normalized()
        # mitre: scale the profile at corners
        k = 1.0
        if 0 < i < n - 1 or closed:
            a = (P[i] - P[i - 1]).normalized(); b = (P[(i + 1) % n] - P[i]).normalized()
            c = max(0.3, a.dot(b) * 0.5 + 0.5); k = 1 / math.sqrt(c)
        ring = []
        for u, v in prof:
            q = P[i] + side * (u * k) + vv * v
            ring.append(bm.verts.new(G(q.x, q.y, q.z)))
        rings.append(ring)
    m_ = len(prof)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for j in range(m_):
            k2 = (j + 1) % m_
            bm.faces.new((a[j], a[k2], b[k2], b[j]))
    if cap and not closed:
        bm.faces.new(rings[0]); bm.faces.new(list(reversed(rings[-1])))
    fix_normals(bm)
    if smooth:
        for f in bm.faces: f.smooth = True
    return obj_from_bm(name, bm, [m], group)


def cyl(name, x, y0, z, r0, r1, h, m, segs=16, group='int', yaw=0.0):
    return place(lathe(name, [(r0, 0), (r1, h)], m, segs, group), x, y0, z, yaw)


def sphere(name, x, y, z, r, m, sx=1, sy=1, sz=1, group='int', segs=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    for f in bm.faces: f.smooth = True
    ob = obj_from_bm(name, bm, [m], group)
    ob.location = G(x, y, z); ob.scale = (sx, sz, sy)
    return ob


def apply_mods(ob):
    """bake modifiers into the mesh"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    return ob


def subsurf(ob, levels=2):
    md = ob.modifiers.new('ss', 'SUBSURF'); md.levels = levels; md.render_levels = levels
    for p in ob.data.polygons: p.use_smooth = True
    return apply_mods(ob)


def bevel_mod(ob, w, seg=2, angle=40):
    md = ob.modifiers.new('bv', 'BEVEL'); md.width = w; md.segments = seg; md.limit_method = 'ANGLE'
    md.angle_limit = math.radians(angle); md.harden_normals = False
    return apply_mods(ob)


def bool_cut(ob, cutters, op='DIFFERENCE'):
    for c in cutters:
        md = ob.modifiers.new('b', 'BOOLEAN'); md.operation = op; md.object = c; md.solver = 'EXACT'
    apply_mods(ob)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return ob


def cutter(x0, x1, y0, y1, z0, z1):
    bm = bmesh.new(); bm_box(bm, x0, x1, y0, y1, z0, z1); fix_normals(bm)
    me = bpy.data.meshes.new('cut'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('cut', me); bpy.context.scene.collection.objects.link(ob); ob.hide_render = True
    return ob


def join(objs, name=None):
    objs = [o for o in objs if o is not None]
    if not objs: return None
    ctx = {'active_object': objs[0], 'selected_editable_objects': objs, 'selected_objects': objs}
    with bpy.context.temp_override(**ctx):
        bpy.ops.object.join()
    if name: objs[0].name = name
    return objs[0]


def dup(ob, x=0, y=0, z=0, yaw=0.0, group=None):
    o2 = ob.copy(); o2.data = ob.data.copy()
    (coll(group) if group else ob.users_collection[0]).objects.link(o2)
    o2.location = ob.location + Vector((x, -z, y)); o2.rotation_mode = 'YXZ'
    o2.rotation_euler = (ob.rotation_euler[0], ob.rotation_euler[1], ob.rotation_euler[2] + yaw)
    return o2


def jitter(ob, amt, seed=0):
    """nudge vertices a little (soft, hand-made irregularity)"""
    r = random.Random(seed)
    for v in ob.data.vertices:
        v.co += Vector((r.uniform(-amt, amt), r.uniform(-amt, amt), r.uniform(-amt, amt)))
    return ob


def displace_noise(ob, amt, scale=6.0, seed=0, axis=None):
    """smooth noise displacement along normals (cloth folds, snow drifts)"""
    from mathutils import noise
    ob.data.update()
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in ob.data.vertices:
        p = v.co * scale + off
        d = noise.noise(p) * amt
        n = Vector(axis) if axis else v.normal
        v.co += n * d
    return ob
