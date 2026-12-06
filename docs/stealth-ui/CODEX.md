# 산타 잠입 작전 UI 이미지 일괄 생성 (Codex용)

> 쓰는 법: Codex에 이 파일을 주고 "이 파일대로 전부 만들어"라고만 보낸다. 저장소째 열려 있으면 참고 이미지(`docs/stealth-ui/refs/`)도 같이 쓴다.
> 한 항목에 한 장만 뽑는다. 후보를 여러 장 뽑지 않는다. 끝나면 `docs/stealth-ui/out/report.md`와 `contact.png`가 남는다.

---

## 0. Brief for the agent

You are generating the complete UI art set for a browser game in one unattended run. The game is **"산타 잠입 작전 / OPERATION SILENT NIGHT"**: a first-person stealth game. Santa (call sign "Big Red", a plush toy Santa wearing a white gaming headset) sneaks into a sleeping family's house on Christmas Eve. He avoids the dog and the child, throws snowballs as distractions, leaves the present under the tree, fills the stocking and leaves by the chimney. An elf operator, "Tinsel", talks to him over the radio from North Pole HQ. Santa carries a laptop for the briefing and the live floor plan. The game runs on PC (mouse and keyboard) and on phones in landscape (touch, virtual pad).

Do the whole list below without asking questions. If something is ambiguous, choose the option that best matches the style block and keep going.

### Hard rules

1. **One image per job.** Use `n=1`. Do not make variations, candidates or "a few options". The list has 23 jobs, so the run makes 23 images.
2. **Retry only on a hard failure**, at most once per job and at most 5 retries in the whole run. A hard failure is one of these:
   - A transparent job came back with no transparency, and the magenta fallback also failed.
   - A grid sheet has an empty cell or two pieces touching.
   - Lettering we asked for is wrong (logo, covers).
   - Unrequested text appears on a production asset.

   Taste is never a reason to retry.
3. Run the jobs **in the order listed**. Later jobs use earlier outputs as reference images; that is how the set stays consistent without candidates.
4. Prepend the **style block** (section 2) to every prompt. The scripts do this.
5. Do not edit the prompts, except to add the one-line retry note described in step 4 of section 1.
6. Never write any API key into a file, a log or the report.

### Paths (relative to the repository root)

- References: `docs/stealth-ui/refs/` (`ref-bigred.png`, `ref-snowball.jpg`). If they are missing, carry on without them.
- Raw generations: `docs/stealth-ui/out/raw/<job>.png`.
- Final files: the `out:` path of each job. Production assets go under `public/ui/`, mock-ups under `docs/stealth-ui/out/mockups/`.
- Sliced pieces of grid sheets: next to the sheet, named `<sheet-name>-<piece>.png`.
- Report: `docs/stealth-ui/out/report.md` and `docs/stealth-ui/out/contact.png`.

---

## 1. How to run

1. Save the two scripts in section 4 to `docs/stealth-ui/tools/generate.py` and `docs/stealth-ui/tools/postprocess.py`, exactly as written. They read the job list straight from this file, so they must stay in `docs/stealth-ui/` next to it.
2. Make images:
   - **Preferred (API).** If `OPENAI_API_KEY` is set and the `openai` and `Pillow` packages can be installed, run:
     ```
     pip install openai pillow
     python docs/stealth-ui/tools/generate.py
     ```
     It goes through every job in order, skips jobs whose raw file already exists, attaches the reference images and asks for real transparency where needed.
   - **Built-in tool.** If you cannot use the API but have an image generation tool, do the same by hand. For each job in order:
     - Prompt = the style block, a blank line, then the job's prompt.
     - Attach the job's `refs` images if the tool accepts images.
     - Ask for one image at the job's `size`, with a transparent background when `background: transparent`.
     - Save the result as `docs/stealth-ui/out/raw/<job>.png`.
3. Post-process:
   ```
   python docs/stealth-ui/tools/postprocess.py
   ```
   This keys out magenta where transparency is missing, crops covers to 16:9 and slices the grid sheets. It also writes the report and the contact sheet.
4. Open `report.md`. For each job marked `FAIL`, if the retry budget allows:
   ```
   python docs/stealth-ui/tools/generate.py --only <job> --force --note "<one line fix>"
   ```
   Then run `postprocess.py` again. Retry notes to use:
   - Transparency missing: `Background must be one flat pure magenta #FF00FF with nothing else on it.`
   - Empty or touching cells: `Exactly one piece centred in every cell of the grid, with clear empty space between pieces.`
   - Wrong lettering: repeat the exact text from the prompt, spelled out syllable by syllable.
   - Stray text: `Remove every letter and number. All surfaces blank.`
5. **Check lettering yourself.** If you can view images, open `a01-logo`, `c01-cover-wide` and `c02-cover-square` and compare the lettering with the prompt character by character. This counts as a hard check.
6. Finish by listing in `report.md`:
   - Every file made.
   - The retries used and why.
   - Anything still wrong.

---

## 2. Style block (prepended to every prompt)

