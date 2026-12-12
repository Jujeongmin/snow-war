# Dance clips

Each JSON here is a dance baked onto the plush santa rig by `tools/dance-bake.mjs` (rotations only, retargeted;
the hip offset scaled to the santa). The Quaternius ones are CC0 1.0; the small source files sit in `tools/dance-src/` (the Universal Animation Library glb is ~8 MB, so it is not checked in: get it from quaternius.com).

| clip | source | author | license |
| --- | --- | --- | --- |
| robot.json | RobotExpressive.glb, clip "Dance" (baked at amp 1.5) (three.js repo, examples/models/gltf/RobotExpressive) | Tomás Laulhé (Quaternius), modified by Don McCurdy | CC0 1.0 |
| ual-dance.json | Universal Animation Library [Standard], UAL1_Standard.glb (Unreal-Godot, no root motion), clip "Dance_Loop" (baked at amp 1.7) (quaternius.com) | Quaternius | CC0 1.0 |
| mx-breakdance-1990.json | Mixamo animation "breakdance 1990" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-1990-3.json | Mixamo animation "breakdance 1990 3" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-freezes.json | Mixamo animation "breakdance freezes" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-freeze-var-1.json | Mixamo animation "breakdance freeze var 1" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-freeze-var-2.json | Mixamo animation "breakdance freeze var 2" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-freeze-var-3.json | Mixamo animation "breakdance freeze var 3" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-freeze-var-4.json | Mixamo animation "breakdance freeze var 4" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-crossleg-freeze.json | Mixamo animation "crossleg freeze" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-flair.json | Mixamo animation "flair" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-flair-3.json | Mixamo animation "flair 3" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-footwork-1.json | Mixamo animation "breakdance footwork 1" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-footwork-3.json | Mixamo animation "breakdance footwork 3" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-swipes.json | Mixamo animation "breakdance swipes" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-breakdance-uprock-var-2.json | Mixamo animation "breakdance uprock var 2" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-brooklyn-uprock.json | Mixamo animation "brooklyn uprock" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-hip-hop-dancing.json | Mixamo animation "hip hop dancing" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |
| mx-robot-hip-hop-dance.json | Mixamo animation "robot hip hop dance" (FBX for Unity, converted by tools/fbx-to-glb.py, baked at amp 1) | Adobe Mixamo | Mixamo terms: free for use in games; the source FBX files are not redistributed here |

Every clip is baked so the lowest of the santa's feet, hands and head is on the ground in every frame (the hips move up
or down to match) and the hips stay near their spot, so no dance sinks into the snow, floats or wanders off, floor moves
included. While a santa dances the game moves on to another clip every two bars.

Mixamo clips: download the FBX from mixamo.com (Without Skin is enough), then
`blender -b --factory-startup --python tools/fbx-to-glb.py -- <in.fbx> <out.glb>` and
`node tools/dance-bake.mjs <out.glb> mixamo.com mx-<name> 30 1`. Keep the FBX and glb out of the repo.

To add one: put a CC0 glb in `tools/dance-src/`, run `node tools/dance-bake.mjs <file.glb> <clip> <id>`, add a row here.
The game picks the clips up by themselves (`src/hunt/dance.ts`) and plays one at random.
