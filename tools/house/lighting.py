# The lights the bake sees. They follow the level's lights (tree, embers, night light, fridge, moon through the
# north windows) plus what only the eye needs: the porch lantern, eave bulbs, street lamps, neighbours' windows,
# the night sky, and a faint cool fill so no corridor goes black. Lit zones must stay clearly warmer and brighter.
import math
import bpy
from mathutils import Vector
from lib import G, emit, coll, sphere, box
import interior, exterior

F = 3.0


def point(name, x, y, z, watts, rgb, radius=0.05):
    l = bpy.data.lights.new(name, 'POINT'); l.energy = watts; l.color = rgb; l.shadow_soft_size = radius
    o = bpy.data.objects.new(name, l); o.location = G(x, y, z); coll('bake').objects.link(o)
    return o


def area(name, x, y, z, w, d, watts, rgb):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = watts; l.color = rgb; l.shape = 'RECTANGLE'; l.size = w; l.size_y = d
    o = bpy.data.objects.new(name, l); o.location = G(x, y, z); coll('bake').objects.link(o)   # faces down by default
    return o


def lin(h):
    from lib import hexrgb
    return tuple(hexrgb(h))


def build(level):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('night'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.010, 0.016, 0.04, 1); bg.inputs[1].default_value = 7.0
    # moon
    s = bpy.data.lights.new('moon', 'SUN'); s.energy = 3.2; s.color = (0.62, 0.72, 1.0); s.angle = math.radians(1.5)
    o = bpy.data.objects.new('moon', s); coll('bake').objects.link(o)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (G(0, 0, 0) - G(-2, 16, -18)).normalized().to_track_quat('-Z', 'Y')

    L = {l['kind']: l for l in level['lights'] if l['kind'] != 'moon'}
    # tree: the bulbs (emitters, below) and a warm core so the corner glows
    t = L['tree']
    point('tree', t['x'], t['y'], t['z'], 70.0, lin(0xffb870), 0.35)
    # embers: the coals are an emitter; a low point adds the spill on the hearth
    f = L['fire']
    point('fire', -6.25, 0.3, 0.0, 30.0, lin(0xff6a28), 0.15)
    # night light on Mina's nightstand
    n = L['night']
    point('night', -6.56, F + 0.62, -1.1, 9.0, lin(0xffc890), 0.04)
    # fridge dispenser
    point('fridge', 5.9, 1.0, 1.4, 2.5, lin(0xcfe6ff), 0.03)
    # porch lantern and the street
    point('porch', 2.36, 1.95, 5.18, 45.0, lin(0xffb870), 0.05)
    for x in (-9.0, 6.0, 21.0):
        point('street', x, exterior.GROUND + 3.3, 19.6, 160.0, lin(0xffc070), 0.1)
    # faint fill so nothing goes black (cool, from the ceilings)
    # (k: watts per square metre of ceiling)
    for (x, y, z, w_, d_, k) in [(-3.0, 2.78, 0.0, 5.0, 7.0, 1.0), (2.25, 2.78, -2.6, 1.8, 3.6, 0.9), (5.2, 2.78, -1.0, 2.8, 7.0, 0.8),
                                 (2.25, 2.78, 2.0, 1.0, 4.0, 0.7),
                                 (-3.0, 5.78, -2.4, 5.0, 3.8, 0.7), (2.25, 5.78, -2.6, 1.8, 3.6, 0.8), (5.2, 5.78, -1.0, 2.8, 7.0, 0.7),
                                 (2.6, 5.78, 2.0, 1.0, 4.0, 0.7), (-3.0, 5.78, 2.4, 5.0, 3.8, 0.5)]:
        area('fill', x, y, z, w_, d_, k * w_ * d_, (0.55, 0.62, 0.85))
    # the bulbs, coals and lanterns the game draws, as emitters
    for (x, y, z, r, c, tw) in interior.GLOW:
        k = 6.0 if r < 0.03 else 4.0
        m = emit(rgbhex(c), k)
        e = sphere('bulb', x, y, z, max(r, 0.015), m, segs=8, rings=5)
        for cc in e.users_collection: cc.objects.unlink(e)
        coll('bake').objects.link(e)
    # neighbours' lit windows
    for (x, y, z, pw, ph, nx, nz, warm, yaw) in exterior.PANES:
        e = box('pane', -pw / 2, pw / 2, y - ph / 2, y + ph / 2, -0.005, 0.005, emit(rgbhex(tuple(c / 1.5 for c in warm)), 6.0))
        e.location = G(x - nx * 0.06, 0, z - nz * 0.06); e.rotation_euler[2] = yaw
        for cc in e.users_collection: cc.objects.unlink(e)
        coll('bake').objects.link(e)
    for o in coll('bake').objects:
        o.visible_camera = False
        o['bake_only'] = 1


def rgbhex(c):
    m = max(c)
    r, g, b = (min(255, int(255 * (v / m) ** (1 / 2.2))) for v in c)
    return (r << 16) | (g << 8) | b
