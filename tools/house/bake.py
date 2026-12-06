# Lightmaps: split the house into atlases (ground floor, upper floor, outside), unwrap a second UV for each, bake
# diffuse light (direct + indirect, no colour) with Cycles, denoise, and export the game's files:
#   public/house/house.glb        three meshes (one per atlas), materials named p<pattern>_<rrggbb>
#   public/house/lm-<atlas>.webp  lightmaps, sqrt-encoded against a per-atlas maximum (see house.json)
#   public/house/lm-<atlas>-m.webp half size, for phones
#   public/house/house.json       bulbs, lit panes, lightmap scales
#   python tools/house/bake.py [house.blend] [--samples N] [--size N] [--only int0,int1,ext]
import sys, os, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'house')
EXT_MATS = ('p14_2a1a18', 'p16_6d6862')       # outer face of the shell: siding backing, foundation stone


def arg(name, default):
    if name in sys.argv:
        return type(default)(sys.argv[sys.argv.index(name) + 1])
    return default


def gy(v):          # blender -> game y
    return v.z


def split_objects():
    """copy every visible mesh into three atlas objects (int0 = ground floor, int1 = upper floor, ext = outside)"""
    groups = {'int0': [], 'int1': [], 'ext': []}
    srcs = [o for o in bpy.data.objects if o.type == 'MESH' and not o.get('bake_only') and o.users_collection[0].name in ('int', 'ext')]
    for o in srcs:
        me = o.data.copy()
        me.transform(o.matrix_world)
        dens = float(o.get('lmd', 1.0))
        bm = bmesh.new(); bm.from_mesh(me)
        names = [m.name if m else '' for m in me.materials]
        buckets = {'int0': [], 'int1': [], 'ext': []}
        is_ext = o.users_collection[0].name == 'ext'
        for f in bm.faces:
            nm = names[f.material_index] if f.material_index < len(names) else ''
            if is_ext or nm.startswith(EXT_MATS): k = 'ext'
            else: k = 'int0' if f.calc_center_median().z < 2.9 else 'int1'
            buckets[k].append(f.index)
        for k, idx in buckets.items():
            if not idx: continue
            b2 = bm.copy()
            keep = set(idx)
            bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context='FACES')
            m2 = bpy.data.meshes.new(o.name + '_' + k)
            b2.to_mesh(m2); b2.free()
            for m in me.materials: m2.materials.append(m)
            ob = bpy.data.objects.new(o.name + '_' + k, m2)
            bpy.context.scene.collection.objects.link(ob)
            ob['lmd'] = dens
            groups[k].append(ob)
        bm.free(); bpy.data.meshes.remove(me)
        o.hide_render = True; o.hide_viewport = True
    return groups


def area3d(me):
    return sum(p.area for p in me.polygons)


def uv_area(me, layer):
    uv = me.uv_layers[layer].data
    a = 0.0
    for p in me.polygons:
        idx = list(p.loop_indices)
        pts = [uv[i].uv for i in idx]
        s = 0.0
        for i in range(len(pts)):
            x0, y0 = pts[i]; x1, y1 = pts[(i + 1) % len(pts)]
            s += x0 * y1 - x1 * y0
        a += abs(s) / 2
    return a


def unwrap(ob):
    me = ob.data
    for l in list(me.uv_layers): me.uv_layers.remove(l)
    me.uv_layers.new(name='lm')
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    a3, au = area3d(me), uv_area(me, 'lm')
    if au > 0:
        k = math.sqrt(ob['lmd'] * a3 / au)
        for d in me.uv_layers['lm'].data: d.uv = d.uv * k


def atlas(objs, name, margin):
    for o in objs: unwrap(o)
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def bake(ob, size, samples):
    sc = bpy.context.scene
    img = bpy.data.images.new('lm_' + ob.name, size, size, float_buffer=True, alpha=False)
    for m in ob.data.materials:
        if not m: continue
        nt = m.node_tree
        n = nt.nodes.get('LMBAKE') or nt.nodes.new('ShaderNodeTexImage')
        n.name = 'LMBAKE'; n.image = img
        nt.nodes.active = n
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc.cycles.samples = samples
    t = time.time()
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, margin_type='EXTEND', use_clear=True, uv_layer='lm')
    print('baked', ob.name, size, samples, round(time.time() - t), 's', flush=True)
    return img