```style
STYLE — "North Pole Ops". A covert operations console run by Santa's elves: night-time, quiet, precise, a little warm. Panels are dark ink navy (#0A0E14 to #121A24) at about 80% opacity with a faint frosted blur, 1px hairline borders in white at 20% opacity, small corner radius (3-4px), generous empty space, nothing cluttered. Colours with fixed meanings: mint #5FE3C0 = live / active / ready, amber #FFB020 = caution / you are exposed, signal red #FF4A3D = danger / caught, off-white #E6EDF3 = main text, slate #8796A3 = labels. Small labels are monospaced uppercase with wide letter spacing (like "OBJECTIVE 1/3"); Korean text is a clean modern sans-serif (Pretendard-like), never handwritten or cartoon. Icons are solid off-white glyphs with rounded ends on a 64px grid, one consistent weight, readable at 24px, no outlines-around-outlines, no gradients, no drop shadows baked in. Christmas comes only from the subject matter (presents, stockings, chimney, snow, tree lights), never from decoration: no holly borders, no candy-cane stripes, no glitter, no snowflake clip-art, no comic fonts. Characters are soft plush / felt toys rendered in 3D with visible fuzzy fibres, exactly like the attached character reference: Big Red is the red plush Santa with the white gaming headset with a mint light on the ear cup. No emojis, no watermark, no signature, no device frame, no real-world brand or OS chrome.
```

---

## 3. Jobs

Each job has a `meta` block (output, size, background, references, slicing) and a `prompt` block. `refs` names are either files in `refs/` (`bigred`, `snowball`) or earlier job ids, which means that job's final output.

Sizes are the generator's native sizes. Covers are cut to 16:9 afterwards.

### `s00-styleboard`
```meta
out: docs/stealth-ui/out/mockups/s00-styleboard.png
size: 1536x1024
background: opaque
refs: bigred
```
```prompt
A single UI style board for the game, laid out like a designer's reference sheet on a very dark navy background (#06080C). Organise it in clear zones with generous spacing:
1. Top-left: a colour row of six swatches in this order: ink navy #0A0E14, panel #121A24, mint #5FE3C0, amber #FFB020, signal red #FF4A3D, off-white #E6EDF3. Small mono labels under each with the hex value.
2. Top-right: a type sample. A large Korean heading "산타 잠입 작전" in a bold modern sans. Under it, a mono uppercase line "OPERATION SILENT NIGHT" in mint with wide spacing. Under that, a Korean body line "트리 밑에 선물 두기" and a mono label "OBJECTIVE 1/3".
3. Middle-left: three buttons in a row: a primary button (off-white fill, dark text "작전 시작"), a secondary button (dark glass, hairline border, text "다시 하기"), a disabled button (same but faded, text "다음 집").
4. Middle-centre: a radio subtitle panel. A small round avatar slot on the left (an empty dark circle with a mint ring). Next to it a mono label "TINSEL" with a tiny three-bar mint equaliser, then two lines of subtitle: English "Watch the dog. He hears everything." and Korean "개 조심해. 귀가 밝아." in lighter grey.
5. Middle-right: a thin horizontal exposure meter with the label "노출" on the left, the bar one third filled in amber. Under it a ring-shaped hold-progress indicator around a small key cap "E", two thirds complete in mint, next to the text "선물 두기".
6. Bottom row: six sample glyph icons in off-white on dark glass squares: a present, a stocking, a snowball, an open laptop, a dog's head, an eye.
7. Bottom-right corner: the red plush Santa from the reference, shown small from the chest up, looking slightly to the side, as a character swatch.
Everything aligned to a clean grid. It must read as one coherent design system.
```

### `a01-logo`
```meta
out: public/ui/logo.png
size: 1536x1024
background: transparent
refs: s00-styleboard
```
```prompt
The game logo on a fully transparent background, centred, nothing else in the image.
Line 1, large: the Korean title "산타 잠입 작전" exactly. Seven syllable blocks with a space after "산타" and after "잠입": 산 타 · 잠 입 · 작 전. Bold, slightly condensed modern sans, off-white #E6EDF3, very slightly rough inner edge like stencil paint on a crate, every stroke fully readable.
Line 2, under it, about one fifth the height: "OPERATION SILENT NIGHT" exactly, in mint #5FE3C0, monospaced uppercase, very wide letter spacing, spanning the width of line 1.
A thin mint hairline separates the two lines. Optional: a tiny chimney silhouette with one wisp of smoke worked into the hairline at the right end, off-white. No other decoration, no snow, no glow halo, no background plate. Flat colours only so it stays crisp on any background.
```

### `a02-emblem`
```meta
out: public/ui/emblem.png
size: 1024x1024
background: transparent
refs: s00-styleboard
```
```prompt
A square insignia for "North Pole Ops", the elves' covert unit, on a fully transparent background. A round badge with a thick off-white outer ring and a dark ink-navy centre. In the centre: a simple chimney with a single star rising from it, in off-white with the star in mint #5FE3C0. Around the inside of the ring, a thin mint dotted circle. No lettering at all. Flat, crisp, works as an app icon at 64px and as a favicon at 32px.
```

### `a03-tinsel`
```meta
out: public/ui/tinsel.png
size: 1536x1024
background: transparent
refs: bigred, s00-styleboard
grid: 3x1 neutral,alarm,smile
```
```prompt
Three portraits in one row, evenly spaced, each centred in its third of the image, nothing touching, fully transparent background. All three are the same character: Tinsel, the elf operator at North Pole HQ, made as a plush felt toy in exactly the same 3D plush style, fibre texture and lighting as the attached Santa reference. Young elf, pointed ears, rosy cheeks, light freckles, short auburn hair under a dark green knit cap. Wears a charcoal hoodie with a small mint chest patch that is a blank shape (no lettering) and a white gaming headset with a boom microphone like Santa's. Head and shoulders, three-quarter view facing right (towards where the subtitles will be).
Left: focused, calm, one hand lightly on the ear cup.
Middle: alarmed, eyes wide, leaning in to the microphone.
Right: relieved, small warm smile.
Same framing, same scale and same eye line in all three so they can swap in place.
```

