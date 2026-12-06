# Builds Mina's house in Blender from the level data, so the walls on screen are exactly the walls Santa bumps into.
#   node tools/house/export-level.ts                      (level.ts -> level.json)
#   python tools/house/build.py [out.blend]               (bpy, Blender 4.2+ as a module, or blender -b -P)
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import lib
import shell, interior, exterior, lighting

HERE = os.path.dirname(os.path.abspath(__file__))
DECIMATE = [('pine', 0.8), ('neighbour', 0.5), ('fence', 0.45), ('pickets', 0.6), ('streetlamp', 0.5), ('snowman', 0.5)]


def main(out):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    level = json.load(open(os.path.join(HERE, 'level.json')))
    sh = shell.build(level)
    print('shell', len(sh.data.polygons), 'faces', round(time.time() - t0, 1), 's')
    interior.build(level, sh)
    print('interior', round(time.time() - t0, 1), 's')
    exterior.build(level, interior.GLOW)
    print('exterior', round(time.time() - t0, 1), 's')
    lighting.build(level)
    # the yard is seen from a distance: thin out what has polygons to spare
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or o.get('bake_only'): continue
        k = next((r for p, r in DECIMATE if o.name.startswith(p)), None)
        if k is None: continue
        m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = k; m.use_collapse_triangulate = True
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
            bpy.ops.object.modifier_apply(modifier='dec')
    print('decimated', round(time.time() - t0, 1), 's')
    meta = {'glow': [[round(v, 4) for v in (x, y, z, r)] + [round(c, 3) for c in col] + [tw] for (x, y, z, r, col, tw) in interior.GLOW],
            'panes': [[round(v, 4) for v in (x, y, z, w, h, nx, nz)] + [round(c, 3) for c in warm] for (x, y, z, w, h, nx, nz, warm, yaw) in exterior.PANES]}
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(meta, open(os.path.join(os.path.dirname(out), 'meta.json'), 'w'))
    n = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('objects', len(bpy.data.objects), 'faces', n)
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print('saved', out, round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a.endswith('.blend')]
    main(args[0] if args else os.path.join(HERE, 'out', 'house.blend'))