def denoise(img):
    """OIDN through the compositor of a throw-away scene (needs libEGL even on CPU); None if it fails"""
    try:
        w, h = img.size
        sc = bpy.data.scenes.get('dn') or bpy.data.scenes.new('dn')
        if not sc.camera:
            c = bpy.data.objects.new('dncam', bpy.data.cameras.new('dncam')); sc.collection.objects.link(c); sc.camera = c
        tree = bpy.data.node_groups.new('dn', 'CompositorNodeTree')
        sc.compositing_node_group = tree
        i = tree.nodes.new('CompositorNodeImage'); i.image = img
        d = tree.nodes.new('CompositorNodeDenoise')
        out = tree.nodes.new('NodeGroupOutput')
        tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        tree.links.new(i.outputs[0], d.inputs[0]); tree.links.new(d.outputs[0], out.inputs[0])
        sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
        sc.render.image_settings.file_format = 'OPEN_EXR'
        sc.view_settings.view_transform = 'Standard'
        path = os.path.join(HERE, 'out', 'dn_' + img.name + '.exr')
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True, scene='dn')
        r = bpy.data.images.load(path)
        px = np.array(r.pixels[:], dtype=np.float32).reshape(h, w, 4)
        bpy.data.images.remove(r); bpy.data.node_groups.remove(tree)
        return px
    except Exception as e:
        print('denoise skipped:', e)
        return None