### `a04-bigred`
```meta
out: public/ui/bigred.png
size: 1024x1024
background: transparent
refs: bigred, s00-styleboard
```
```prompt
A portrait of Big Red, the red plush Santa from the reference, exactly as he is (same face, beard, red suit, white fur trim, white gaming headset with the mint light). Head and shoulders, three-quarter view facing left, a sly focused look with one eyebrow slightly raised and a finger raised to his lips in a "shh" gesture. Soft cool rim light from the right as if from a window at night, warm fill from the left as if from a fireplace. Fully transparent background, centred, nothing else.
```

### `a05-dossier-photos`
```meta
out: public/ui/dossier-photos.png
size: 1536x1024
background: transparent
refs: bigred, s00-styleboard
grid: 2x1 mina,biscuit
```
```prompt
Two instant-film photographs side by side, each centred in its half, slightly rotated (left one -4 degrees, right one +3 degrees), with white instant-film borders (wider at the bottom, the bottom strip left blank). Fully transparent background around them, a soft shadow under each photo only.
Both subjects are plush felt toys in the same 3D plush style as the attached Santa reference, photographed in a cosy living room by warm lamp light.
Left photo: Mina, a seven-year-old girl, light-brown hair in two short pigtails, pale blue pyjamas, grinning with a gap in her front teeth, holding up a crayon drawing of a Christmas tree.
Right photo: Biscuit, a caramel-tan medium-size dog with a lighter muzzle, darker brown floppy ears and a red collar with a small gold tag, ears perked, head tilted, looking straight into the camera.
No text anywhere, not on the photos and not on the borders.
```

### `a06-icons-actions`
```meta
out: public/ui/icons-actions.png
size: 1536x1024
background: transparent
refs: s00-styleboard
grid: 4x3 use,throw,aim,crouch,run,laptop,map,pause,settings,back,sound,close
```
```prompt
An icon sheet: a grid of 4 columns by 3 rows, twelve icons, each centred in its cell with plenty of empty space between them, fully transparent background. Solid off-white #E6EDF3 glyphs, one consistent weight, rounded ends, same optical size, no labels, no frames, no backgrounds behind icons.
Row 1: (1) use / interact: an open hand reaching forward, palm out; (2) throw: a snowball with two short motion arcs behind it; (3) aim: a dotted arc ending in a small ring on the ground; (4) crouch: a simple figure crouched low on bent knees.
Row 2: (5) run: a simple figure mid-stride, leaning forward; (6) laptop: an open laptop seen at three-quarter; (7) floor plan: a folded sheet with a simple room layout of a few lines; (8) pause: two vertical rounded bars.
Row 3: (9) settings: a gear with six teeth; (10) back: a left arrow with a rounded head; (11) sound: a speaker with two sound waves; (12) close: an X with rounded ends.
```

### `a07-icons-mission`
```meta
out: public/ui/icons-mission.png
size: 1536x1024
background: transparent
refs: s00-styleboard, a06-icons-actions
grid: 4x3 gift,stocking,cookies,chimney,dog,child,noise,eye,creak,toy,stairs,door
```
```prompt
A second icon sheet in exactly the same style, weight and size as the attached action icons: a grid of 4 columns by 3 rows, twelve icons, each centred in its cell with clear space between, fully transparent background, solid off-white glyphs, no labels.
Row 1: (1) a present with a bow on top; (2) a Christmas stocking hanging from a small loop; (3) a glass of milk next to a cookie; (4) a chimney with a small up arrow above it (the exit).
Row 2: (5) a dog's head in profile with a floppy ear; (6) a sleeping child's head on a pillow; (7) noise: a footprint with three sound waves rising from it; (8) an eye, open.
Row 3: (9) a creaky floorboard: a plank with two short crack lines and a tiny wave above; (10) a squeaky toy: a rubber duck; (11) stairs going up to the right; (12) a closed door with a round knob.
```

### `a08-awareness`
```meta
out: public/ui/awareness.png
size: 1536x1024
background: transparent
refs: s00-styleboard, a06-icons-actions
grid: 3x2 asleep,suspicious,alerted,hearing,sniffing,searching
```
```prompt
In-world status markers that float above the dog and the child, a grid of 3 columns by 2 rows, six markers, each centred in its cell with clear space between, fully transparent background. Each marker is a downward-pointing rounded chevron tag (like a map pin without the round head), solid fill, with an off-white glyph inside, plus a thin dark outline so it reads on bright and dark scenes. Readable at 40px.
Row 1: (1) asleep: slate-blue fill #6E86A8 with "z z" glyph in two sizes; (2) suspicious: amber fill #FFB020 with a question mark; (3) alerted: red fill #FF4A3D with an exclamation mark.
Row 2: (4) hearing: amber fill with an ear and two small sound arcs; (5) sniffing: amber fill with a dog's nose and three wavy scent lines; (6) searching: amber fill with an eye and a sweeping arc around it.
Only these glyphs; no other letters or numbers.
```

