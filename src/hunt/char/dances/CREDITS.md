# Dance clips

Each JSON here is a dance baked onto the plush santa rig by `tools/dance-bake.mjs` (rotations only, retargeted;
the hip offset scaled to the santa). Every source is CC0 1.0; the source files sit in `tools/dance-src/`.

| clip | source | author | license |
| --- | --- | --- | --- |
| robot.json | RobotExpressive.glb, clip "Dance" (baked at amp 1.5) (three.js repo, examples/models/gltf/RobotExpressive) | Tomás Laulhé (Quaternius), modified by Don McCurdy | CC0 1.0 |

To add one: put a CC0 glb in `tools/dance-src/`, run `node tools/dance-bake.mjs <file.glb> <clip> <id>`, add a row here.
The game picks the clips up by themselves (`src/hunt/dance.ts`) and plays one at random.