def encode(px, name, size):
    from PIL import Image
    rgb = np.clip(px[..., :3], 0, None)
    lum = rgb.max(axis=2)
    mx = float(np.percentile(lum[lum > 1e-5], 99.7)) if (lum > 1e-5).any() else 1.0
    mx = max(mx, 0.05)
    enc = np.sqrt(np.clip(rgb / mx, 0, 1))
    im = Image.fromarray((np.flipud(enc) * 255 + 0.5).astype(np.uint8), 'RGB')
    os.makedirs(OUT, exist_ok=True)
    im.save(os.path.join(OUT, 'lm-%s.webp' % name), quality=90, method=6)
    im.resize((size // 2, size // 2), Image.LANCZOS).save(os.path.join(OUT, 'lm-%s-m.webp' % name), quality=88, method=6)
    np.save(os.path.join(HERE, 'out', 'lm-%s.npy' % name), px[..., :3].astype(np.float16))
    return mx


def export_bin(objs, meta):
    """house.bin (gzip): per atlas, deduplicated vertices and a triangle list, ready for the GPU:
         pos  uint16 x3   quantised to the atlas bounds (meta.meshes[i].min / max)
         nrm  int8 x3     (+1 pad byte)
         uv   uint16 x2   lightmap, already flipped for an un-flipped texture
         mat  uint16      index into meta.materials ([pattern, 0xrrggbb])
         idx  uint32 x3 per triangle, delta-coded against the previous index (decoded on load)
    """
    import gzip, re
    mats, mat_id = [], {}
    blobs, info = [], []
    off = 0
    for ob in objs:
        me = ob.data
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl)
        tm = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', tm)
        nl = len(me.loops)
        lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        uv = np.empty(nl * 2, np.float32); me.uv_layers['lm'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        # materials -> global table
        local = []
        for m in me.materials:
            name = m.name if m else 'p0_808080'
            mm = re.match(r'p(\d+)_([0-9a-f]{6})', name)
            key = (int(mm.group(1)), int(mm.group(2), 16)) if mm else (0, 0x808080)
            if key not in mat_id: mat_id[key] = len(mats); mats.append(list(key))
            local.append(mat_id[key])
        local = np.array(local or [0], np.uint16)
        L = tl                                    # corner loops, 3 per triangle
        P = co[lv[L]][:, [0, 2, 1]] * np.array([1, 1, -1], np.float32)     # blender (x, y, z) -> game (x, z, -y)
        N = cn[L][:, [0, 2, 1]] * np.array([1, 1, -1], np.float32)
        U = uv[L].copy(); U[:, 1] = 1.0 - U[:, 1]
        M = local[np.repeat(tm, 3)]
        lo, hi = P.min(0), P.max(0)
        qp = np.round((P - lo) / np.maximum(hi - lo, 1e-6) * 65535).astype(np.uint16)
        qn = np.clip(np.round(N * 127), -127, 127).astype(np.int8)
        qu = np.clip(np.round(U * 65535), 0, 65535).astype(np.uint16)
        rec = np.zeros(len(L), dtype=[('p', np.uint16, 3), ('n', np.int8, 4), ('u', np.uint16, 2), ('m', np.uint16)])
        rec['p'] = qp; rec['n'][:, :3] = qn; rec['u'] = qu; rec['m'] = M
        uniq, inv = np.unique(rec.view(np.dtype((np.void, rec.dtype.itemsize))), return_inverse=True)
        uniq = uniq.view(rec.dtype).reshape(-1)
        # keep first-use order so the index deltas stay small
        first = np.full(len(uniq), len(inv), np.int64); np.minimum.at(first, inv, np.arange(len(inv)))
        order = np.argsort(first); remap = np.empty_like(order); remap[order] = np.arange(len(order))
        uniq = uniq[order]; idx = remap[inv].astype(np.int64)
        d = np.diff(np.concatenate([[0], idx])).astype(np.int32)
        nv = len(uniq)
        parts = [np.ascontiguousarray(uniq['p']).tobytes(), np.ascontiguousarray(uniq['n']).tobytes(), np.ascontiguousarray(uniq['u']).tobytes(),
                 np.ascontiguousarray(uniq['m']).tobytes(), d.tobytes()]
        # pad every array to 4 bytes
        buf = b''
        offs = []
        for p in parts:
            offs.append(off + len(buf)); buf += p
            while len(buf) % 4: buf += b'\0'
        blobs.append(buf)
        info.append({'name': ob.name, 'verts': nv, 'tris': nt, 'min': [float(v) for v in lo], 'max': [float(v) for v in hi],
                     'pos': offs[0], 'nrm': offs[1], 'uv': offs[2], 'mat': offs[3], 'idx': offs[4]})
        off += len(buf)
        print('mesh', ob.name, nv, 'verts', nt, 'tris', flush=True)
    raw = b''.join(blobs)
    path = os.path.join(OUT, 'house.bin')
    with open(path, 'wb') as f: f.write(gzip.compress(raw, 9))
    meta['materials'] = mats; meta['meshes'] = info
    print('exported', path, len(raw) // 1024, 'KB raw', os.path.getsize(path) // 1024, 'KB gz', flush=True)


def main():
    blend = next((a for a in sys.argv[1:] if a.endswith('.blend')), os.path.join(HERE, 'out', 'house.blend'))
    samples = arg('--samples', 256)
    size = arg('--size', 2048)
    only = arg('--only', 'int0,int1,ext').split(',')
    bpy.ops.wm.open_mainfile(filepath=blend)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 0; sc.cycles.transparent_max_bounces = 2
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 6
    import importlib
    # bulbs and panes come from the build: re-run the parts that list them
    meta = json.load(open(os.path.join(HERE, 'out', 'meta.json')))
    groups = split_objects()
    atl = {}
    for k, objs in groups.items():
        atl[k] = atlas(objs, k, 0.002 if k != 'ext' else 0.0015)
        print('atlas', k, len(atl[k].data.polygons), 'faces', flush=True)
    meta['lightmaps'] = {}
    for k in only:
        img = bake(atl[k], size, samples)
        px = denoise(img)
        if px is None:
            px = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
        mx = encode(px, k, size)
        meta['lightmaps'][k] = {'max': mx, 'size': size}
        print('lightmap', k, 'max', mx, flush=True)
    old = os.path.join(OUT, 'house.json')
    if os.path.exists(old):
        prev = json.load(open(old)).get('lightmaps', {})
        for k, v in prev.items(): meta['lightmaps'].setdefault(k, v)
    export_bin([atl[k] for k in ('int0', 'int1', 'ext')], meta)
    json.dump(meta, open(os.path.join(OUT, 'house.json'), 'w'), separators=(',', ':'))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'out', 'baked.blend'))


if __name__ == '__main__':
    main()