### `a09-pad`
```meta
out: public/ui/pad.png
size: 1536x1024
background: transparent
refs: s00-styleboard
grid: 4x3 stick-base,stick-base-run,stick-knob,stick-knob-pressed,btn-l,btn-l-pressed,btn-l-progress,btn-m,btn-m-pressed,btn-m-on,btn-s,btn-s-pressed
```
```prompt
The parts of a mobile touch virtual pad, drawn flat and front-on as separate pieces, a grid of 4 columns by 3 rows, each piece centred in its cell with clear space between, fully transparent background. All pieces are blank: no icons, no letters (icons are added in code). They must read over a dark night-time 3D scene and stay unobtrusive.
Row 1, the move stick:
(1) stick base: a large circle, dark ink-navy glass fill at 35% opacity, a 2px off-white hairline ring at 40% opacity, eight tiny tick marks around the inside like a compass, a faint inner ring at 60% radius.
(2) the same base in "run" state: identical, plus a thick mint #5FE3C0 arc covering the top third of the outer ring, softly glowing.
(3) stick knob: a smaller solid off-white disc at 85% opacity with a subtle concave inner ring, about 40% of the base diameter.
(4) knob pressed: the same knob filled mint, slightly larger.
Row 2, the large action button (for "use"):
(5) normal: a circle, dark glass fill at 45%, off-white hairline ring.
(6) pressed: filled mint at 85%, no ring.
(7) holding: the normal button with a mint progress ring around the outside, 60% complete, starting at 12 o'clock and going clockwise, with a rounded end.
Row 3, smaller buttons:
(8) medium button normal (about 75% of the large one): same style as (5).
(9) medium pressed: same as (6).
(10) medium toggled on: dark glass fill with a 3px mint ring and a soft mint inner glow (for crouch toggled on).
(11) small button normal (about 50% of the large one): same style as (5).
(12) small pressed: same as (6).
Keep exact relative sizes: stick base 150, knob 64, large 92, medium 70, small 48 units.
```

### `a10-badges`
```meta
out: public/ui/badges.png
size: 1536x1024
background: transparent
refs: s00-styleboard, a07-icons-mission
grid: 3x2 star-empty,star-full,ghost,silent,cookie,unseen
```
```prompt
Result screen pieces, a grid of 3 columns by 2 rows, each centred in its cell with clear space between, fully transparent background, flat style matching the icon sheets.
Row 1: (1) an empty star: a five-point star with rounded points, outline only, off-white at 40% opacity; (2) a full star: the same star filled warm gold #FFC86A with a slightly lighter top facet; (3) badge "ghost": a hexagon with a dark navy fill and mint rim, inside a closed eye glyph in off-white.
Row 2: (4) badge "silent": the same hexagon, inside a footprint with a small mute slash; (5) badge "cookie thief": the same hexagon, inside a cookie with one bite missing; (6) badge "nobody woke": the same hexagon, inside a crescent moon over a pillow.
No text, no numbers.
```

### `a11-paper`
```meta
out: public/ui/paper.png
size: 1536x1024
background: transparent
refs: s00-styleboard
grid: 3x2 letter,note,clip,stamp,tape,frame
```
```prompt
Paper props for the laptop briefing screen, photographed flat from above under soft even light, a grid of 3 columns by 2 rows, each centred in its cell with clear space between, fully transparent background, a very soft contact shadow under each item only.
(1) a child's letter to Santa: a sheet of lined notebook paper, slightly crumpled, with a crayon drawing of a Christmas tree, a dog and a little girl in the bottom half. The lines are empty: no writing at all.
(2) a square sticky note in pale yellow, blank, corner slightly lifted.
(3) a silver paper clip, flat.
(4) a round rubber-stamp impression in red ink, worn and uneven, shaped like a ring with a star in the middle, no letters.
(5) two strips of matte translucent tape, torn ends.
(6) an empty instant-film photo frame, white, blank bottom strip, nothing in the picture area (a flat grey).
No text anywhere.
```

### `m01-hud-pc`
```meta
out: docs/stealth-ui/out/mockups/m01-hud-pc.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a03-tinsel, a06-icons-actions, a07-icons-mission, a08-awareness
```
```prompt
A design mock-up of the in-game HUD on PC, 16:9 framing, as a finished game screenshot. First-person view from Santa's eyes inside a cosy, carefully modelled two-storey family house at night: a living room with a decorated Christmas tree glowing warm on the left, embers in a fireplace, real furniture with soft shapes and detail, moonlight through a window, deep shadows. At the bottom of the view, Santa's plush red sleeves with white fur cuffs and his right plush hand holding a snowball. In the middle distance, a caramel plush dog stands in the hallway with an amber "suspicious" marker above its head (from the attached markers).
HUD, minimal, using the style board:
- Top-left: "OBJECTIVE 1/3" (mono, mint, small); below it "트리 밑에 선물 두기" (white, 18px); below that "선택: 쿠키와 우유" (slate, 13px).
- On the tree, a small mint diamond waypoint with "4m" under it.
- Screen centre: a tiny white dot crosshair. Below it, an interaction prompt on dark glass: a ring progress around a key cap "E" and the text "선물 두기".
- Bottom-centre, above the subtitles: the radio panel. Tinsel's round avatar (the left portrait from the attachment) with a mint ring, the label "TINSEL" with a tiny mint equaliser, the English line "He heard that. Freeze." and under it the Korean line "들었어. 멈춰." in lighter grey.
- Bottom-left: the exposure meter "노출" with an amber bar half full, and a small mint tag "웅크림" to its right.
- Bottom-right: the snowball count, a snowball glyph and the number "3".
- A faint amber vignette at the screen edges, because the player is half-seen.
Keep the 3D view dominant; the HUD should feel like it barely takes space.
```

