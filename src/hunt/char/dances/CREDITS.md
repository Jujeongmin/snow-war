# Dance clips

Each JSON here is a dance baked onto the plush santa rig by `tools/dance-bake.mjs` (rotations only, retargeted;
the hip offset scaled to the santa). Every source is CC0 1.0; the small source files sit in `tools/dance-src/` (the Universal Animation Library glb is ~8 MB, so it is not checked in: get it from quaternius.com).

| clip | source | author | license |
| --- | --- | --- | --- |
| robot.json | RobotExpressive.glb, clip "Dance" (baked at amp 1.5) (three.js repo, examples/models/gltf/RobotExpressive) | Tomás Laulhé (Quaternius), modified by Don McCurdy | CC0 1.0 |
| ual-dance.json | Universal Animation Library [Standard], UAL1_Standard.glb (Unreal-Godot, no root motion), clip "Dance_Loop" (baked at amp 1.7) (quaternius.com) | Quaternius | CC0 1.0 |
| ual-boxing.json | Universal Animation Library [Standard], UAL1_Standard.glb (Unreal-Godot, no root motion), clip "Punch_Jab" (baked at amp 1.3) (quaternius.com) | Quaternius | CC0 1.0 |
| ual-march.json | Universal Animation Library [Standard], UAL1_Standard.glb (Unreal-Godot, no root motion), clip "Walk_Formal_Loop" (baked at amp 1.6) (quaternius.com) | Quaternius | CC0 1.0 |
| ual-running-man.json | Universal Animation Library [Standard], UAL1_Standard.glb (Unreal-Godot, no root motion), clip "Jog_Fwd_Loop" (baked at amp 1.5) (quaternius.com) | Quaternius | CC0 1.0 |
| ual-lumberjack.json | Universal Animation Library 2 [Standard], UAL2_Standard.glb (Unreal-Godot, no root motion), clip "TreeChopping_Loop" (baked at amp 1.3) (quaternius.com) | Quaternius | CC0 1.0 |

Every clip is baked with its lower foot kept on the ground in every frame (the hips move up or down to match), so no
dance sinks into the snow. While a santa dances the game moves on to another clip every two bars.

To add one: put a CC0 glb in `tools/dance-src/`, run `node tools/dance-bake.mjs <file.glb> <clip> <id>`, add a row here.
The game picks the clips up by themselves (`src/hunt/dance.ts`) and plays one at random.
