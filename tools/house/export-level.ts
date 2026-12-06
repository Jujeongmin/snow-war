// Dumps the level (obstacles, lights, rooms, props) to JSON for the Blender build: node tools/house/export-level.ts
import { writeFileSync } from 'node:fs';
import { minaHouse } from '../../src/stealth/level.ts';
const lv = minaHouse();
writeFileSync(new URL('./level.json', import.meta.url), JSON.stringify(lv, null, 0));
console.log('obstacles', lv.map.obstacles.length);