### `m02-hud-phone`
```meta
out: docs/stealth-ui/out/mockups/m02-hud-phone.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a09-pad, a06-icons-actions, a03-tinsel
```
```prompt
A design mock-up of the same in-game HUD on a phone in landscape (roughly 19.5:9 content inside the image; fill the rest of the image with the same scene, no phone body drawn), as a finished game screenshot. Same first-person night-time house view as a cosy living room with a glowing Christmas tree, plush red sleeves and the snowball in the right hand at the bottom.
Touch layout, using the attached pad parts and icon glyphs exactly:
- Left thumb zone, lower-left: the move stick. The base ring with the knob pushed up-right, and the mint "run" arc lit on the top of the ring.
- Right thumb zone, lower-right, an arc of buttons for the right thumb: the large "use" button (open-hand glyph) shown in the holding state with the mint progress ring at 60%. Up and left of it, the medium "throw" button (snowball glyph) with a small round badge "3". Above that, the medium "crouch" button (crouch glyph) in the toggled-on state. At the top of the arc, a small "laptop" button (laptop glyph).
- Top-right corner: a small "pause" button (pause glyph).
- Top-left: the compact objective, "OBJECTIVE 1/3" and "트리 밑에 선물 두기".
- Top-centre: the radio subtitle, compact, with Tinsel's avatar, "TINSEL", the English line "Stay low, stay out of the light." and the Korean line "낮게, 불빛은 피해." Keep it clear of both thumb zones.
- Bottom-centre between the thumbs: the exposure meter "노출", slim.
- The right half of the screen that is not buttons is the look area: no visual, but show one faint hint, a horizontal double-headed arrow with "드래그해서 둘러보기" in slate at 40% opacity.
Respect safe areas: nothing within 24px of the left and right edges or of a notch on the left. Buttons are large enough for thumbs (the large one about 12% of the screen height).
```

### `m03-title`
```meta
out: docs/stealth-ui/out/mockups/m03-title.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a01-logo, bigred
```
```prompt
A design mock-up of the title screen, 16:9, as a finished game screenshot. Background: a wide, slow establishing shot of a two-storey wooden family house on a snowy street at night. The house is carefully detailed: clapboard siding, trimmed windows with warm light inside, snow heavy on the roof and window sills, icicles, a porch light, string lights along the eaves, a brick chimney with a thin wisp of smoke. Pine trees, deep blue sky full of stars, gentle falling snow. On the roof beside the chimney, small, the red plush Santa from the reference crouches, looking down at the chimney.
UI, left third of the screen, vertically centred: the attached logo; a primary button "작전 시작" (off-white fill); a secondary button "설정"; below them, small slate mono text "PC  WASD 이동 · 마우스 시점 · C 웅크리기 · E 사용". At the top-left a tiny mono line "NORTH POLE OPS · CASE 1224". Nothing on the right, so the house breathes.
```

### `m04-laptop-brief`
```meta
out: docs/stealth-ui/out/mockups/m04-laptop-brief.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a05-dossier-photos, a11-paper, a02-emblem
```
```prompt
A flat design of the laptop's screen content only (fill the whole image with the screen, 16:10, no laptop drawn): the mission briefing, page 1 of 3, as an elf ops terminal. Dark ink-navy screen.
- Top bar: the attached emblem small on the left, then mono "NORTH POLE OPS · BRIEFING", and on the right mono "1/3" and a mint "LIVE" dot.
- Left column: a dossier card titled "목표: 미나 (7)". Under it, the instant photo of Mina from the attachment, taped on with the tape strips, and a mono field list: "주소  눈송이길 12" / "취침  21:00" / "경계  낮음".
- Middle column: the child's letter to Santa from the attachment, slightly rotated, held by the paper clip, with a short typed transcript next to it in mono: "강아지 장난감이랑 별 스티커 주세요".
- Right column: a checklist titled "임무" with three rows and empty mint checkboxes: "트리 밑에 선물 두기", "미나의 양말 채우기", "굴뚝으로 나가기", and one optional row in slate: "선택: 쿠키와 우유". Below the list, the instant photo of Biscuit with a red rubber-stamp ring next to it and the line "주의: 비스킷 (개) · 귀가 밝음".
- Bottom bar: mono "◀ ▶ 페이지 · ESC 닫기".
Feels like a real, slightly cosy covert-ops terminal, tidy and legible.
```

### `m05-laptop-map`
```meta
out: docs/stealth-ui/out/mockups/m05-laptop-map.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a07-icons-mission, m04-laptop-brief
```
```prompt
The same laptop screen (fill the image, 16:10, no laptop drawn), now the live floor plan. Same top bar as the attached briefing, with the title "FLOOR PLAN · 1F" and two tabs "1F" (active, mint underline) and "2F".
The plan: a clean blueprint-like top-down plan of the ground floor of a house, thin off-white lines on dark navy. Rooms labelled in small Korean: "거실" (living room, left, large, with the tree drawn as a circle and a fireplace on the west wall), "현관 복도" (hall, narrow, middle, with the staircase drawn as treads), "부엌" (kitchen, right). Doors as arcs, windows as double lines.
Live markers: a mint arrow (Santa, "YOU") in the living room by the fireplace; the gift icon on the tree with a mint ring (current objective); an amber pulsing ring with the dog icon in the hall ("비스킷"), and its patrol route as a faint dotted amber line; hatched amber areas where the floor is lit by the tree and the moon; small slate wave marks on loose floorboards in the hall.
Bottom-left legend: mint = "목표", amber = "개 · 빛", slate waves = "삐걱이는 바닥".
```

