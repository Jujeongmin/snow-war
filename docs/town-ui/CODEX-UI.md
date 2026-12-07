# Too Many Santas 마을 UI 다시 만들기 (Codex용)

> 쓰는 법: 저장소 루트에서 Codex에 이 파일을 주고 "이 파일대로 전부 해"라고만 보낸다.
> 끝나면 `docs/town-ui/out/ui-report.md`와 스크린샷이 남는다. 커밋과 푸시는 하지 않는다.

---

## 0. Brief for the agent

You are restyling every on-screen UI of a browser game in one unattended run. Do the whole file without asking questions. If something is unclear, pick what best fits section 2 and keep going.

The game is **"Too Many Santas"**: a multiplayer Christmas town in three.js. Soft plush/felt toy Santas (all wearing white gaming headsets) run across snowy rooftops at night, fly a reindeer sleigh and drop presents down chimneys where gold wish stars glow. Up to 24 players share a town. The page is `index.html` (entry `src/town/main.ts`). It runs on PC and on phones held sideways.

**Why this job exists.** The current UI looks like a generic AI template: rounded white cards with big soft shadows, pill buttons, gradients, one heavy sans-serif everywhere. The owner rejected that look. The new UI must look hand-made and specific to this game.

### Hard rules

1. Change only: `index.html` (the `<style>` block and the static markup), new files under `public/fonts/` and `public/ui/town/`, and files under `docs/town-ui/`. Do not change any `.ts` file. Do not touch `stealth.html` or anything under `src/stealth/`.
2. Keep every `id` and every class that scripts use (list in section 5). Scripts create some elements at run time; style them by those class names.
3. One image per art job (`n=1`). Retry only on a hard failure (section 3.3), at most once per job and 4 times in the whole run. Taste is never a reason to retry.
4. No `border-image` and no 9-slice anywhere. Every art piece is shown at a fixed aspect ratio (`background-size: 100% 100%` on a box with that exact `aspect-ratio`, or an `<img>`). Text sits on top of the art with padding chosen so the longest label fits.
5. Never write an API key into a file, a log or the report.
6. Do not commit, push or deploy.

---

## 1. Setup

```
bun install --backend=copyfile
```

On this machine bun sometimes leaves files out of `node_modules`. After installing, check that `node_modules/lodash/throttle.js` and `node_modules/postcss/lib/at-rule.js` exist. If one is missing, copy that package folder from bun's cache (`bun pm cache` prints the path; the folder is named `<package>@<version>@@@1`) over the one in `node_modules`.

Run the game with `bunx vite --port 5191` and open `http://localhost:5191/`.

---

## 2. The look: "Santa's delivery ledger and gift tags"

Everything on screen is a physical object from Santa's workshop, lying on top of the night scene:

