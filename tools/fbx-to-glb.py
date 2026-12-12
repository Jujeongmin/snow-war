# Turn a Mixamo FBX into a glb that tools/dance-bake.mjs can read (Mixamo only exports FBX / DAE).
#   blender -b --factory-startup --python tools/fbx-to-glb.py -- <in.fbx> <out.glb>
# Only the armature and its animation are kept (no mesh, no materials); the clip keeps Mixamo's name ("mixamo.com"),
# so bake it with:  node tools/dance-bake.mjs <out.glb> mixamo.com <id>
import sys, bpy

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False, ignore_leaf_bones=True)
for o in list(bpy.data.objects):
    if o.type != 'ARMATURE': bpy.data.objects.remove(o, do_unlink=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
act = arm.animation_data.action if arm.animation_data else None
if act: act.name = 'mixamo.com'
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_skins=False,
                          export_force_sampling=True, export_frame_range=False, export_anim_single_armature=True)
print('wrote', dst, 'frames', act.frame_range[:] if act else None)