### `m06-result`
```meta
out: docs/stealth-ui/out/mockups/m06-result.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a10-badges, a04-bigred
```
```prompt
A design mock-up of the mission-complete screen, 16:9, as a finished game screenshot. Background: the house's roof at night seen from above the chimney, blurred and darkened. The red plush Santa from the attachment pops out of the chimney waving, on the right side, in focus.
Left: a dark glass result card:
- Mono "MISSION COMPLETE" in mint.
- "미나네 집" as a large title.
- One line in slate: "아무도 깨지 않았다."
- Three stars from the attached sheet, two full and one empty.
- A stat list in two columns: "시간 03:42", "들킨 횟수 0", "눈덩이 1/3", "소음 낮음".
- A row of three badges with small captions under each: "유령", "쿠키 도둑", "아무도 안 깸".
- Buttons: primary "다음 집", secondary "다시 하기".
```

### `m07-caught`
```meta
out: docs/stealth-ui/out/mockups/m07-caught.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a03-tinsel
```
```prompt
A design mock-up of the "caught" moment, 16:9, as a finished game screenshot. The camera has pulled back to a third-person view in a dark upstairs bedroom. A little girl plush toy in pale blue pyjamas sits up in bed, wide-eyed, holding her quilt, lit by a mushroom night light. In the doorway, the red plush Santa freezes mid-step, one foot raised, caught. A red "alerted" marker above the girl. Strong red vignette at the edges, letterbox bars top and bottom.
Centre-bottom: mono "MISSION FAILED" in red, then the large line "들켰다", then a slate line "미나가 깼다". Tinsel's radio panel above it with the alarmed portrait, "TINSEL" and the lines "Abort, abort!" / "철수, 철수!". Buttons: primary "굴뚝부터 다시", secondary "도면 보기".
```

### `m08-pause`
```meta
out: docs/stealth-ui/out/mockups/m08-pause.png
size: 1536x1024
background: opaque
refs: s00-styleboard, a06-icons-actions
```
```prompt
A design mock-up of the pause and settings screen, 16:9, over the dimmed, blurred first-person house view. A centred dark glass panel, about 40% of the screen width:
- Title "일시 정지".
- Buttons stacked: primary "계속", secondary "굴뚝부터 다시", secondary "조작법", secondary "타이틀로".
- A settings section with mono label "SETTINGS" and four rows, each with a label and a control: "마우스 감도" with a slider at 60%, "음량" with a slider at 80%, "자막" with a toggle (on, mint), "화질" with a three-part segmented control "낮음 / 보통 / 높음" (보통 selected).
- A close glyph at the panel's top-right.
```

### `c01-cover-wide`
```meta
out: public/ui/cover-wide.png
size: 1536x1024
background: opaque
refs: a01-logo, bigred, a05-dossier-photos
crop: 16:9
```
```prompt
Key art for the game's store page, 16:9 composition (keep the important content inside the central 16:9 band; the top and bottom will be cropped). Interior of a cosy, finely detailed living room at night on Christmas Eve, lit by a glowing Christmas tree and the last embers in a fireplace. In the foreground, the red plush Santa from the reference tiptoes with a big red present under his arm and a finger to his lips. In the background, the caramel plush dog Biscuit sleeps curled in a dog bed, one ear twitching up. Moonlight from a window draws a pale blue rectangle on the floor between them: the danger zone. Warm vs. cool lighting, cinematic, soft depth of field.
Lettering, upper-left, exactly as in the attached logo: "산타 잠입 작전" with "OPERATION SILENT NIGHT" under it. No other text.
```

### `c02-cover-square`
```meta
out: public/ui/cover-square.png
size: 1024x1024
background: opaque
refs: a01-logo, bigred, c01-cover-wide
```
```prompt
A square version of the attached key art, same scene, lighting and characters, recomposed for 1:1: Santa tiptoeing in the lower-left with the present and finger to lips, the sleeping dog lower-right, the tree glowing behind. Lettering at the top centre, exactly: "산타 잠입 작전" and under it "OPERATION SILENT NIGHT". No other text.
```

### `c03-loading`
```meta
out: public/ui/loading.png
size: 1536x1024
background: opaque
refs: bigred, c01-cover-wide
crop: 16:9
```
```prompt
A loading-screen background, 16:9 composition, with no text and no UI. Close view from a snowy rooftop at night: the brick chimney in the foreground left, a thin wisp of smoke, a sea of snowy roofs and warm windows of the sleeping town stretching away under a deep starry sky. The red plush Santa from the reference sits on the roof ridge with his back to us, laptop open on his knees casting a soft mint glow on his face and headset. Keep the right half calm and dark so a loading bar and tips can sit there.
```

---

## 4. Scripts

### `docs/stealth-ui/tools/generate.py`

```python
# Generates every job in docs/stealth-ui/CODEX.md, one image each, in order.
#   python docs/stealth-ui/tools/generate.py [--only JOB] [--force] [--note "retry note"]
# Needs OPENAI_API_KEY. IMAGE_MODEL may name the model; otherwise the newest gpt-image model that answers is used.
import argparse, base64, json, os, pathlib, re, sys, time

HERE = pathlib.Path(__file__).resolve().parent
UI = HERE.parent                      # docs/stealth-ui
ROOT = UI.parent.parent               # repository root
DOC = UI / 'CODEX.md'
RAW = UI / 'out' / 'raw'
REFS = {'bigred': UI / 'refs' / 'ref-bigred.png', 'snowball': UI / 'refs' / 'ref-snowball.jpg'}
MODELS = [m for m in [os.environ.get('IMAGE_MODEL'), 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'] if m]
MAGENTA = 'Background: one flat, pure magenta #FF00FF everywhere outside the artwork, with no shadow, gradient or texture on it. Do not use magenta anywhere in the artwork itself.'


def parse():
    text = DOC.read_text(encoding='utf-8')
    F = '`' * 3   # a code fence, spelled so this script can sit inside a markdown code block
    style = re.search(F + r'style\n(.*?)' + F, text, re.S).group(1).strip()
    jobs = []
    for m in re.finditer(r'### `([\w-]+)`\n' + F + r'meta\n(.*?)' + F + r'\n' + F + r'prompt\n(.*?)' + F, text, re.S):
        meta = {}
        for line in m.group(2).strip().splitlines():
            k, v = line.split(':', 1); meta[k.strip()] = v.strip()
        meta['refs'] = [r.strip() for r in meta.get('refs', '').split(',') if r.strip()]
        jobs.append({'id': m.group(1), **meta, 'prompt': m.group(3).strip()})
    return style, jobs


