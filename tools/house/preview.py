# Quick Cycles stills from game-space cameras, to check the model before baking.
#   python preview.py <blend> <out_dir> [name ...]
import math, sys, os
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(__file__))
from lib import G

VIEWS = {
    'living': (-1.2, 1.6, 2.6, -2.1, -0.12),
    'fire': (-3.6, 1.3, 0.3, 1.45, -0.1),
    'tree': (-3.0, 1.5, 1.6, 2.5, -0.12),
    'hall': (1.6, 1.6, -3.8, math.pi + 0.1, 0.05),
    'stairs': (1.5, 1.6, -2.5, math.pi - 0.35, 0.15),
    'kitchen': (3.9, 1.6, 3.3, -0.55, -0.1),
    'mina': (0.2, 4.5, -1.2, 0.95, -0.2),
    'landing': (2.6, 4.6, -4.2, math.pi, -0.15),
    'bath': (3.9, 4.6, -0.2, -0.6, -0.15),
    'out': (9.0, 2.2, 16.0, 0.42, 0.06),
    'out2': (-11.0, 3.0, 12.0, -0.75, 0.0),
}


def cam(x, y, z, yaw, pitch, lens=18):
    c = bpy.data.objects.get('PreviewCam')
    if not c:
        c = bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam'))
        bpy.context.scene.collection.objects.link(c)
    c.data.lens = lens; c.data.clip_start = 0.05; c.data.clip_end = 300
    d = Vector((-math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)))
    c.location = G(x, y, z)
    c.rotation_mode = 'QUATERNION'
    c.rotation_quaternion = G(*d).to_track_quat('-Z', 'Y')
    bpy.context.scene.camera = c
    return c


def render(out, names, w=640, h=360, samples=32):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = 1.0
    os.makedirs(out, exist_ok=True)
    bc = bpy.data.collections.get('bake')
    if bc:
        for o in bc.objects: o.visible_camera = False
    for n in names:
        cam(*VIEWS[n])
        sc.render.filepath = os.path.join(out, n + '.png')
        bpy.ops.render.render(write_still=True)
        print('wrote', sc.render.filepath)
    try:
        from PIL import Image
        ims = [Image.open(os.path.join(out, n + '.png')).convert('RGB') for n in names]
        cols = 2 if len(ims) > 1 else 1
        rows = (len(ims) + cols - 1) // cols
        g = Image.new('RGB', (w * cols, h * rows))
        for i, im in enumerate(ims): g.paste(im, ((i % cols) * w, (i // cols) * h))
        g.save(os.path.join(out, 'grid.png'))
    except Exception as e:
        print('grid', e)


if __name__ == '__main__':
    bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
    render(sys.argv[2], sys.argv[3:] or list(VIEWS))