- **Paper**: warm off-white ledger paper (#F3EBDD), faint blue ruled lines, slightly uneven deckled edges, a little fibre texture. Used for the result screen and the title panel.
- **Gift tags**: kraft-brown card tags (#C89A62) with a punched hole and a twist of red-and-white baker's twine. Used for buttons, the tutorial card, the score.
- **Ink and stamps**: dark navy ink (#1C2340) for text on paper; a red rubber stamp (#C8372D) for marks like "배달 완료"; gold foil (#E2B04A) only for stars and the combo.
- **Felt**: the touch buttons are round felt badges with visible fibres and blanket-stitch edges, like the plush characters.
- **Pocket watch**: the night clock is a small brass pocket watch.

On the 3D scene itself (score, prompts, popups, toasts), there are **no panels**. Text sits directly on the scene with a dark outline (`-webkit-text-stroke` or `paint-order: stroke fill` with a 4-5px stroke in #0A1226) instead of a box or blur.

### Forbidden

- Rounded rectangles with big soft drop shadows; pill-shaped buttons; glassmorphism/blur panels; gradients on buttons or panels; neon glow.
- Emoji, clip-art snowflakes, candy-cane stripes, holly borders, glitter.
- Pretendard or any system UI font as the display font.

### Fonts (all SIL Open Font License, self-hosted)

| Role | Font | Used for |
|---|---|---|
| Display | **Black Han Sans** | score numbers, big result number, titles, button labels |
| Body | **Gowun Dodum** | everything else: labels, list rows, prompts, toasts, names |
| Handwriting | **Nanum Pen Script** | Tinsel's radio lines, tutorial hints, handwritten notes on the ledger, speech bubbles |

Steps:

1. Download the TTFs from the google/fonts repository (`ofl/blackhansans/BlackHanSans-Regular.ttf`, `ofl/gowundodum/GowunDodum-Regular.ttf`, `ofl/nanumpenscript/NanumPenScript-Regular.ttf` on `https://github.com/google/fonts/raw/main/`). If a path has moved, find the file in that repository; do not use any other source.
2. Subset each to ASCII + Korean punctuation + the 2,350 KS X 1001 Hangul syllables (every character in U+AC00–U+D7A3 that encodes in `euc-kr`), and write WOFF2 with fontTools (`pip install fonttools brotli`, then `pyftsubset ... --flavor=woff2`).
3. Save as `public/fonts/black-han-sans.woff2`, `public/fonts/gowun-dodum.woff2`, `public/fonts/nanum-pen.woff2`, and copy each font's `OFL.txt` next to it as `public/fonts/<name>-OFL.txt`.
4. Declare them with `@font-face` in `index.html` (`font-display: swap`), and set CSS variables `--display`, `--body`, `--hand`. Replace every use of `--sans` with the right one; keep the fallbacks `"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`.
5. Paths in CSS are relative (`fonts/...`, `ui/town/...`); the site is built with `--base ./`.

---

## 3. Art

### 3.1 How to make each image

Use your built-in image generation tool. For each job in order:

- Prompt = the style line below, a blank line, then the job prompt.
- Ask for the job's size. Ask for a transparent background when the job says `transparent`.
- If the tool cannot give real transparency, ask for "one flat pure magenta #FF00FF background with nothing else on it", then key the magenta out (3.2).
- Save the raw image as `docs/town-ui/out/raw/<job>.png`.

Style line (prepend to every prompt):

```
Physical craft object photographed flat from straight above under soft warm light, for a cosy Christmas game UI. Real paper, card, twine, felt and ink textures, crisp edges, no perspective, no background scene. No text or letters of any kind unless the prompt asks for them. No emoji, no watermark, no signature.
```

### 3.2 Post-processing

Write `docs/town-ui/tools/finish.py` (Pillow) that, for each job: keys out magenta if needed (pixels close to #FF00FF become transparent; also remove magenta fringes on soft edges), trims empty borders, resizes to the job's `final` size with LANCZOS, and writes WebP (quality 90, alpha kept) to the job's `out` path. Then build `docs/town-ui/out/contact.png`, a sheet of all finals on a mid-grey background with their file names.

### 3.3 Hard failures (the only reasons to retry)

- Transparency missing after the magenta fallback.
- Any letters or numbers appear when the prompt asked for none.
- The stamp job's lettering is not exactly `배달 완료`.
- The object is cut off by the image edge.

### 3.4 Jobs

All outputs go under `public/ui/town/`. `final` is the WebP size (2x the largest CSS size).

**`ledger`** — size 1024x1536, transparent, final 760x1140, out `public/ui/town/ledger.webp`
```
A single sheet of old ledger paper, portrait, warm off-white (#F3EBDD), faint pale-blue ruled lines across the whole page and one thin red margin line down the left, slightly deckled uneven edges, a soft fold crease across the middle, a few tiny ink specks. Empty: no writing on it.
```

**`title-paper`** — size 1536x1024, transparent, final 1100x740, out `public/ui/town/title-paper.webp`
```
A torn-out half sheet of the same warm off-white ruled ledger paper, landscape, top edge torn roughly, a small strip of clear tape at each top corner. Empty: no writing on it.
```

**`tag`** — size 1536x1024, transparent, final 520x220, out `public/ui/town/tag.webp`
```
One wide kraft-brown card gift tag (#C89A62) lying horizontally, clipped corners on the left end with a punched round hole reinforced by a paper ring, a short twist of red-and-white baker's twine looped through the hole. The face of the tag is blank and flat with plenty of empty space for a word.
```

**`tag-red`** — size 1536x1024, transparent, final 520x220, out `public/ui/town/tag-red.webp`
```
The same wide gift tag as before but in deep Santa red card (#B8322A), same clipped corners, hole, paper ring and red-and-white twine. Blank face.
```

**`note`** — size 1536x1024, transparent, final 640x300, out `public/ui/town/note.webp`
```
A small rectangular kraft-paper note card, landscape, hanging from a short piece of red-and-white twine at the top centre, very slightly tilted. Blank.
```

**`stamp`** — size 1024x1024, transparent, final 300x300, out `public/ui/town/stamp.webp`
```
A round red rubber-stamp impression (#C8372D) on nothing, slightly uneven ink with gaps like a real stamp, a double ring border with a small star at the top and bottom of the ring, and in the centre the Korean words exactly "배달 완료" in bold block letters.
```

**`watch`** — size 1024x1024, transparent, final 160x160, out `public/ui/town/watch.webp`
```
A small brass pocket watch seen straight from the front, cream enamel face with only twelve short tick marks and NO numbers and NO hands, a ring at the top with a short brass chain. The hands will be drawn on top by the game.
```

**`felt-red`**, **`felt-gold`**, **`felt-cream`**, **`felt-green`** — size 1024x1024 each, transparent, final 200x200, out `public/ui/town/felt-<colour>.webp`
```
One round flat felt badge, colour <deep red #B8322A | warm gold #E2B04A | cream #F1E6CF | pine green #2F7D4A>, visible soft felt fibres, a neat blanket-stitch edge in off-white thread all the way round, slightly puffy like a plush toy. Blank face.
```
(Four separate jobs, one colour each.)

**`string`** — size 1536x1024, transparent, final 600x60, out `public/ui/town/string.webp`
```
A single straight horizontal length of red-and-white baker's twine, slightly twisted, spanning the full width.
```

---

## 4. Screens

Work through every screen. For each, the target layout is described; exact pixel values are yours to choose. Use `clamp()` so it works from a 844x390 phone (sideways) up to 1920x1080.

### 4.1 Title (`#title`)
- The title panel sits on `title-paper.webp`, bottom-left as now. The game is now called "Too Many Santas": replace the `<h1>` content (today `지붕 위의<br><em>산타</em>`) with `TOO <em>MANY</em><br>SANTAS`, in `--display`, navy ink, `em` in red ink. Also change the page `<title>` to `Too Many Santas`.
- The tagline `p` is in `--hand`, navy, a little rotated (-1deg), as if written on the paper.
- `#suitRow`: the name field is a ruled line on the paper (no box, just a 2px navy underline), label in `--body`. Suit colour buttons are small felt circles (use CSS: a solid colour circle with a 2px dashed off-white inner ring to suggest stitching, no images needed), the chosen one gets a navy ink ring.
- `#go` button: `tag-red.webp`, label `출발` in `--display`, off-white. Hover: rotates -2deg. Active: moves down 2px.

### 4.2 HUD (`#hud`), on the scene, no panels
- `#score`: the number in `--display`, off-white with the dark stroke; `#delivN` under it in `--body`. `#combo` is a gold foil circle sticker (solid #E2B04A, navy text in `--display`), tilted 8deg, pops on change (keep the `.pop` animation).
- `#clock`: `watch.webp` at 56-64px on the left of the bar; draw two short navy hands over it with CSS (two absolutely positioned 2px bars, rotation from a CSS variable is fine to leave static at 11:00 if no script sets it). The progress bar becomes the `string.webp` twine with the filled part shown by a small gold star sliding along it (keep `#clockB` as the element whose width the script sets; style it as a transparent bar with a star at its right end).
- `#gifts`: label in `--body`, number in `--display` gold with the stroke.
- `#prompt`: key cap `kbd` is a small cream felt square (CSS only: cream fill, 1.5px dashed inner border, navy `--display` letter), text in `--body` with stroke.
- `.pp` popups: `--display` gold with stroke; `small` line in `--hand`.
- `.toast`: no pill. `--body` text with stroke, a small gold star before it (CSS `::before`).
- `#crew` list: no panel. Heading in `--hand`; rows in `--body` with stroke; the colour dot is a tiny felt circle as in 4.1.
- `.wish` markers: keep the star SVG; make the glow tighter and warmer; label under it in `--body` with stroke.
- `#bubble` and `.rb` speech bubbles: a cut paper speech bubble: off-white fill, 2px navy ink outline, a slightly wobbly look via `border-radius` with uneven values (e.g. `14px 18px 12px 20px`), text in `--hand` 20px+. Keep the tail.

### 4.3 Tutorial card (`#card`)
- Uses `note.webp` as its background, hanging near the top-right under `#emo`. Rows are created by script as `<div><kbd>..</kbd><span>..</span></div>`: `kbd` is the felt key cap from 4.2, `span` in `--hand` navy, 20px+.
- Keep the `.in` entrance animation but make it a short swing (rotate from -6deg to 0 with a little overshoot), like a tag swinging on its string.

### 4.4 Radio subtitles and captions (`#sub`, `#caption`)
- `#sub`: no box. Speaker name (`em`) in `--display` gold; the line in `--hand` 24px+ off-white with stroke.
- `#caption`: `small` in `--hand` gold, `b` in `--display`.

### 4.5 Result (`#end`) — the delivery ledger
- `.card` becomes the `ledger.webp` page (portrait, fixed aspect ratio, about 380-420px wide on desktop, as tall as fits on a phone; scale the whole page down rather than scroll). No rounded corners, no shadow except a small natural one under the paper.
- `h2` (`새벽이 밝았다`) in `--hand`, navy, top of the page.
- `.big` score in `--display`, navy ink, with `stamp.webp` overlapping its top-right corner, rotated -12deg, about 40% opacity multiply-blended so it looks stamped into the paper. Show the stamp only when the score is above 0 (use `:has()` is not reliable here; simply always show it, it reads as "night finished").
- `#endList` rows (`li > span + b`, made by script): each row sits on a ruled line, label in `--body`, value in `--hand` 24px+ as if written by hand. No border-bottom lines of your own; the paper's ruled lines are the lines. Leave room for up to 8 rows (rankings and titles will be added later).
- `#again` button: `tag.webp` with navy `--display` label.

### 4.6 Touch controls (only visible with `body.touch`)
- `.tbtn`: background is a felt badge: `#tJump` felt-cream, `#tGift` felt-gold, `#tSleigh` felt-red, `#tUse` felt-green. Labels in `--display`, navy (off-white on red and green). `.on` sinks 3px and darkens slightly. `.teach` (tutorial highlight, added by script): a slow pulsing dashed gold ring outside the badge.
- `#stick`: a cream felt ring (CSS dashed border) with a felt knob.
- `.ebtn` emote buttons: small felt-cream badges (CSS only is fine), label `--body`.

### 4.7 Loading, skip, fade
- `#loading` text in `--hand`, with three small gold stars blinking after it (CSS only).
- `#skip` in `--body`.

---

## 5. Things scripts depend on (do not rename or remove)

Ids: `c, hud, marks, cross, score, scoreN, delivN, combo, clock, clockT, clockB, gifts, wishN, prompt, promptK, promptT, pops, card, bubble, crew, toasts, bars, caption, sub, skip, title, suitRow, nick, suits, go, end, endScore, endList, again, stick, tb, tJump, tGift, tSleigh, tUse, emo, eWave, eHo, eDance, fade, loading`.

Classes set by scripts: `hide, in, on, pop, teach, touch` (on body), `cine` (on body), `home` (on `#stick`), `pp, miss, toast, wish, edge, rb, out, me, ebtn, tbtn, btn, ghost, big, card, screen`.

Elements created by scripts: `.pp` with `small`; `.toast`; `.wish` with `i`, `svg`, `span` and the CSS variable `--a`; `#card > div > kbd + span`; `.rb`; `#crew > h3` and `#crew > div > i + span + b`; `#suits > button` (inline `background` colour); `#endList > li > span + b`.

Search `src/town/*.ts` for `$('` and `classList` before you finish, and make sure every id and class it uses still exists and still looks right.

---

## 6. Check your work

1. `bunx tsc --noEmit` passes and `bunx vite build --base ./` succeeds.
2. Screenshots, each at 1280x720 and at 844x390, saved to `docs/town-ui/out/shots/<screen>-<w>.png`:
   - title (open the page and wait for the title screen),
   - HUD while playing (`window.__t.play()` in the console, then wait 2 s),
   - tutorial card (`window.__t.teach()`),
   - result (`document.getElementById('end').classList.remove('hide')` with the HUD hidden),
   - touch controls (reload with the browser's touch emulation on, or add `touch` to `body.classList` and remove `hide` from `#tb`).
3. Look at every screenshot yourself and fix:
   - text that overflows its tag, note or page,
   - text that is hard to read on the scene (stroke too thin),
   - any leftover rounded white card, pill or gradient,
   - any place still using the old font.
4. Check a phone at device pixel ratio 1.25 and 1.5 (browser zoom is fine): no hairline gaps or seams around the art.
5. Write `docs/town-ui/out/ui-report.md`:
   - every file made or changed,
   - retries used and why,
   - anything still wrong or left undone.