def ref_path(name, jobs):
    if name in REFS: return REFS[name]
    for j in jobs:
        if j['id'] == name: return ROOT / j['out']
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only'); ap.add_argument('--force', action='store_true'); ap.add_argument('--note', default='')
    a = ap.parse_args()
    from openai import OpenAI
    client = OpenAI()
    style, jobs = parse()
    RAW.mkdir(parents=True, exist_ok=True)
    log = open(UI / 'out' / 'generate-log.jsonl', 'a', encoding='utf-8')
    model_ok = None
    for j in jobs:
        if a.only and j['id'] != a.only: continue
        dst = RAW / (j['id'] + '.png')
        if dst.exists() and not a.force: print('skip', j['id']); continue
        transparent = j.get('background') == 'transparent'
        refs = []
        for r in j['refs']:
            p = ref_path(r, jobs)
            if p and p.exists(): refs.append(p)
            else: print('  (missing reference %s, going on without it)' % r)
        prompt = style + '\n\n' + j['prompt'] + ('\n\nRETRY NOTE: ' + a.note if a.note else '')
        size = j.get('size', '1024x1024')
        tried = [model_ok] if model_ok else MODELS
        done = False
        for model in tried:
            for use_bg in ([True, False] if transparent else [False]):
                kw = dict(model=model, prompt=prompt + ('' if (not transparent or use_bg) else '\n\n' + MAGENTA), size=size, n=1, quality='high')
                if transparent and use_bg: kw.update(background='transparent', output_format='png')
                try:
                    t = time.time()
                    if refs:
                        files = [open(p, 'rb') for p in refs]
                        try: r = client.images.edit(image=files, **kw)
                        finally:
                            for f in files: f.close()
                    else:
                        r = client.images.generate(**kw)
                    dst.write_bytes(base64.b64decode(r.data[0].b64_json))
                    model_ok = model
                    log.write(json.dumps({'job': j['id'], 'model': model, 'transparent_param': bool(transparent and use_bg), 'refs': [p.name for p in refs], 'note': a.note, 'sec': round(time.time() - t, 1)}) + '\n'); log.flush()
                    print('ok', j['id'], model, '%.0fs' % (time.time() - t))
                    done = True; break
                except Exception as e:
                    msg = str(e)
                    print('  %s with %s%s failed: %s' % (j['id'], model, ' +transparent' if (transparent and use_bg) else '', msg[:200]))
                    if 'model' in msg.lower() and ('not found' in msg.lower() or 'does not exist' in msg.lower() or 'invalid' in msg.lower()):
                        break          # try the next model
                    if 'billing' in msg.lower() or 'quota' in msg.lower() or 'rate' in msg.lower():
                        time.sleep(30)
            if done: break
        if not done:
            print('GAVE UP', j['id']); log.write(json.dumps({'job': j['id'], 'failed': True}) + '\n'); log.flush()


if __name__ == '__main__':
    sys.exit(main())
```

### `docs/stealth-ui/tools/postprocess.py`

```python
# Turns docs/stealth-ui/out/raw/*.png into the final files: transparency (magenta key when needed), 16:9 crops,
# grid sheets sliced into pieces, then out/report.md and out/contact.png.
#   python docs/stealth-ui/tools/postprocess.py
import pathlib, re, sys
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
UI = HERE.parent
ROOT = UI.parent.parent
sys.path.insert(0, str(HERE))
from generate import parse  # noqa: E402

RAW = UI / 'out' / 'raw'


def has_alpha(im):
    if im.mode != 'RGBA': return False
    a = im.getchannel('A')
    hist = a.histogram()
    clear = sum(hist[:16]); total = im.width * im.height
    return clear > total * 0.05


