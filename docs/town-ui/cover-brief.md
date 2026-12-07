# Town cover (Codex)

Make exactly ONE image with your built-in image generation tool. No variations, no candidates. Do not write code, do not call any API, do not edit any other file.

Size: 1536x1024 landscape, opaque. Keep all important content inside the central 16:9 band (top and bottom get cropped).

Prompt:
Key art for a multiplayer Christmas game called "Too Many Santas". Night on Christmas Eve over a small snowed-in village of steep-roofed houses with glowing windows and smoking chimneys, seen from just above the rooftops. Many soft plush / felt toy Santas rendered in 3D with visible fuzzy fibres, all in the style of the attached character reference (the red plush Santa with the white gaming headset with a mint light on the ear cup is the hero, front and centre, mid-leap between two roofs with a wrapped present held high). Around him other plush Santas in different suit colours (red, green, blue, purple, gold) run along the ridges, one waves, one dances on a chimney, one drops a present down a chimney. A small sleigh pulled by plush reindeer flies across the moonlit sky trailing sparkles. Golden wish stars float above a few chimneys. Warm window light against cool blue moonlight and snow, cinematic, soft depth of field, playful and busy but readable.
Lettering, upper-left, clean bold modern sans-serif in warm off-white with a soft glow, exactly: "TOO MANY SANTAS". No other text, no watermark, no logo of any real brand.

Attached references: the hero character (ref-bigred.png) and the previous cover (cover-wide.webp) for rendering style and lighting quality only; do NOT copy its room interior or its title text.

When the image is done, copy it to docs/town-ui/out/cover-raw.png (PNG). Then check the lettering letter by letter: it must read exactly TOO MANY SANTAS. If the lettering is wrong, regenerate once with the note "The title must read exactly T-O-O M-A-N-Y S-A-N-T-A-S", and stop after that. Finally print the saved path.

---

## Result (2026-12-07)

The first busy version was rejected as too cluttered. Final images were made by the user from the simpler prompts below:
- `out/cover-wide.png` -> `public/ui/town-cover-wide.webp` (16:9, one hero Santa, two small Santas behind)
- `out/cover-square.png` -> `public/ui/town-cover-square.webp` (1:1, used as the Verse8 thumbnail; Verse8 shows thumbnails in a square box)

Every Santa wears the headset: the town uses one character model for all players.
