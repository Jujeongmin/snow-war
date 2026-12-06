# UI 이미지 다시 뽑기 (Codex용, 3종)

> 쓰는 법: Codex에 이 파일을 주고 "이 파일대로 해"라고만 보낸다. `CODEX.md`와 같은 폴더에서 같은 도구를 쓴다.

---

## Brief for the agent

The full set from `CODEX.md` was reviewed. 20 of 23 jobs are accepted as they are: do not touch them. Re-generate only the three jobs below, one image each, in this order. Use the same method as the first run: `generate.py` with the API if it is available, otherwise the built-in image tool with the same prompt, references, size and background (see `CODEX.md`, section 1, step 2).

Rules:
- One image per job. At most one extra retry per job, only for the hard failure named under that job. Taste is not a reason to retry.
- The prompt is the job's prompt from `CODEX.md`, unchanged, plus the retry note given below as the last line. With the API:
  `python docs/stealth-ui/tools/generate.py --only <job> --force --note "<note>"`
- Then run `python docs/stealth-ui/tools/postprocess.py` once, after all three.
- Never write an API key into any file.
- When done, commit everything under `public/ui/` and `docs/stealth-ui/out/` and push.

The grid slicer in `postprocess.py` was fixed. It now cuts each piece by its own outline instead of the cell lines, so a piece spilling over its cell line is no longer a failure. The touch pad (a09) and paper props (a11) were re-sliced with it and are fine now: do not re-generate them.

---

## 1. `a05-dossier-photos`

Problem: the two polaroids overlap at their edges. Neither can be cut out whole: the girl's frame is clipped on the right, and a strip of it shows on the dog photo.

Note:
```
Two separate photos with a wide empty gap between them: each photo sits fully inside its own half of the image with at least 80 px of clear transparent space on every side, and the photos never touch or overlap.
```

Hard failure (retry once): the photos touch or overlap, or a photo crosses the middle of the image.

## 2. `a10-badges`

Problem: every piece sits on a dark square tile. The pieces must stand on transparency: the result screen places them on its own panel.

Note:
```
No square tiles, plates, cards or panels behind the pieces: every pixel outside the stars and the hexagon badges is fully transparent. The empty star is an outline only, with transparency inside it.
```

Hard failure (retry once): any piece still has a tile or plate behind it.

## 3. `c02-cover-square`

Problem: the Korean title is missing. Only "OPERATION SILENT NIGHT" is there, and it is pressed against the top edge.

Note:
```
The lettering is missing. At the top centre, with clear margin above it, place the logo exactly as in the attached logo image: line 1 the Korean title 산타 잠입 작전 (산 타 · 잠 입 · 작 전) large in off-white, line 2 OPERATION SILENT NIGHT smaller in mint. Both lines stay inside the central 80% of the width and are fully visible; nothing is cropped.
```

Hard failure (retry once): the Korean title is missing or any syllable is wrong, or either line is cut by the frame. Compare the lettering with `public/ui/logo.png` character by character.

---

## 4. Report

Add a section at the end of `docs/stealth-ui/out/report.md`, "Re-roll", that lists:
- The three jobs, and whether each passed on the first try or after the retry.
- Anything still wrong.