def key_magenta(im):
    """flat magenta background -> alpha, with the pink fringe pulled out of the edges"""
    im = im.convert('RGBA'); px = im.load()
    w, h = im.size
    # the key colour is whatever the corners are (should be close to #FF00FF)
    cs = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    kr = sum(c[0] for c in cs) / 4; kg = sum(c[1] for c in cs) / 4; kb = sum(c[2] for c in cs) / 4
    if not (kr > 180 and kb > 180 and kg < 90): return None
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            # how magenta: strong red and blue, weak green
            m = min(r, b) - g
            d = ((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2) ** 0.5
            if d < 60: a = 0.0
            elif m > 60 and d < 160: a = min(1.0, (d - 60) / 100)
            else: a = 1.0
            if a < 1.0 and a > 0:
                # unmix the key colour
                r = int(max(0, min(255, (r - (1 - a) * kr) / a))); g = int(max(0, min(255, (g - (1 - a) * kg) / a))); b = int(max(0, min(255, (b - (1 - a) * kb) / a)))
            px[x, y] = (r, g, b, int(a * 255))
    return im


def crop_ratio(im, ratio):
    a, b = [float(v) for v in ratio.split(':')]
    w, h = im.size
    th = int(round(w * b / a))
    if th <= h:
        y0 = (h - th) // 2; return im.crop((0, y0, w, y0 + th))
    tw = int(round(h * a / b)); x0 = (w - tw) // 2
    return im.crop((x0, 0, x0 + tw, h))


def slice_grid(im, spec, out):
    m = re.match(r'(\d+)x(\d+)\s+(.*)', spec)
    cols, rows, names = int(m.group(1)), int(m.group(2)), [n.strip() for n in m.group(3).split(',')]
    w, h = im.size; cw, ch = w / cols, h / rows
    problems, pieces = [], []
    a = im.getchannel('A') if im.mode == 'RGBA' else None
    for i, name in enumerate(names):
        cx, cy = i % cols, i // cols
        box = (int(cx * cw), int(cy * ch), int((cx + 1) * cw), int((cy + 1) * ch))
        cell = im.crop(box)
        bb = cell.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox() if a else cell.getbbox()
        if not bb:
            problems.append('empty cell %s' % name); continue
        if bb[0] <= 1 or bb[1] <= 1 or bb[2] >= cell.width - 1 or bb[3] >= cell.height - 1:
            problems.append('%s touches its cell edge (may overlap a neighbour)' % name)
        pad = int(max(bb[2] - bb[0], bb[3] - bb[1]) * 0.06)
        bb = (max(0, bb[0] - pad), max(0, bb[1] - pad), min(cell.width, bb[2] + pad), min(cell.height, bb[3] + pad))
        p = out.with_name('%s-%s.png' % (out.stem, name))
        cell.crop(bb).save(p); pieces.append(p)
    return pieces, problems


def checker(size, s=16):
    im = Image.new('RGB', size, (40, 44, 52)); d = ImageDraw.Draw(im)
    for y in range(0, size[1], s):
        for x in range(0, size[0], s):
            if (x // s + y // s) % 2: d.rectangle((x, y, x + s - 1, y + s - 1), fill=(56, 60, 70))
    return im


def main():
    _, jobs = parse()
    rows, thumbs = [], []
    for j in jobs:
        src = RAW / (j['id'] + '.png')
        out = ROOT / j['out']
        if not src.exists():
            rows.append((j['id'], 'MISSING', 'not generated')); continue
        im = Image.open(src); im.load()
        status, notes = 'OK', []
        if j.get('background') == 'transparent':
            if not has_alpha(im):
                k = key_magenta(im)
                if k is None: status = 'FAIL'; notes.append('no transparency and no flat magenta to key out')
                else: im = k; notes.append('magenta keyed')
        else:
            im = im.convert('RGB')
        if j.get('crop'): im = crop_ratio(im, j['crop'])
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out)
        if j.get('grid') and status == 'OK':
            pieces, problems = slice_grid(im, j['grid'], out)
            notes.append('%d pieces' % len(pieces))
            if problems: status = 'FAIL'; notes += problems
        rows.append((j['id'], status, '; '.join(notes) or '-'))
        t = im.copy(); t.thumbnail((360, 240))
        thumbs.append((j['id'], status, t))
    # contact sheet
    cols = 4; W, H = 380, 280
    sheet = Image.new('RGB', (cols * W, ((len(thumbs) + cols - 1) // cols) * H), (12, 14, 18)); d = ImageDraw.Draw(sheet)
    for i, (jid, st, t) in enumerate(thumbs):
        x, y = (i % cols) * W + 10, (i // cols) * H + 10
        bg = checker(t.size) if t.mode == 'RGBA' else None
        if bg: bg.paste(t, (0, 0), t); sheet.paste(bg, (x, y))
        else: sheet.paste(t, (x, y))
        d.text((x, y + 246), '%s  %s' % (jid, st), fill=(230, 237, 243) if st == 'OK' else (255, 74, 61))
    sheet.save(UI / 'out' / 'contact.png')
    rep = ['# UI generation report', '', '| job | status | notes |', '|---|---|---|'] + ['| %s | %s | %s |' % r for r in rows]
    rep += ['', 'Contact sheet: `docs/stealth-ui/out/contact.png`', '']
    (UI / 'out' / 'report.md').write_text('\n'.join(rep), encoding='utf-8')
    print('\n'.join(rep))


if __name__ == '__main__':
    main()
```

---

## 5. What the game uses (for the engineer, not for generation)

| file | used for |
|---|---|
| `public/ui/logo.png` | title screen, result screen header |
| `public/ui/emblem.png` | favicon, app icon, laptop top bar |
| `public/ui/tinsel-{neutral,alarm,smile}.png` | radio panel avatar, by line mood |
| `public/ui/bigred.png` | briefing page 1, result screen |
| `public/ui/dossier-photos-{mina,biscuit}.png` | laptop briefing |
| `public/ui/icons-actions-*.png` | PC key hints, touch button glyphs, menus |
| `public/ui/icons-mission-*.png` | objectives, map markers, laptop checklist |
| `public/ui/awareness-*.png` | markers above the dog and the child |
| `public/ui/pad-*.png` | mobile virtual pad (stick, buttons, states) |
| `public/ui/badges-*.png` | result stars and badges |
| `public/ui/paper-*.png` | laptop briefing props |
| `public/ui/cover-wide.png`, `cover-square.png` | Verse8 listing |
| `public/ui/loading.png` | loading screen |
| `docs/stealth-ui/out/mockups/*.png` | design targets for the HTML/CSS build of each screen (not shipped) |
