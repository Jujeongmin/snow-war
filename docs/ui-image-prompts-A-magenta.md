> 방향 A(펠트 토이) 마젠타 본. STEP 2와 STEP 3의 프롬프트에 스타일 고정 문단이 들어가 있어 코드 상자를 그대로 복사하면 된다. 원본은 `ui-image-prompts.md`.

# 눈싸움 전쟁 UI 이미지 프롬프트

ChatGPT 이미지 생성으로 UI의 생김새를 뽑는 프롬프트 묶음이다. 파일 23개, 생성 약 33회다. 프롬프트는 영어로 썼고, 그림에 들어갈 글자만 한글 그대로 넣었다.

차례: 0 쓰는 법 · 첫 메시지 · STEP 1 방향 고르기 · 스타일 고정 문단 · STEP 2 핵심 화면 · STEP 3 제작 자산 · 선택 그림 · 체크리스트 · 정할 것

## 0. 쓰는 법

### 준비

- 이 문서와 참고 이미지 12장(`docs/ui-ref/`)은 작업 대화에서 내려받는다.
- ChatGPT에서 새 대화를 하나 만들고 되도록 그 대화에서 끝까지 한다.
- 이미지 만들기 도구는 켜지 않는다. 그림 프롬프트는 모두 `Generate one image`로 시작해 도구 없이도 그림이 나온다. 첫 메시지, 고른 뒤 보낼 말, 스타일 고정 문단 요청은 글만 오가는 메시지이니 도구가 꺼져 있는지 보고 보낸다. 그림 프롬프트에 글로만 답하면 그때만 도구를 켠다.
- 입력창에 비율 고르기가 있으면 목업(STEP 1, 2)과 표지는 16:9, 나머지는 가로 3:2를 고른다. 정사각이라고 적힌 것은 정사각. 고르기가 없으면 그냥 보낸다. 프롬프트가 두 경우를 다 다룬다.
- 첫 메시지에 기본 5장을 ref-1, ref-2, ref-3, ref-5, ref-6 순서로 첨부하고 아래 "첫 메시지"를 붙여 넣는다. 이 메시지로는 그림이 나오지 않는다.

### 순서

- 맨 아래 체크리스트의 순서 번호를 따른다. STEP 2와 STEP 3이 섞여 있는데, 한도가 중간에 끊겨도 쓸 수 있는 것부터 쌓이게 한 순서다.
- 한 메시지에 프롬프트 하나. 코드 상자 안을 통째로 복사한다.
- 제목 아래 "첨부" 줄의 이미지를 매번 같이 올린다. 첨부는 생성 횟수를 쓰지 않는다. 빼면 캐릭터와 스타일이 흘러간다.
- 순서 1~3(STEP 1)을 뽑아 방향을 고른다. 이 파일은 방향 A(펠트 토이) 적용본이라 순서 4부터는 이 방향으로 간다.
- 이 파일은 마젠타 본이다. 투명 배경이 나오지 않을 때 쓴다. 투명이어야 할 자산을 고른 마젠타(#FF00FF) 바탕으로 받고, 엔지니어가 그 색을 걷어낸다. 받은 PNG는 `docs/ui-alpha-check.html`에서 마젠타가 고른지 볼 수 있다.
- 한도 안내가 뜨면 기다렸다가 같은 대화에서 잇는다.

### 대화를 새로 열어야 할 때

대화가 열리지 않거나 너무 느릴 때만 한다.

1. 새 대화에 기본 5장, 고른 메뉴 목업, `s2-hud-phone.png`, 확정한 `logo-full.png`과 `icons-1-actions.png`을 첨부한다. 아직 없는 것은 뺀다.
2. "첫 메시지" 끝에 한 줄을 붙여 보낸다: `The attached mock-ups and sheets show the UI style we already chose. Every image must match them.`
3. "고른 뒤 보낼 말"을 보낸 다음 체크리스트의 다음 순서부터 잇는다.

### 저장과 전달

- 이미지의 내려받기 버튼으로 PNG 원본을 받는다. 화면 캡처나 JPG 변환은 안 된다. 투명 배경이 사라진다.
- 체크리스트의 파일 이름으로 바꿔 `docs/ui-src/`에 넣는다. 직접 넣기 어려우면 작업 대화에 올린다.
- 같이 알려줄 것: 고른 방향(A, B, C, 혼합), 투명 본인지 마젠타 본인지. 혼합이면 스타일 고정 문단도.

### 받아들이는 기준

- 목업(STEP 1, 2)은 분위기와 배치를 보는 그림이다. 한글이 몇 자 틀려도 다시 뽑지 않는다.
- 로고는 한글이 정확해야 한다.
- 자산(STEP 3)은 세 가지가 맞아야 한다: 글자 없음, 격자 고름, 배경 투명(마젠타 본이면 고른 마젠타).
- 크기는 비율만 맞으면 된다. 프롬프트의 픽셀 수는 조각끼리의 비례를 알려 주는 값이다.
- 같은 문제를 두 번 고쳐도 안 되면 넘어간다. 한 장에 한도를 쓰지 않는다.
- 방향 B와 C의 아이콘은 흰색이라 흰 배경 뷰어에서는 안 보인다. 어두운 배경에서 확인한다.

### 어긋났을 때 보내는 한 줄

같은 대화에서 바로 이어 보낸다.

| 문제 | 보낼 말 |
|---|---|
| 목업의 한글이 틀림 | `Keep the image exactly as it is. Fix only the text: it must read "정확한 글자를 여기에". Change nothing else.` |
| 로고 한글이 틀림 | `The Korean lettering is wrong. It must be exactly five syllable blocks: 눈 싸 움, a space, 전 쟁. Spelling by parts: 눈 is ㄴ over ㅜ over ㄴ; 싸 is ㅆ beside ㅏ; 움 is ㅇ over ㅜ over ㅁ; 전 is ㅈ beside ㅓ over ㄴ; 쟁 is ㅈ beside ㅐ over ㅇ. Every stroke stays visible; snow and decoration never cover or replace a stroke. Redraw only the lettering. Keep the emblem, colours and layout.` |
| 시키지 않은 글자가 생김 | `Remove all text that I did not give in quotes. Change nothing else.` |
| 부품이나 아이콘에 글자가 있음 | `Remove every letter, number and symbol from all pieces. All surfaces blank. Change nothing else.` |
| 그림에 UI나 글자가 들어감 | `Remove all UI, frames and lettering. Picture only.` |
| 격자가 고르지 않음 | `Same drawings, but place them on a strict grid: 4 columns, 3 rows, equal cells, each item centred in its cell at the same size, at least 50 px of empty space between items.` |
| 아이콘 수나 순서가 다름 | `The sheet must hold exactly twelve icons, four per row, in the order I listed. Redo it with the same drawings in the right order.` |
| 아이콘 하나만 틀림 | `Keep the sheet exactly as it is. Redraw only the icon in row 2, column 3: it must be (설명). Same style and size as the others.` |
| 아이콘 뒤에 판이나 그림자가 생김 | `Remove the plates, circles and drop shadows behind the icons. Icons only.` |
| 조각이 서로 붙음 | `Separate the pieces. Nothing touches or overlaps; at least 60 px between pieces.` |
| 배경이 투명하지 않음 (한 번만) | `The background must be truly transparent (PNG alpha), not white, not grey, not a checkerboard pattern. Same image, transparent background, no shadow outside the shapes.` |
| 마젠타 바탕이 고르지 않음 | `The background must be one flat pure magenta (#FF00FF) everywhere: no gradient, no shadow, no glow on it. Keep the artwork as it is.` |
| 기기 테두리나 원근이 생김 | `Remove the device frame and any perspective. Show the screen flat, edge to edge.` |
| 스타일이 달라짐 | 고른 목업을 다시 첨부하고 `This drifted from our style. Match the attached mock exactly: same materials, colours, corner radius and icon treatment. Redo the last image with the same content.` |
| 캐릭터가 다름 | ref-1을 다시 첨부하고 `The Santas must match the attached character reference: short round plush body, white fur trim, big round black eyes, pink cheeks, white headset with a cyan light and a boom mic. Fix only the characters.` |
| 인원수가 틀림 | `There must be exactly three red and three green Santas. Fix the count and keep everything else.` |
| 가장자리가 잘림 | `Shrink everything by 12% so nothing touches the canvas edge. Keep at least 60 px of empty margin on all sides.` |

### 만들지 않는 것

코드로 그리는 편이 정확해서 생성하지 않는다.

- 조준점, 뭉치기 게이지 링, 명중 표시, 돌진 원형 쿨다운, 피격 테두리, 내 줄 강조, 내 팀 밑줄: CSS와 SVG.
- 일시정지와 닫기 표시, 이동 스틱의 바탕과 손잡이, 눈 칸, 마커의 핀과 화살표, 난이도 막대, 슬라이더 홈, 진행 막대 틀, 켬끔 스위치: CSS와 SVG.
- 버튼의 눌림과 비활성, 빈 하트 같은 빈 상태: 받은 그림을 CSS로 어둡게, 흐리게 한다. 따로 그리면 크기가 조금씩 달라 누를 때 버튼이 튄다.
- 눈벽 버튼의 숫자 4, 키 글자와 패드 버튼 글자(A, B, X, Y, LT, RT), 방 찾는 중 표시: 빈 부품 위에 글자와 CSS를 얹는다.
- 불러오는 중 표시: 엠블럼을 돌린다.
- 꾸미기 아이템 17종과 맵 2종의 썸네일: 게임 엔진에서 직접 찍는다. 받는 물건과 그림이 같아야 한다.

### 참고 이미지 (`docs/ui-ref/`)

| 파일 | 내용 | 올리는 때 |
|---|---|---|
| `ref-1-characters-red-green.jpg` | 빨강, 초록 산타 정면 | 첫 메시지, 산타가 나오는 프롬프트 |
| `ref-2-plaza-ground-view.jpg` | 트리 광장, 플레이어 눈높이 | 첫 메시지, 광장이 나오는 프롬프트 |
| `ref-3-plaza-wide.jpg` | 트리 광장 전경 | 첫 메시지, 2-4 |
| `ref-5-sack-and-snowball.jpg` | 확대 컷 셋을 이어 붙인 것: 등에 멘 선물 자루, 손에 든 눈덩이 | 첫 메시지, 자루가 나오는 프롬프트 |
| `ref-6-plaza-tree.jpg` | 큰 트리, 줄 전구, 오로라 | 첫 메시지, 3-15 |
| `ref-4-lake-wide.jpg` | 얼음 호수 전경 | 2-4 |
| `ref-7-hats-sheet.jpg` | 모자 6종 앞모습 | 2-5 |
| `ref-10-sweaters.jpg` | 스웨터 6종 | 2-5 |
| `ref-11-scarves.jpg` | 목도리 5종 앞모습 | 2-5 |
| `ref-8-krampus.jpg` | 크람푸스 | 3-8, 습격 그림 |
| `ref-9-imps.jpg` | 졸개 작은 것, 큰 것 | 3-8, 습격 그림 |
| `ref-13-title-text.png` | 제목을 반듯한 글꼴로 찍은 것 | 3-1 |

첨부 줄에는 `ref-1`처럼 줄여 적었다. 광장 사진은 배치를 고치기 전 것이다. 색과 분위기는 지금과 같아 UI 스타일에는 영향이 없다.

## 첫 메시지

기본 5장(ref-1, ref-2, ref-3, ref-5, ref-6)을 첨부하고 보낸다.

```text
I am designing the UI of a web game and will ask for one image per message. Do not generate anything yet.

The game: "눈싸움 전쟁" (SNOWBALL WAR), a 3-versus-3 Christmas snowball fight in 3D, played in a browser on phones (landscape, touch) and on PC. Third-person camera. Two teams, red and green. Two rule sets: team deathmatch (first team to 50 knock-outs wins) and sack capture (steal the other team's gift sack and carry it home).

The attached images are screenshots from the game engine with no UI in them:
1. The characters: plush toy Santas, red team and green team, with white gaming headsets.
2. The arena at player height: a Christmas village square at night.
3. The same arena from above.
4. Three close-up crops side by side (not one scene): the gift sack carried on the back, and the packed snowball held in the hand.
5. The great Christmas tree in the middle of the square.

Rules for every image in this conversation:
- Characters and world stay exactly like these references. I attach the ones that matter again with each request.
- Never add text I did not ask for. When I give text in quotes, draw it exactly, character for character.
- No emojis, no watermark, no signature, no device frame.
- When I ask for a transparent background, deliver a PNG with a real alpha channel.
- My briefs are long on purpose. Follow every numbered item as written. Do not shorten or simplify a layout.

Reply only with the word "ready".
```

## STEP 1. 방향 고르기

같은 메뉴 화면을 세 가지 방향으로 뽑는다. 배치와 글자는 세 장이 같고 질감과 색만 다르다. 실제 문구가 들어가 있어 글자가 얹혔을 때의 느낌까지 볼 수 있다.

고를 때 볼 것: 폰 크기로 줄여도 버튼과 글자가 읽히는가, 산타 캐릭터와 한 세트로 보이는가. 대전 화면은 메뉴 목업으로 알 수 없다. 둘 사이에서 못 고르겠으면 "고른 뒤 보낼 말"을 보내기 전에 두 적용본의 2-1을 한 번씩 뽑아 비교한다(1회 추가).

### 1-A. 펠트 토이 (순서 1) `s1-menu-a-felt.png`

봉제 산타와 같은 재질. 크림색 펠트, 스티치, 뜨개. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the main menu screen of the game, as a design mock-up.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

BACKGROUND OF THE SCREEN (the live 3D scene, identical in every version of this mock): the village square, softly blurred and about 30% darker on the left half so the menu stays readable. Right of centre stands the red Santa, full body, three-quarter view, about 60% of the screen height, right arm drawn back with a packed snowball. On the far right behind him, smaller, a green Santa looks over a low snow-brick wall.

MENU LAYOUT (identical in every version of this mock; only the visual style changes):
1. Top-left, about 30% of the screen width: the logo. Large Korean lettering "눈싸움 전쟁" on one line and, directly under it, small, the Latin capitals "SNOWBALL WAR".
2. Under the logo, one small line: "3대3 눈싸움. 팀 데스매치와 선물 쟁탈."
3. Left side below that: four mode cards in a 2-by-2 grid. Each card has a small icon-like picture on its left, a bold title and a smaller second line:
   - "빠른 대전" with "온라인 팀 데스매치, 빈자리는 봇" (the primary card, the strongest colour of the four; picture: a red and a green snowball crossing)
   - "봇 대전" with "혼자, 모드와 맵 선택" (picture: a toy-robot head in a Santa hat)
   - "크람푸스 습격" with "협동, 선물 더미를 지켜요" (picture: two curled horns behind a gift box)
   - "사격 도전" with "60초 과녁 맞히기" (picture: a round red-and-white target)
4. Bottom-left, under the grid: a row of three smaller secondary buttons, each with a small icon and a label: "꾸미기" (knit hat icon), "순위표" (podium icon), "설정과 조작" (gear icon).
5. Top-right corner: a round level badge with the label "레벨 7" and a thin experience bar next to it, about 60% filled.
6. Bottom-right corner: a compact card titled "오늘의 임무" with three rows, mission text on the left and progress on the right:
   - "꽉 뭉친 눈덩이로 5번 맞히기" and "2/5"
   - "눈벽 3번 세우기" and "3/3" (finished: dimmed, with a small check mark)
   - "대전 1번 이기기" and "0/1"
The screen must also work on a phone held in landscape: every label large enough to read, every button at least fingertip-sized, generous gaps. Nothing covers the red Santa.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
LOGO: Fat rounded letters of layered felt, cream faces on a red underlay, stitched edges, a cap of white fleece snow on top. The letters sit on a slightly bouncing baseline and the line tilts up about 3 degrees to the right.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 1-B. 클린 대전 (순서 2) `s1-menu-b-clean.png`

어두운 남색 패널, 또렷한 글자. 포인트는 캐릭터 헤드셋의 흰색과 청록 불빛. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the main menu screen of the game, as a design mock-up.
This is a new image, not an edit of the previous mock. Keep only its layout and text. Take no material, colour, panel or icon style from it.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

BACKGROUND OF THE SCREEN (the live 3D scene, identical in every version of this mock): the village square, softly blurred and about 30% darker on the left half so the menu stays readable. Right of centre stands the red Santa, full body, three-quarter view, about 60% of the screen height, right arm drawn back with a packed snowball. On the far right behind him, smaller, a green Santa looks over a low snow-brick wall.

MENU LAYOUT (identical in every version of this mock; only the visual style changes):
1. Top-left, about 30% of the screen width: the logo. Large Korean lettering "눈싸움 전쟁" on one line and, directly under it, small, the Latin capitals "SNOWBALL WAR".
2. Under the logo, one small line: "3대3 눈싸움. 팀 데스매치와 선물 쟁탈."
3. Left side below that: four mode cards in a 2-by-2 grid. Each card has a small icon-like picture on its left, a bold title and a smaller second line:
   - "빠른 대전" with "온라인 팀 데스매치, 빈자리는 봇" (the primary card, the strongest colour of the four; picture: a red and a green snowball crossing)
   - "봇 대전" with "혼자, 모드와 맵 선택" (picture: a toy-robot head in a Santa hat)
   - "크람푸스 습격" with "협동, 선물 더미를 지켜요" (picture: two curled horns behind a gift box)
   - "사격 도전" with "60초 과녁 맞히기" (picture: a round red-and-white target)
4. Bottom-left, under the grid: a row of three smaller secondary buttons, each with a small icon and a label: "꾸미기" (knit hat icon), "순위표" (podium icon), "설정과 조작" (gear icon).
5. Top-right corner: a round level badge with the label "레벨 7" and a thin experience bar next to it, about 60% filled.
6. Bottom-right corner: a compact card titled "오늘의 임무" with three rows, mission text on the left and progress on the right:
   - "꽉 뭉친 눈덩이로 5번 맞히기" and "2/5"
   - "눈벽 3번 세우기" and "3/3" (finished: dimmed, with a small check mark)
   - "대전 1번 이기기" and "0/1"
The screen must also work on a phone held in landscape: every label large enough to read, every button at least fingertip-sized, generous gaps. Nothing covers the red Santa.

STYLE LOCK, direction B, clean competitive.
BASE: A crisp, flat match UI that stays out of the way of the game. Its one accent is borrowed from the characters: the white headset and its cyan light. Team colours are fixed: red #E5423B, green #35B25E; they appear only on team elements. Other colours: deep navy #0E1430, snow white #F3F6FB, secondary text #9AA6C4, headset cyan #7DEEFF for structure, focus and progress, gold #F2C14E only for rewards and full charge. No texture, no bevel, no glow. Avoid felt, wood, frost textures and ornate frames.
PANELS AND BUTTONS: Panels are deep navy (#0E1430) at about 80% opacity over the softly blurred scene, with a 1 px inner hairline of white at 12% opacity and one small corner radius everywhere (10 px on a 1080p screen). The cyan light strip (#7DEEFF) gives structure: a 4 px bar on the left edge of headers, selected rows and cards. A fine dotted gold line under headers, like a string of lights, is the only Christmas detail. Buttons: primary is solid snow white (#F3F6FB) with a navy label and a cyan light strip along its bottom edge, a rounded plate like the ear cup of the headset; secondary is see-through with a 1.5 px outline of white at 40%; a selected segment or tab is navy with the cyan strip under it and white text; pressed is 12% darker; disabled is 35% opacity.
TYPE: Heavy geometric sans-serif set tight, snow white, secondary text #9AA6C4; numerals condensed and evenly spaced, scores very large.
ICONS: Solid white glyphs of one uniform weight with slightly rounded corners. No outlines, no gradients; a second colour only where an icon names one.
LOGO: Bold condensed white letters with clean angled cuts on a level baseline, a cyan light strip under the line, one red and one green slash behind the letters, a thin cap of snow on top.
ILLUSTRATION: Clean stylised 3D renders of the plush Santas with strong rim light against dark navy.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 1-C. 서리 유리 (순서 3) `s1-menu-c-frost.png`

성에 낀 밝은 유리, 위쪽에 얹힌 눈, 찬 파랑에 따뜻한 불빛. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the main menu screen of the game, as a design mock-up.
This is a new image, not an edit of the previous mock. Keep only its layout and text. Take no material, colour, panel or icon style from it.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

BACKGROUND OF THE SCREEN (the live 3D scene, identical in every version of this mock): the village square, softly blurred and about 30% darker on the left half so the menu stays readable. Right of centre stands the red Santa, full body, three-quarter view, about 60% of the screen height, right arm drawn back with a packed snowball. On the far right behind him, smaller, a green Santa looks over a low snow-brick wall.

MENU LAYOUT (identical in every version of this mock; only the visual style changes):
1. Top-left, about 30% of the screen width: the logo. Large Korean lettering "눈싸움 전쟁" on one line and, directly under it, small, the Latin capitals "SNOWBALL WAR".
2. Under the logo, one small line: "3대3 눈싸움. 팀 데스매치와 선물 쟁탈."
3. Left side below that: four mode cards in a 2-by-2 grid. Each card has a small icon-like picture on its left, a bold title and a smaller second line:
   - "빠른 대전" with "온라인 팀 데스매치, 빈자리는 봇" (the primary card, the strongest colour of the four; picture: a red and a green snowball crossing)
   - "봇 대전" with "혼자, 모드와 맵 선택" (picture: a toy-robot head in a Santa hat)
   - "크람푸스 습격" with "협동, 선물 더미를 지켜요" (picture: two curled horns behind a gift box)
   - "사격 도전" with "60초 과녁 맞히기" (picture: a round red-and-white target)
4. Bottom-left, under the grid: a row of three smaller secondary buttons, each with a small icon and a label: "꾸미기" (knit hat icon), "순위표" (podium icon), "설정과 조작" (gear icon).
5. Top-right corner: a round level badge with the label "레벨 7" and a thin experience bar next to it, about 60% filled.
6. Bottom-right corner: a compact card titled "오늘의 임무" with three rows, mission text on the left and progress on the right:
   - "꽉 뭉친 눈덩이로 5번 맞히기" and "2/5"
   - "눈벽 3번 세우기" and "3/3" (finished: dimmed, with a small check mark)
   - "대전 1번 이기기" and "0/1"
The screen must also work on a phone held in landscape: every label large enough to read, every button at least fingertip-sized, generous gaps. Nothing covers the red Santa.

STYLE LOCK, direction C, frost and ice.
BASE: The UI looks like panes of frosted window glass on a cold night with warm light behind them. Team colours are fixed: red #E5423B, green #35B25E. Other colours: night blue #0F1A3C, dark navy #14224A, glacier blue #7FC4F0, ice white #F2F8FF, window amber #F6B545 to orange-red #E8623A. Avoid felt, flat black panels and hard neon.
PANELS AND BUTTONS: Panels are misted pale-blue glass (#DCEBFA at about 70% opacity over a strongly blurred scene), clearly lighter than the night behind, with a corner radius of 18 px on a 1080p screen and a 2 px bright ice rim on the top and left edges. Frost crystals grow inward from the corners only; the centre is clear and even. The top edge of large panels and primary buttons carries a soft cap of snow 10 to 16 px thick with two or three short rounded icicles, never on the sides or bottom. Buttons: primary glows like a lit window, amber (#F6B545) down to orange-red (#E8623A), with an ice-white label; secondary is clear ice with a glacier-blue (#7FC4F0) rim; pressed loses its glow and is 12% darker; disabled is flat grey-blue ice (#7C8AA8).
TYPE: Heavy rounded sans-serif: dark navy (#14224A) on glass, ice white on buttons and on the night-blue HUD.
ICONS: Chunky rounded shapes cut from ice: white to pale-blue fill, a bright top edge and a dark-blue outline; amber only for highlights.
LOGO: Thick rounded letters carved from blue-white ice with snow caps and small icicles, lit from inside by warm amber light. The letters sit on a slightly bouncing baseline and the line tilts up about 3 degrees to the right.
ILLUSTRATION: Stylised 3D renders like the game itself, cold blue ambient light, warm glows from windows and string lights.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 고른 뒤 보낼 말

하나를 그대로 고를 때. 그림은 나오지 않는다.

```text
Decision: we use direction A (the first mock) for the whole game UI. From now on every image must match that mock: the same panel shapes, colours, button treatment, icon treatment and lettering. Each of my next messages contains a STYLE LOCK block, or an ART LOCK line for pictures without UI. Treat it as fixed and do not reinterpret it. Do not generate anything now. Reply only with the word "locked".
```

섞어서 고를 때. 바탕 하나에 가져올 점을 두세 개만 적는다. 생성 1회를 쓴다. 결과는 `s1-menu-final.png`.

```text
Decision: the base is direction A (the first mock). Change only these points:
1. (예) take the large score numerals and the cyan light strip from direction B
2. (예) add the cap of snow on the top edge of large panels from direction C
Everything else stays as in the base direction. Generate the main menu mock once more with exactly the same layout and the same text, in this mixed style. This is a new image, not an edit.
```

마음에 들면 이어서 보낸다. 그림은 나오지 않는다.

```text
Write the STYLE LOCK for this final look in plain English, 220 to 300 words in total, as seven labelled lines in the same form as my three style descriptions: BASE (the overall look in one sentence, the fixed team colours, the other colours as hex values, what to avoid), PANELS AND BUTTONS (material, opacity, corner radius, border; primary, secondary, pressed, disabled), IN-MATCH HUD, TYPE, ICONS, LOGO, ILLUSTRATION. Text only, no image.
```

받은 일곱 줄을 `docs/ui-src/style-lock.txt`로 저장해 작업 대화에 바탕 방향과 함께 알리면 혼합 적용본 `ui-image-prompts-M.md`를 만들어 준다 (`python3 docs/ui-prompts-src/build.py --mix docs/ui-src/style-lock.txt --base A`).

## 스타일 고정 문단

방향마다 일곱 줄이다. 프롬프트에는 그 그림에 필요한 줄만 들어간다. 패널 설명이 아이콘 시트에 들어가면 배경에 판이 깔리고, 글자 설명이 글자 없는 자산에 들어가면 글자가 생기기 때문이다. UI가 없는 그림에는 ILLUSTRATION 줄로 만든 ART LOCK 한 줄만 들어간다. 아래는 이 방향의 일곱 줄 전체와 ART LOCK이다. 프롬프트에 이미 들어가 있으니 따로 붙일 필요는 없다.

```text
STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.
IN-MATCH HUD: Nothing cream and nothing large. Chips, name tags and touch buttons are small patches of dark plum felt (#2A2233) at about 85% opacity with cream stitching and cream text; touch buttons are round discs of the same felt. Cream felt is for menus only.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
LOGO: Fat rounded letters of layered felt, cream faces on a red underlay, stitched edges, a cap of white fleece snow on top. The letters sit on a slightly bouncing baseline and the line tilts up about 3 degrees to the right.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.
```

## STEP 2. 핵심 화면 5장

엔지니어가 배치, 크기, 질감을 맞추는 기준 그림이다. 잘라 쓰지 않는다. 화면 속 글자는 실제 UI에서 브라우저가 그린다. 대전 화면은 두 규칙을 하나씩 그렸다: 2-1 폰은 요소가 가장 많은 선물 쟁탈, 2-2 PC는 기본 규칙인 팀 데스매치.

지금 빌드와 다르게 그린 곳은 문서 끝 "정할 것"에 모았다.

### 목업이 없는 화면

따로 뽑지 않고 아래 기준으로 만든다.

| 화면 | 기준 |
|---|---|
| 일시정지 | 2-1을 어둡게 한 위에 큰 패널 하나와 버튼 셋 |
| 설정과 조작 | 2-4의 두 칸 배치. 슬라이더와 켬끔은 CSS, 아이콘은 `icons-6-settings.png`(방향 B는 SVG 세트) |
| 순위표 | 2-3의 표 패널. 위에 탭 셋, 1~3위에 순위 메달 |
| Tab 점수판 | 2-3의 표 패널만 대전 화면 위에 |
| 쓰러짐 | 화면을 어둡게 하고 큰 알림 자리에 "쓰러졌어요"와 남은 초. `icons-2-match.png` 8번, 12번 |
| 크람푸스 습격 HUD | 점수 막대 자리에 시계 상자 하나("2/5파"), 그 아래 작은 줄("선물 12 · 크람푸스 80%"). `icons-3-modes.png` 9~11번. 크람푸스 체력은 진행 막대 |
| 사격 도전 HUD | 시계 상자("42초"), 그 아래 작은 줄("1200점 · 연속 3"). `icons-4-sack.png` 10번, 12번 |
| 표 없는 결과 (습격, 사격) | 2-3에서 표 자리에 큰 수치 세 칸 |
| 빠른 대전 대기 | 시계 아래 작은 줄 "참가자 모으는 중 2/6 · 빈 자리는 봇" |

힌트 칩과 큰 알림("득점", "연장전")은 같은 자리를 쓰고 동시에 뜨지 않는다.

### 2-1. 폰 대전 화면 (순서 4) `s2-hud-phone.png`

가장 중요한 한 장. 엄지가 닿는 아래 양쪽 구석에는 조작만 두고, 정보는 위쪽 가장자리와 가운데에 둔다. 상황은 선물 쟁탈에서 우리 자루를 빼앗긴 채 눈덩이를 뭉치는 중. 첨부: `s1-menu-a-felt.png`, `ref-1`, `ref-2`.

```text
Generate one image: the in-match HUD of the game on a phone, as a design mock-up.

CANVAS: a wide landscape image. The game screen is a phone screen in landscape, about 2:1, shown flat as a direct screenshot: no device frame, no notch, no perspective, no hands. It spans the full width of the image, centred vertically. If the image is taller than the screen, fill the strips above and below it with plain flat #0B1024.

STYLE REFERENCE (attached): our main-menu mock-up. Match its materials, colours, corner radius, type and icon treatment. Do not copy its layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
IN-MATCH HUD: Nothing cream and nothing large. Chips, name tags and touch buttons are small patches of dark plum felt (#2A2233) at about 85% opacity with cream stitching and cream text; touch buttons are round discs of the same felt. Cream felt is for menus only.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE UNDER THE HUD (the 3D game): third-person view from behind and slightly above the player's red Santa. He stands low in the centre of the screen, seen from the back, right arm drawn back with a packed snowball. A dotted white arc runs from his hand to a small ring on the snow about 15 metres ahead. Ahead of him are two green Santas: one crouched behind a snow-brick wall, one running to the right. Over each floats a small name tag outlined in green, "토피" and "모찌", with three small pips under the name. A red teammate on the left has the same tag outlined in red, "루돌". Each tag starts with its team glyph: a white fir tree on green tags, a white snowflake on red tags.

HUD. Every element uses the in-match HUD treatment of the style lock. Thumbs rest on the lower-left and lower-right corners, so all information sits along the top edge and in the centre, and the lower corners hold only controls. On a screen 1536 px wide, keep every HUD element at least 90 px from the left and right screen edges and 36 px from the bottom edge.
1. Top centre: the score bar. A red box with a small white snowflake glyph and "1", the clock "3:42", a green box with a small white fir-tree glyph and "2". The boxes are wide enough for two digits. The player's own team box, the red one, has a thick white underline. Large, heavy, evenly spaced numerals.
2. Directly under the score bar: two small status chips side by side, each starting with a small gift-sack icon. Left chip, red sack, in alarm state: amber fill (#F6B545) with dark text and a small warning triangle before the sack icon, never plain team red; it is the most noticeable chip on screen: "우리 자루를 빼앗겼어요". Right chip, green sack, calm: "상대 자루: 진영".
3. Top-left corner: a small round pause button with two vertical bars. Right of it, a compact block: three health hearts in a row (two full, one dimmed); under them ten narrow snow pips in a row (six full, four empty); under them a small chip with a snowball icon and "보통 눈덩이".
4. Top-right corner: a small round button with a list icon (the scoreboard). Under it, right-aligned, two small feed chips stacked; each name is preceded by its team glyph: "코코 자루를 집음" (the name tinted green, the rest dimmer) and "토피 쓰러뜨림 진저" (first name tinted green, last name tinted red, the middle word dimmer).
5. Exact centre of the screen: a small light dot with a thin ring around it. The ring is filled about 70% clockwise.
6. Upper middle, under the status chips: one hint chip, a single line, starting with the same small throw icon as the throw button: "던지기 버튼을 누른 채 끌어 조준하고, 떼면 던져요".
7. Markers: inside the scene, far ahead, a small green tag with a sack icon and "상대 자루 24m", with a short pointer under it. Pinned to the left edge of the screen at mid height, a red tag with an arrowhead pointing left off-screen and "우리 자루 빼앗김 31m".
8. Lower-left corner: the movement stick only. A ring about one fifth of the screen height across, with a smaller solid knob pushed toward the upper right.
9. Lower-right corner: six round buttons with icons and no labels, grouped in an arc around the biggest one:
   - throw, the biggest (about one quarter of the screen height across); its centre sits about 30% of the screen height up from the bottom edge and about 35% of the screen height in from the right edge: a round plush hand with a white fur cuff releasing a snowball;
   - scoop, left of throw on the bottom row, medium: two cupped plush hands lifting snow;
   - snow wall, above scoop, smaller: a small brick-wall icon with a tiny corner badge "4";
   - sled dash, on the right edge above throw, smaller: a sled icon shown cooling down, with a dark pie-shaped sweep over one third of the button and the number "3" in the middle;
   - jump, in the bottom-right corner, medium: a boot with an up arrow;
   - put down the sack, directly above throw, smaller, drawn at about 45% opacity because it appears only while the player carries a sack: a tied gift sack with a down arrow.
   No button is smaller than one seventh of the screen height, and the gaps between buttons are at least 2% of the screen height.
The middle of the lower half stays free of HUD so the player sees the fight.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 2-2. PC 대전 화면 (순서 15) `s2-hud-pc.png`

팀 데스매치. 자루 칩과 자루 마커가 없고 점수가 두 자리다. 터치 버튼 대신 오른쪽 아래에 키가 붙은 행동 칸, 체력과 눈은 왼쪽 아래. 상황은 방금 상대를 쓰러뜨림. 첨부: `s1-menu-a-felt.png`, `s2-hud-phone.png`, `ref-1`, `ref-2`.

```text
Generate one image: the in-match HUD of the game on a PC monitor, in a team deathmatch, as a design mock-up.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours, corner radius, type and icon treatment. Do not copy their layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
IN-MATCH HUD: Nothing cream and nothing large. Chips, name tags and touch buttons are small patches of dark plum felt (#2A2233) at about 85% opacity with cream stitching and cream text; touch buttons are round discs of the same felt. Cream felt is for menus only.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE UNDER THE HUD (the 3D game): third-person view from behind the player's red Santa in the middle of the square, in a close fight. There are no gift sacks anywhere. He has just thrown: his snowball bursts into powder on a green Santa a few metres ahead, who tips backward off his feet. A second green Santa leans out from behind a snow-brick wall on the right with a snowball raised. A red teammate runs in from the left. Each of the three has a small name tag outlined in its team colour and starting with its team glyph (a white fir tree on green tags, a white snowflake on red tags), with three small pips under the name: green "토피" and "코코", red "루돌".

HUD. Every element uses the in-match HUD treatment of the style lock:
1. Top centre: the score bar. A red box with a small white snowflake glyph and "27", the clock "1:47" with a small line "목표 50" under it, a green box with a small white fir-tree glyph and "31". The player's own team box, the red one, has a thick white underline. Large, heavy, evenly spaced numerals.
2. Top-left corner: one tiny status line with a small signal icon: "온라인 6명 · 방장".
3. Top-right corner: three small feed chips stacked, right-aligned; each name is preceded by its team glyph and the middle word is dimmer: "눈사람482 쓰러뜨림 토피" (first name tinted red, last name tinted green), "코코 쓰러뜨림 진저" (first green, last red), "루돌 쓰러뜨림 모찌" (first red, last green).
4. Bottom-left corner: three health hearts, all full; under them ten narrow snow pips, three full and seven empty; under them a small chip with a pale-blue ice ball icon and "얼음 덩이".
5. Bottom-right corner: an action bar of five square slots in a row, each with an icon and a small keycap under it:
   - throw (a round plush hand with a white fur cuff releasing a snowball), keycap showing a small mouse with its left button filled;
   - scoop (two cupped plush hands lifting snow), keycap "R";
   - snow wall (small brick wall), keycap "Q", with a corner badge "4"; this slot is dimmed because there is not enough snow;
   - sled dash (sled), keycap "Shift", bright and ready;
   - jump (boot with an up arrow), keycap "Space".
   Left of the bar and apart from it: a small keycap "Tab" with the scoreboard list icon.
6. Exact centre of the screen: a small light dot with an empty thin ring, and four short diagonal ticks around it in team red, the knock-out mark.
The middle of the screen stays free of HUD so the player sees the fight.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 2-3. 결과 화면 (순서 12) `s2-result.png`

왼쪽에 결과와 캐릭터, 오른쪽에 점수표, 아래에 레벨과 버튼. 폰 가로 높이에 6줄 표가 들어가도록 두 칸으로 나눴다. 열이 하나 더 많은 선물 쟁탈로 그렸다. 첨부: `s1-menu-a-felt.png`, `ref-1`.

```text
Generate one image: the results screen after a won match, as a design mock-up.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

STYLE REFERENCE (attached): our main-menu mock-up. Match its materials, colours, corner radius, type and icon treatment. Do not copy its layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

BACKGROUND (the live 3D scene): the snowy village square at night, dimmed and softly blurred, with small fireworks over the great Christmas tree. On the left, under the headline, the player's red Santa stands full body, cheering with both arms up. He is part of the scene, not inside a panel.

LAYOUT:
1. Top-left: the headline, very large: "승리". Under it one small line: "선물 쟁탈". Under that the team score "3 : 1" with the 3 in team red and the 1 in team green. Then a small gold medal badge and the line "MVP 눈사람482 · 640점".
2. Right side, about 58% of the width: the score table in one panel. Header row: "이름", "점수", "맞힘", "쓰러뜨림", "쓰러짐", "자루". Six player rows, each with a narrow colour stripe on its left edge, three red rows first and then three green rows. A snowflake emblem heads the three red rows and a fir-tree emblem heads the three green rows.
   - red, the player's own row, clearly highlighted: "눈사람482", 640, 18, 7, 2, 2
   - red: "루돌" with a small tag "봇", 415, 14, 4, 3, 1
   - red: "진저" with a small tag "봇", 290, 11, 2, 4, 0
   - green: "토피" with a small tag "봇", 380, 13, 5, 4, 1
   - green: "모찌" with a small tag "봇", 245, 9, 3, 5, 0
   - green: "코코" with a small tag "봇", 170, 7, 1, 4, 0
   Numbers right-aligned in even columns.
3. Bottom strip across the full width: at the left a round level badge with "레벨 8", a wide experience bar about 30% filled, and "+650" in gold at its end. In the middle three small reward chips, each with a small icon: "레벨 8 달성", "새로 열림: 반짝이 폭탄", "임무 완료: 대전 1번 이기기". At the right two buttons: primary "다시 하기", secondary "메뉴로".
Everything must fit a phone held in landscape: rows compact but readable, buttons fingertip-sized.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 2-4. 대전 설정 (순서 18) `s2-setup.png`

봇 대전 기준. 줄 순서는 빌드와 같다: 이름, 모드, 맵, 난이도, 눈덩이. 첨부: `s1-menu-a-felt.png`, `ref-3`, `ref-4`.

```text
Generate one image: the match setup screen, as a design mock-up.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

STYLE REFERENCE (attached): our main-menu mock-up. Match its materials, colours, corner radius, type and icon treatment. Do not copy its layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

BACKGROUND (the live 3D scene): the snowy village square at night, dimmed and softly blurred. No characters.

LAYOUT, two columns and a bottom bar:
1. Top-left: a small secondary button with a left arrow and "뒤로", then the heading "봇 대전".
2. Left column, about 44% of the width, two labelled rows:
   - label "이름": a text field containing "눈사람482".
   - label "모드": two option cards side by side, each with a small icon-like picture and a name: "팀 데스매치" (picture: a red and a green plush hand each throwing a snowball, the two flight paths crossing; this one is selected) and "선물 쟁탈" (picture: a round tied gift sack between two curved arrows). Under the cards one line of small text: "먼저 50번 쓰러뜨리는 팀이 이겨요 · 6분".
3. Right column, about 50% of the width, three labelled rows:
   - label "맵": two picture cards side by side, each a small landscape picture with a name plate under it. "트리 광장" (the village square with the great tree, as in the attached square reference; selected: thick highlight border and a check mark badge) and "얼음 호수" (a frozen pale-blue lake among dark pine trees and log cabins with lit windows, as in the attached lake reference).
   - label "난이도": one bar of three segments: "쉬움", "보통" (selected), "어려움".
   - label "눈덩이": four small square cards in a row, each with a ball picture and a name under it: "보통 눈덩이" (white snowball), "얼음 덩이" (pale-blue ice ball; selected), "왕눈덩이" (very large snowball), and a locked card, darker, with a padlock and "레벨 8". Under that row one line of small text: "빠르고 곧게 날아가지만 늘 1칸".
4. Bottom-right: one large primary button: "시작".
Everything must fit a phone held in landscape: no scrolling, fingertip-sized options.

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

### 2-5. 꾸미기 (순서 22) `s2-style.png`

왼쪽에 캐릭터 미리보기, 오른쪽에 아이템 카드. 첨부: `s1-menu-a-felt.png`, `ref-7`, `ref-10`, `ref-11`.

```text
Generate one image: the character customisation screen, as a design mock-up.

CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen 16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat #0B1024.

STYLE REFERENCE (attached): our main-menu mock-up. Match its materials, colours, corner radius, type and icon treatment. Do not copy its layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.
TYPE: Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.
ILLUSTRATION: Soft 3D toy renders like the game itself, with warm rim light.

CHARACTER: the plush toy Santa shown in the attached item sheets: short and round, soft short fur, fluffy white beard, big round black eyes, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone.

BACKGROUND (the live 3D scene): a quiet corner of the snowy village square at night, softly blurred, with a warm street lamp.

LAYOUT:
1. Top-left: a small secondary button with a left arrow and "돌아가기", then the heading "꾸미기".
2. Left side, about 40% of the width: the red Santa, full body, front three-quarter view, standing on a low round snowy podium in a warm pool of light. He wears three items from the attached item sheets: the second hat (a cream and navy striped knit beanie with a pom-pom, instead of the Santa hat), the second sweater (cream knit with red stripes and one thin gold line, the black belt worn over it) and the third scarf (sky-blue and white stripes). The white headset stays on.
3. Right side, about 54% of the width: three tabs in a row: "모자" (selected), "스웨터", "목도리". Under them a grid of six item cards, 3 columns by 2 rows, in the order of the attached hat sheet. Each card shows the hat alone as a small picture with its name under it:
   - "산타 모자": the red Santa hat
   - "방울 털모자": the striped beanie with a pom-pom; this card is selected: highlight border and a check mark badge
   - "루돌프 모자": brown knit cap with antlers and a red nose; locked: darker, with a padlock and "레벨 9"
   - "신사 실크해트": black top hat with a gold band and a holly sprig; locked, "레벨 12"
   - "황금 왕관": gold crown with jewels; locked, "레벨 14"
   - "트리 모자": green Christmas-tree hat with lights and a gold star; locked, "레벨 18"
4. Under the grid one line of small text: "레벨이 오르면 하나씩 열려요. 지금 레벨 7".

TEXT: draw each string given in quotes exactly as written, character for character, in the type described in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where listed. No other text, no placeholder text, no emojis, no watermark.
```

## STEP 3. 제작 자산

여기부터는 잘라서 그대로 쓴다. 글자가 들어가는 것은 로고뿐이다. 엔지니어는 픽셀 수가 아니라 비율과 알파 경계로 자른다.

방향 A는 버튼, 패널, 조작 부품 석 장(3-3, 3-4, 3-5)을 받는다. 펠트 결과 스티치는 CSS로 못 만든다.

### 3-1. 로고 (순서 5) `logo-full.png`

가로 3:2, 마젠타 바탕. 글자를 굽는 유일한 자산이다. 한글 다섯 글자(눈, 싸, 움, 전, 쟁)가 정확한지 본다. 틀리면 "어긋났을 때" 표의 로고 줄을 보낸다. 세 번 틀리면 한글 줄 없이 받는다: 프롬프트 끝에 `Leave out the Korean line. Keep the emblem and the SNOWBALL WAR plate and leave a clear empty band where the Korean line goes.`를 붙이고, 제목은 엔지니어가 웹폰트와 CSS로 얹는다. 이 한 장으로 투명 배경도 판정한다. 첨부: `s1-menu-a-felt.png`, `ref-13`.

```text
Generate one image: the title logo of the game.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. The logo is centred and fills about 85% of the width, with at least 60 px of empty margin on every side.

ATTACHED: our main-menu mock-up, as the style reference for materials and colours only, and a plain-text image of the title.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
LOGO: Fat rounded letters of layered felt, cream faces on a red underlay, stitched edges, a cap of white fleece snow on top. The letters sit on a slightly bouncing baseline and the line tilts up about 3 degrees to the right.

LETTERING, the only text in the image:
- Main line, very large: the Korean title "눈싸움 전쟁". Exactly five syllable blocks with one space after the third: 눈, 싸, 움, space, 전, 쟁. Custom display lettering in the logo lettering treatment of the style lock, the five blocks close together on one line.
- Spelling by parts: 눈 is ㄴ over ㅜ over ㄴ; 싸 is ㅆ beside ㅏ; 움 is ㅇ over ㅜ over ㅁ; 전 is ㅈ beside ㅓ over ㄴ; 쟁 is ㅈ beside ㅐ over ㅇ. Every stroke stays visible; snow and decoration never cover or replace a stroke.
- The attached plain-text image shows the exact letters in a plain font. Keep those letter shapes and their order; change only the styling.
- Under the Korean line, small: the Latin capitals "SNOWBALL WAR", widely spaced, on a short plate about 45% of the logo width.

EMBLEM: behind and above the middle of the Korean line, overlapping its top edge without hiding any stroke, a round packed snowball about one third of the logo width. It wears a red Santa hat with white fur trim, tipped to the left, and a white over-ear gaming headset with a cyan light strip and a small boom microphone. Two short speed streaks trail behind it, one red (#E5423B) and one green (#35B25E).

The whole logo carries one dark navy outline (#141B3A), about 10 px thick, so it reads on dark and on bright backgrounds. No scenery, no background shape, no glow or shadow outside that outline. No other text, no emojis, no watermark.
```

### 3-2. 엠블럼 (순서 6) `logo-emblem.png`

정사각, 마젠타 바탕. 글자 없는 버전. 앱 아이콘, 파비콘, 불러오는 중 표시로 쓴다. 첨부: 확정한 `logo-full.png`.

```text
Generate one image: the emblem of the game without any lettering, taken from the attached logo.

CANVAS: 1024x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. One round badge, centred, about 860 px across.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

BADGE: the same snowball as in the attached logo, facing the viewer, filling most of the badge: round packed snowball, red Santa hat with white fur trim tipped to the left, white over-ear gaming headset with a cyan light strip and a small boom microphone. It sits on a disc of deep navy (#141B3A). The rim of the disc is a thick ring, red (#E5423B) on its left half and green (#35B25E) on its right half, with a fine line of small gold dots just inside the ring. The hat and one ear cup may overlap the ring slightly.

It must read at 48 px: bold shapes, strong contrast, no fine detail. Nothing outside the badge: no shadow, no glow.
NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-3. 버튼 부품과 펠트 조각 (순서 9) `kit-1-buttons.png`

가로 3:2, 마젠타 바탕, 11개. 가운데를 늘려 쓰는 부품이라 가운데가 평평하고 모서리가 같아야 한다. 평소 상태만 받는다. 스티치는 맨 아랫줄의 띠를 코드에서 얹는다. 첨부: `s1-menu-a-felt.png`, `s2-hud-phone.png`.

```text
Generate one image: a sheet of blank UI button pieces for the game.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Eleven pieces in four rows, drawn perfectly front-on with no perspective and no rotation, axis-aligned, with at least 60 px of empty space between pieces and from the canvas edges.

STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours and corner radius. Do not copy their layout, text, icons or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.

PIECES:
Row 1, primary button, normal state, in two sizes: about 520x120 px and about 300x100 px.
Row 2, secondary button, normal state, in the same two sizes.
Row 3: one small round button 140 px across. Then one empty segmented-bar trough about 520x100 px in the unselected look and, drawn separately beside it, the selected-segment piece about 180x84 px that sits inside the trough.
Row 4: one straight strip of eight evenly spaced blanket stitches about 400x24 px, off-white thread only, nothing behind it. Then three flat square swatches of felt, each 200x200 px, with no edges and no stitches: cream (#F4EAD7), berry red (#C8232B), dark plum (#2A2233).

RULES FOR EVERY PIECE: Blank surface: no icon, no label, no symbol. Each piece is fully opaque and must stretch cleanly: identical corners, a border of constant thickness, and a middle area that is flat and even along its whole length (no highlight spots, no puffiness or shading that changes from left to right). Straight edges stay plain: no stitches, dots, frost, snow or icicles along them; decoration sits only at the corners or is added later. The style lock describes stitched edges and puffy felt; on these pieces leave the stitches off and keep the faces flat, because the stitches are added later in code. Surface texture, if any, is fine and uniform so it can be tiled. No shadow, glow or reflection outside the outline of a piece; if a piece needs depth, draw it as a solid darker lip inside its own outline.
NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-4. 패널 부품 (순서 10) `kit-2-panels.png`

가로 3:2, 마젠타 바탕, 10개. 첨부: `s1-menu-a-felt.png`, `s2-hud-phone.png`.

```text
Generate one image: a sheet of blank UI panel pieces for the game.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Ten pieces in three rows, drawn perfectly front-on with no perspective and no rotation, axis-aligned, with at least 60 px of empty space between pieces and from the canvas edges.

STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours and corner radius. Do not copy their layout, text, icons or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.

PIECES:
Row 1: one large panel about 560x360 px. One small card about 280x200 px. The same small card in its selected look, with the highlight border used for a chosen option.
Row 2: one wide blank ribbon plate about 620x130 px with shaped ends. One tab in the selected look and one tab in the unselected look, each about 230x90 px.
Row 3: one toast chip about 440x92 px with fully rounded ends. One tooltip body about 400x110 px with no tail and, drawn separately beside it, its pointer tail about 48x28 px. One small in-match chip of dark plum felt (#2A2233) about 300x72 px with fully rounded ends.

RULES FOR EVERY PIECE: Blank surface: no icon, no label, no symbol. Each piece is fully opaque and must stretch cleanly: identical corners, a border of constant thickness, and a middle area that is flat and even along its whole length (no highlight spots, no puffiness or shading that changes from left to right). Straight edges stay plain: no stitches, dots, frost, snow or icicles along them; decoration sits only at the corners or is added later. The style lock describes stitched edges and puffy felt; on these pieces leave the stitches off and keep the faces flat, because the stitches are added later in code. Surface texture, if any, is fine and uniform so it can be tiled. No shadow, glow or reflection outside the outline of a piece; if a piece needs depth, draw it as a solid darker lip inside its own outline.
NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-5. 조작 부품 (순서 19) `kit-3-controls.png`

가로 3:2, 마젠타 바탕, 11개. 슬라이더 손잡이, 키 모양, 뜨개 띠, 점수 판, 메달. 이름에 기능을 적지 않았다. "시계 상자"나 "순위 판"이라고 쓰면 숫자가 그려진다. 첨부: `s1-menu-a-felt.png`, `s2-hud-phone.png`.

```text
Generate one image: a sheet of small blank UI pieces for the game.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Eleven pieces in three rows, drawn perfectly front-on with no perspective and no rotation, axis-aligned, with at least 60 px of empty space between pieces and from the canvas edges.

STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours and corner radius. Do not copy their layout, text, icons or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
PANELS AND BUTTONS: Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a 1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer (#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.

PIECES:
Row 1: a round white pom-pom about 72 px across. A square raised cap about 96x96 px and a wide raised cap about 210x96 px, their tops completely blank. A flat strip of knitted ribbing about 400x40 px in berry red, the ribs vertical and evenly spaced, with open ends.
Row 2: a blank rounded plate in team red (#E5423B) about 170x120 px. A blank neutral dark plate about 240x120 px. A blank rounded plate in team green (#35B25E) about 170x120 px.
Row 3: a round blank medallion about 130 px across. Three round blank medallions about 100 px across: gold, silver and bronze, with no numerals and no stars.

RULES FOR EVERY PIECE: Blank surface: no icon, no label, no symbol. Each piece is fully opaque and must stretch cleanly: identical corners, a border of constant thickness, and a middle area that is flat and even along its whole length (no highlight spots, no puffiness or shading that changes from left to right). Straight edges stay plain: no stitches, dots, frost, snow or icicles along them; decoration sits only at the corners or is added later. The style lock describes stitched edges and puffy felt; on these pieces leave the stitches off and keep the faces flat, because the stitches are added later in code. Surface texture, if any, is fine and uniform so it can be tiled. No shadow, glow or reflection outside the outline of a piece; if a piece needs depth, draw it as a solid darker lip inside its own outline.
NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-6. 아이콘 1: 행동과 팀 (순서 7) `icons-1-actions.png`

가로 3:2, 마젠타 바탕, 12개. 폰 버튼에 바로 들어간다. 9번과 10번은 팀을 색 말고도 알아보게 하는 무늬다. 이 시트가 뒤의 아이콘 시트 전부의 기준이 된다. 첨부: `s1-menu-a-felt.png`, `s2-hud-phone.png`.

```text
Generate one image: icon sheet 1 of the game, actions, teams and health.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: our main-menu mock-up and our phone HUD mock-up, as the style reference. Match the icons in them: same weight, same fill, same colours. Do not copy their layout, text or scenery.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

ICONS, left to right, top row first:
1. Throw: a round plush hand with a white fur cuff at the lower left releasing a round snowball toward the upper right, three short curved speed lines behind the ball.
2. Scoop snow: two cupped plush hands with white fur cuffs seen from the front lifting a rounded heap of snow, two crumbs falling.
3. Snow wall: a low wall of rounded snow bricks, three bricks wide and two courses high, the courses offset like masonry.
4. Sled dash: a small wooden sled with curled runners seen from the side, pointing right, nose slightly up, three horizontal speed streaks behind it.
5. Jump: a fur-trimmed boot seen from the side lifting off a small puff of snow, a chunky upward arrow above it.
6. Put down the sack: a round tied gift sack with a chunky downward arrow beside it and a short ground line under it.
7. Scoreboard: three stacked horizontal bars, each with a small square at its left end, the top bar the longest.
8. Drag to aim: a fingertip touching a small circle, with a horizontal double-headed arrow above it.
9. Red team glyph: a bold six-arm snowflake with rounded arms, in one flat colour, white.
10. Green team glyph: a fir tree of three stacked tiers, in one flat colour, white.
11. Health: a plump rounded heart, solid team red (#E5423B).
12. Back: a chunky arrow pointing left with a short straight tail.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-7. 아이콘 2: 눈덩이와 경기 (순서 8) `icons-2-match.png`

가로 3:2, 마젠타 바탕, 12개. 첨부: 확정한 `icons-1-actions.png`.

```text
Generate one image: icon sheet 2 of the game, snowball types and match events.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same colours, same size inside the cell. Draw new icons; do not copy the ones in it.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

ICONS, left to right, top row first:
1. Plain snowball: a round hand-packed snowball with a slightly lumpy outline and two small shade patches.
2. Ice ball: a smooth pale-blue ball (#9FD8F5) with three flat facets and one bright glint, a short blue streak trailing to the left.
3. Giant snowball: a very large lumpy snowball that nearly fills its box, with a tiny normal snowball beside it at the lower right for scale and two crumbs falling off.
4. Glitter bomb: a gold ball (#F2C14E) covered in fine sparkle, with four small four-point stars around it.
5. Snow pile: a soft mound of snow sitting on a flat pale-blue glowing ring on the ground.
6. Stunned: three gold five-point stars spaced along a tilted oval orbit line.
7. Spawn shield: a rounded shield with a small four-point sparkle in its middle.
8. Respawn: a circular arrow, three quarters of a ring ending in an arrowhead, around a small Santa hat.
9. Timer: a round stopwatch with a top button and one hand pointing to the upper right.
10. Overtime: the same stopwatch with a small flame rising from its top.
11. Knock-out: a Santa hat flying off toward the upper right with two motion lines and one small star.
12. Knocked down: a Santa hat lying on a small snow mound with one spiral dizzy mark above it.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-8. 아이콘 3: 모드와 습격 (순서 11) `icons-3-modes.png`

가로 3:2, 마젠타 바탕, 12개. 1~6번은 메뉴의 모드 카드와 대전 설정의 모드 고르기에 그림으로 들어간다. 첨부: 확정한 `icons-1-actions.png`, `ref-8`, `ref-9`.

```text
Generate one image: icon sheet 3 of the game, game modes, menu entries and the raid mode.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same colours, same size inside the cell. Draw new icons; do not copy the ones in it. The other two attached images are the raid monster and its imps, for icons 9 and 11.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

ICONS, left to right, top row first:
1. Quick match, online: two snowballs flying at each other and meeting in a small burst, the left one with a red trail and the right one with a green trail, two small signal arcs above the burst.
2. Match against bots: a boxy toy-robot head with a short antenna and two round eyes, wearing a Santa hat.
3. Raid: two long curled horns rising behind a wrapped gift box.
4. Target challenge: a round red-and-white target with a snowball stuck in its centre.
5. Team deathmatch: a red plush hand and a green plush hand, each throwing a snowball, the two flight paths crossing in an X.
6. Sack capture: a round tied gift sack between two curved arrows that chase each other around it, one arrow red and one green.
7. Customise: a striped knit beanie with a pom-pom and one four-point sparkle beside it.
8. Leaderboard: a three-step podium with a small star above the middle step.
9. Wave of enemies: three small horned imp heads side by side as flat silhouettes, the middle one slightly larger, with wide bat-like ears as in the attached imp reference.
10. Gift: a wrapped gift box, red with a gold ribbon cross and a bow.
11. Boss: a front-facing head silhouette with two long curled ringed horns, pointed ears and two glowing eye slits, as in the attached monster reference.
12. Best player: a round medal with a five-point star in its centre, hanging from a short V-shaped ribbon.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-9. 아이콘 4: 자루와 과녁 (순서 14) `icons-4-sack.png`

가로 3:2, 마젠타 바탕, 12개. 지금은 글로만 나오는 자루 상태를 그림으로 바꾼다. 첨부: 확정한 `icons-1-actions.png`, `ref-5`.

```text
Generate one image: icon sheet 4 of the game, gift sack states, team bases and the target mode.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same colours, same size inside the cell. Draw new icons; do not copy the ones in it. The other attached image shows the gift sack in the game, three close-up crops side by side.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

The sack is the one in the attached reference: a round cloth sack with a rope-tied neck, two small gift boxes and a gold star poking out of the top. Icons 3 to 6 and 9 use the same sack in neutral cream cloth (#E9DFC8); the added marks show the state.

ICONS, left to right, top row first:
1. Red team sack: the sack in team red (#E5423B).
2. Green team sack: the same sack in team green (#35B25E).
3. Sack at base: the sack standing in the middle of a dashed ring drawn flat on the ground.
4. Sack stolen: the sack tilted forward with three speed streaks behind it and a small warning triangle above it.
5. Sack dropped: the sack lying on its side on a short ground line, one gift box fallen out beside it.
6. Sack returned: the sack upright with a curved arrow looping back around it.
7. Red base: a dashed ring on the ground with a small red pennant on a pole standing in it, a white snowflake on the pennant.
8. Green base: the same with a green pennant carrying a white fir tree.
9. Point scored: the sack with a gold five-point star bursting above it and a chunky upward arrow.
10. Target: a round target of red and white rings with a red centre, on a short wooden post.
11. Gold target: a smaller round target of gold and white rings with one four-point sparkle.
12. Combo: three snowballs in a row joined by one curved motion line, growing in size from left to right.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-10. 아이콘 5: 메뉴와 보상 (순서 20) `icons-5-common.png`

가로 3:2, 마젠타 바탕, 12개. 12번은 폰을 세로로 들었을 때 띄우는 안내용이다. 첨부: 확정한 `icons-1-actions.png`.

```text
Generate one image: icon sheet 5 of the game, menu entries, cosmetics and rewards.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same colours, same size inside the cell. Draw new icons; do not copy the ones in it.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

ICONS, left to right, top row first:
1. Settings: a gear with eight rounded teeth and a round hole.
2. Done: a thick check mark inside a solid disc.
3. Locked: a closed padlock with a keyhole.
4. Newly unlocked: an open padlock with a four-point sparkle.
5. Level up: a chunky upward arrow with a five-point star at its tip and two short rays.
6. Daily mission: a tear-off calendar page with a five-point star on it.
7. Hats: a Santa hat with white fur trim and a pom-pom.
8. Sweaters: a knit sweater seen from the front with a zigzag band across the chest.
9. Scarves: a knitted scarf wrapped once, with one hanging end and a fringe.
10. Play again: a circular arrow, almost a full ring, ending in an arrowhead.
11. Leave: an open door frame with a chunky arrow pointing out of it to the right.
12. Turn the phone: a phone outline standing upright with a curved arrow sweeping to the same phone lying in landscape.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-11. 아이콘 6: 설정과 연결 (순서 21) `icons-6-settings.png`

가로 3:2, 마젠타 바탕, 12개. 첨부: 확정한 `icons-1-actions.png`.

```text
Generate one image: icon sheet 6 of the game, settings, input devices and network status.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to 32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style lock. Each icon must stay readable at 32 px: one bold silhouette, few details.

ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same colours, same size inside the cell. Draw new icons; do not copy the ones in it.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

ICONS, left to right, top row first:
1. Sensitivity: a computer mouse seen from above with a horizontal double-headed arrow under it.
2. Sound effects: a speaker cone with two curved sound waves.
3. Music: two joined eighth notes.
4. Invert vertical aim: a vertical double-headed arrow with a small curved swap arrow beside it.
5. Graphics quality: a monitor screen with a four-point sparkle in its centre.
6. Left mouse button: a mouse seen from above with its left button filled solid.
7. Right mouse button: the same mouse with its right button filled solid.
8. Gamepad: a simple two-grip game controller seen from the front with a cross pad and two round buttons.
9. Players online: two head-and-shoulder silhouettes wearing Santa hats with two signal arcs above them.
10. Room host: a small crown with three points and round tips.
11. Checking connection: a dot with three signal arcs above it, the outer two arcs drawn as dashed lines.
12. Offline: a dot with three signal arcs above it and a thick diagonal slash through them.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-12. 팀 엠블럼 (순서 13) `team-emblems.png`

가로 3:2, 마젠타 바탕. 한 장에 둘을 나란히 그려 짝을 맞춘다. 게임 속 깃발과 같은 무늬다: 빨강은 눈꽃, 초록은 전나무와 별. 결과 표와 팀 소개에 쓴다. 첨부: 확정한 `logo-emblem.png`.

```text
Generate one image: the two team emblems of the game, side by side.

CANVAS: 1536x1024, a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork. Two round emblems of identical size, each about 560 px across, one centred in the left half and one centred in the right half, with empty space between them.

ATTACHED: the game emblem. Match its drawing weight, its rim and its gold dots.

STYLE LOCK, direction A, felt toy.
BASE: Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum #2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy plastic.
ICONS: Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that shows as an even outline. No gloss, no gradients.

LEFT, red team: a disc in team red (#E5423B) carrying a white six-arm snowflake with chunky rounded arms. A ring of small evenly spaced gold dots runs just inside the rim.
RIGHT, green team: a disc in team green (#35B25E) carrying a white fir tree of three stacked tiers with a small gold five-point star on its top. The same ring of gold dots inside the rim.
Both emblems share the same rim thickness, dot size and drawing weight. They must read at 32 px: bold shapes, no fine detail. No shadow or glow outside the discs.
NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-13. 표지 16:9 (순서 16) `cover-16x9.png`

16:9, 불투명. 글자 없이 받고 로고는 엔지니어가 `logo-full.png`을 얹는다. 로고를 그림에 다시 그리게 하면 로고가 두 벌이 되고 한글이 또 틀린다. 첨부: `ref-1`, `ref-2`, `ref-5`.

```text
Generate one image: the cover art for the game's listing page.

CANVAS: a 16:9 landscape image. If the image cannot be 16:9, make it 3:2 and keep all faces and hands out of the top and bottom eighth, which will be cut off. Keep all faces and hands away from the outer 5% on the left and right.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

COMPOSITION: the two teams meet head-on. From the left the red team, from the right the green team, exactly three Santas each. The two leaders are large in the lower foreground, facing each other in mid-throw, leaning in, with snowballs crossing between them and one bursting into powder at the centre. Behind the red leader a red Santa carries the green gift sack on his back, as in the attached sack reference. In the centre background, small and low, the great tree; strings of lights and the teal aurora above it.

LOGO SPACE: the upper centre, about 60% of the width and 30% of the height, stays calm and dark (sky, aurora and soft lights only) so the logo can be placed there later. No lettering anywhere.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-14. 표지 정사각 (순서 17) `cover-square.png`

정사각, 불투명. 첨부: 확정한 `cover-16x9.png`, `ref-1`.

```text
Generate one image: the square cover art for the game's listing page, a tighter version of the attached cover.

CANVAS: 1024x1024, square. Keep all faces away from the outer 6% on every side.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

COMPOSITION: only the two leaders from the attached cover, cropped at the waist, face to face in the lower two thirds: the red Santa on the left and the green Santa on the right, each with a snowball raised, one snowball bursting into powder between their noses. Behind them the great Christmas tree and strings of lights, softly out of focus.

LOGO SPACE: the upper third stays calm and dark (sky and soft lights only) so the logo can be placed there later. No lettering anywhere.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### 3-15. 불러오는 중 배경 (순서 23) `bg-loading.png`

가로 3:2, 불투명. 가운데에 로고와 "불러오는 중"이 얹힌다. 첨부: `ref-6`.

```text
Generate one image: the background for the loading screen of the game.

CANVAS: 1536x1024. No characters, no UI, no logo.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

COMPOSITION: a calm night sky, deep navy from #0F1A3C at the top to #141B3A lower down, with one ribbon of teal aurora across the upper third and slow, sparse falling snow. Along the bottom quarter, the dark silhouette of village rooftops with a few warm yellow windows, and the great Christmas tree with its glowing star, as in the attached reference, standing slightly right of centre. The middle of the image, about half the width and 40% of the height, is nearly flat and empty: the logo and one line of text sit there. Low contrast overall, no bright spots except the star and the windows.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

## 선택. 목록 페이지와 홍보용 그림

한도가 남을 때만 뽑는다. UI에는 필요 없다. 메뉴의 모드 카드와 대전 설정은 아이콘(3-8)을 쓰고, 메뉴 배경은 게임의 실시간 3D 장면이다. 체크리스트 합계에 넣지 않았다.

### S-1. 모드 그림 한 장에 넷 `card-modes-sheet.png`

가로 3:2, 불투명, 1회. 모드 그림이 필요하면 먼저 이 한 장으로 받는다. 첨부: `ref-1`, `ref-2`, `ref-8`, `ref-9`.

```text
Generate one image: four mode illustrations for the game on one sheet.

CANVAS: 1536x1024, divided into a 2-by-2 grid of four equal pictures separated by a straight 16 px gutter of flat #0B1024. No text, no UI, no logo, no frames. In each picture the main subject stays inside the central 60%.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

PICTURES:
Top-left, quick match: three red Santas charging from the left and three green Santas from the right, the two front runners large in the centre and in mid-throw, snowballs crossing between them, the great tree small in the centre background.
Top-right, match against bots: a red Santa in the left foreground kneeling behind a snow-brick wall packing a snowball; across the square two green Santas, each with a large brass wind-up key in its back.
Bottom-left, raid: a huge horned beast with dark shaggy fur, curled horns, glowing yellow eyes, chains and a glowing wicker basket on its back looms over the rooftops, as in the attached monster reference; three red Santas guard a pile of gifts under the great tree; two small horned imps run off with a gift box. Spooky but toy-like.
Bottom-right, target challenge: a red Santa in the left foreground has just thrown a snowball at round red-and-white targets on wooden posts at three distances; one small gold target glints further back.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-2. 모드 그림: 빠른 대전 `card-mode-quick.png`

가로 3:2, 불투명. S-2부터 S-5는 한 장씩 크게 받을 때 쓴다. 왼쪽 아래는 글자가 얹히는 자리라 어둡고 단순해야 한다. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the illustration for the "quick match" mode of the game.

CANVAS: 1536x1024. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 60% of the image so it can be cropped to 16:9 or to a square. The lower-left third is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: a three-against-three clash in the middle of the square, exactly three red and three green Santas. The two front runners, one red and one green, are large in the centre foreground, each in mid-throw and leaning toward the other; the red one stands just left of the centre line. Their team-mates follow behind them, smaller: two red on the left further back, two green on the right. Four snowballs cross in the air between the teams and one bursts into powder. The cyan light strips on all headsets glow clearly. The great tree stands small in the centre background.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-3. 모드 그림: 봇 대전 `card-mode-bot.png`

가로 3:2, 불투명. 상대 등에 태엽을 달아 봇임을 보여 준다. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the illustration for the "match against bots" mode of the game.

CANVAS: 1536x1024. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 60% of the image so it can be cropped to 16:9 or to a square. The lower-left third is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: a practice match. One red Santa right of centre in the foreground, seen from behind at a three-quarter angle, kneels behind a low snow-brick wall and packs a snowball with both hands. Across the square two green Santas walk toward him; each has a large brass wind-up key turning in the middle of its back, like a clockwork toy. A street lamp lights the wall warmly.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-4. 모드 그림: 크람푸스 습격 `card-mode-raid.png`

가로 3:2, 불투명. 무섭되 장난감 같아야 한다. 첨부: `ref-1`, `ref-2`, `ref-8`, `ref-9`.

```text
Generate one image: the illustration for the "raid" co-op mode of the game.

CANVAS: 1536x1024. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 60% of the image so it can be cropped to 16:9 or to a square. The lower-left third is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: the monster attacks the village. In the background, towering over the rooftops at the upper right, a huge horned beast leans in, exactly as in the attached monster reference: dark brown shaggy fur, two long curled ringed horns, glowing yellow eyes, a long red tongue, iron chains across the chest and wrists, a bundle of birch twigs in one fist, and a wicker basket on its back that glows warm from the gifts inside. In the centre foreground a pile of wrapped gifts lies under the great tree, guarded by three red Santas seen from behind and from the side, the middle one with a snowball ready. Two small imps run off to the left: round, dark-furred, tiny horns, bat ears, yellow eyes, as in the attached imp reference; one carries a blue gift box with a gold ribbon. Spooky but toy-like: no blood, no realistic gore, soft plush shapes.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-5. 모드 그림: 사격 도전 `card-mode-target.png`

가로 3:2, 불투명. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the illustration for the "target challenge" mode of the game.

CANVAS: 1536x1024. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 60% of the image so it can be cropped to 16:9 or to a square. The lower-left third is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: target practice on a small snowy range at the edge of the square. A red Santa left of centre in the foreground, seen from the side, has just thrown: arm stretched forward, a snowball flying to the right with a short trail. On the right, at three distances, round targets of red and white rings stand on wooden posts; the nearest one has a fresh snow splat on its centre. One small gold target glints further back. A rope of lanterns hangs above the range.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-6. 규칙 그림: 선물 쟁탈 `card-rule-sack.png`

정사각, 불투명. 첨부: `ref-1`, `ref-2`, `ref-5`.

```text
Generate one image: the illustration for the "sack capture" rule of the game.

CANVAS: 1024x1024, square. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 70% of the image. The bottom fifth is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: a red Santa sprints from right to left with the green team's gift sack on his back: a round green cloth sack with a rope-tied neck, gift boxes and a gold star poking out, as in the attached sack reference. One more stride takes him into his base: a dashed red ring on the snow with a soft column of red light rising from it. Behind him a green Santa chases with a snowball raised. Snow sprays from the runner's boots.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-7. 규칙 그림: 팀 데스매치 `card-rule-tdm.png`

정사각, 불투명. 자루가 없는 규칙이라 그림에도 자루가 없어야 한다. 첨부: `ref-1`, `ref-2`.

```text
Generate one image: the illustration for the "team deathmatch" rule of the game.

CANVAS: 1024x1024, square. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays inside the central 70% of the image. The bottom fifth is darker and simpler than the rest: a title is placed there as live text.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.
CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears red, the green team dark green.

SCENE: a close snowball brawl. There are no gift sacks anywhere in the picture. In the centre a red Santa and a green Santa throw at each other at short range across a half-broken wall of snow bricks. A snowball bursts on the green Santa's chest in a cloud of powder and he tips backward off his feet, arms out. A second red Santa and a second green Santa throw from behind them. Loose snow bricks tumble from the wall.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

### S-8. 타이틀 배경 `bg-title.png`

가로 3:2, 불투명. 메뉴 뒤에 실시간 3D 장면을 쓰면 건너뛴다. 느린 기기에서 정지 그림으로 바꿔 줄 때만 필요하다. 그린 배경 위에 3D 캐릭터를 세우면 빛이 어긋나므로 캐릭터 자리는 비워 두지 않았다. 첨부: `ref-2`, `ref-6`.

```text
Generate one image: a still background for the title screen of the game.

CANVAS: 1536x1024. No characters, no UI, no logo. Wide phones crop the top and bottom, so everything important stays inside the central band, about 70% of the height.

ART LOCK: Soft 3D toy renders like the game itself, with warm rim light. Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI screen: no panels, buttons, frames, stitched or frosted borders.

WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue light with warm gold pools.

COMPOSITION, camera at chest height with a slight wide angle:
- Left 40% of the image: quiet and dark. Soft-focus house fronts and sky, low contrast, no bright lights and no strong shapes. Menus sit here.
- Right of centre: the great Christmas tree with its glowing star, strings of lights fanning out across the sky, the teal aurora above the rooftops. A street lamp throws a warm pool of light on trampled snow in the foreground.
- Light snow falling. A few snow-brick walls and one wrapped gift at the far edges only.

NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature.
```

## 체크리스트

위에서부터 차례로 만든다. 횟수는 다시 뽑기를 넣은 예상치다.
투명 열이 "마젠타"인 것은 고른 마젠타 바탕으로 받는다.

### 1순위. 여기까지 하면 대전 화면과 메뉴의 뼈대를 만들 수 있다: 방향, 대전 화면 기준, 로고, 핵심 아이콘, 부품

| 순서 | 번호 | 파일 | 내용 | 비율 | 투명 | 예상 횟수 |
|---|---|---|---|---|---|---|
| 1 | 1-A | `s1-menu-a-felt.png` | 메뉴 목업, 방향 A 펠트 토이 | 16:9 | 아니오 | 1 |
| 2 | 1-B | `s1-menu-b-clean.png` | 메뉴 목업, 방향 B 클린 대전 | 16:9 | 아니오 | 1 |
| 3 | 1-C | `s1-menu-c-frost.png` | 메뉴 목업, 방향 C 서리 유리 | 16:9 | 아니오 | 1 |
| 4 | 2-1 | `s2-hud-phone.png` | 폰 대전 화면 목업, 선물 쟁탈 (스타일 기준) | 가로 2:1 | 아니오 | 2 |
| 5 | 3-1 | `logo-full.png` | 로고, 글자 포함. 투명 판정 | 가로 3:2 | 마젠타 | 3 |
| 6 | 3-2 | `logo-emblem.png` | 엠블럼, 글자 없음. 앱 아이콘 | 정사각 | 마젠타 | 1 |
| 7 | 3-6 | `icons-1-actions.png` | 아이콘 12개: 행동, 팀, 체력 | 가로 3:2 | 마젠타 | 2 |
| 8 | 3-7 | `icons-2-match.png` | 아이콘 12개: 눈덩이, 경기 | 가로 3:2 | 마젠타 | 2 |
| 9 | 3-3 | `kit-1-buttons.png` | 버튼 부품과 펠트 조각 11개 | 가로 3:2 | 마젠타 | 2 |
| 10 | 3-4 | `kit-2-panels.png` | 패널 부품 10개 | 가로 3:2 | 마젠타 | 2 |

소계 17회, 누적 17회.

### 2순위. 메뉴와 결과 화면, 자루 아이콘, 표지

| 순서 | 번호 | 파일 | 내용 | 비율 | 투명 | 예상 횟수 |
|---|---|---|---|---|---|---|
| 11 | 3-8 | `icons-3-modes.png` | 아이콘 12개: 모드, 메뉴, 습격 | 가로 3:2 | 마젠타 | 2 |
| 12 | 2-3 | `s2-result.png` | 결과 화면 목업 (스타일 기준) | 16:9 | 아니오 | 1 |
| 13 | 3-12 | `team-emblems.png` | 팀 엠블럼 둘 | 가로 3:2 | 마젠타 | 1 |
| 14 | 3-9 | `icons-4-sack.png` | 아이콘 12개: 자루, 진영, 과녁 | 가로 3:2 | 마젠타 | 2 |
| 15 | 2-2 | `s2-hud-pc.png` | PC 대전 화면 목업, 팀 데스매치 (스타일 기준) | 16:9 | 아니오 | 1 |
| 16 | 3-13 | `cover-16x9.png` | 목록 표지 16:9, 글자 없음 | 16:9 | 아니오 | 1 |
| 17 | 3-14 | `cover-square.png` | 목록 표지 정사각, 글자 없음 | 정사각 | 아니오 | 1 |
| 18 | 2-4 | `s2-setup.png` | 대전 설정 목업 (스타일 기준) | 16:9 | 아니오 | 1 |

소계 10회, 누적 27회.

### 3순위. 나머지 화면과 마무리

| 순서 | 번호 | 파일 | 내용 | 비율 | 투명 | 예상 횟수 |
|---|---|---|---|---|---|---|
| 19 | 3-5 | `kit-3-controls.png` | 조작 부품 11개 | 가로 3:2 | 마젠타 | 2 |
| 20 | 3-10 | `icons-5-common.png` | 아이콘 12개: 메뉴, 꾸미기, 보상 | 가로 3:2 | 마젠타 | 1 |
| 21 | 3-11 | `icons-6-settings.png` | 아이콘 12개: 설정, 입력, 연결 | 가로 3:2 | 마젠타 | 1 |
| 22 | 2-5 | `s2-style.png` | 꾸미기 목업 (스타일 기준) | 16:9 | 아니오 | 1 |
| 23 | 3-15 | `bg-loading.png` | 불러오는 중 배경 | 가로 3:2 | 아니오 | 1 |

소계 6회, 누적 33회.

합계: 파일 23개, 약 33회.

### 선택 (합계에 넣지 않음)

| 번호 | 파일 | 내용 | 비율 | 횟수 |
|---|---|---|---|---|
| S-1 | `card-modes-sheet.png` | 모드 그림 넷을 한 장에 | 가로 3:2 | 1 |
| S-2 | `card-mode-quick.png` | 모드 그림: 빠른 대전 | 가로 3:2 | 1 |
| S-3 | `card-mode-bot.png` | 모드 그림: 봇 대전 | 가로 3:2 | 1 |
| S-4 | `card-mode-raid.png` | 모드 그림: 크람푸스 습격 | 가로 3:2 | 1 |
| S-5 | `card-mode-target.png` | 모드 그림: 사격 도전 | 가로 3:2 | 1 |
| S-6 | `card-rule-sack.png` | 규칙 그림: 선물 쟁탈 | 정사각 | 1 |
| S-7 | `card-rule-tdm.png` | 규칙 그림: 팀 데스매치 | 정사각 | 1 |
| S-8 | `bg-title.png` | 타이틀 정지 배경 | 가로 3:2 | 1 |

혼합 방향을 고르면 `s1-menu-final.png` 1회가 순서 3 뒤에 더해진다. 방향을 못 골라 2-1을 두 방향으로 뽑으면 1회가 더해진다.

## 정할 것

1. 방향: A, B, C 또는 혼합. STEP 1 석 장을 보고 정한다.
2. 엠블럼: 산타 모자와 헤드셋을 쓴 눈덩이를 게임의 얼굴로 잡았다. 로고, 앱 아이콘, 불러오는 중 표시에 같이 쓴다. 다른 상징을 원하면 3-1의 EMBLEM 문단과 3-2의 BADGE 문단을 바꾼다.
3. 팀 표시: 색만으로는 빨강과 초록이 안 갈리는 사람이 있어 빨강에 눈꽃, 초록에 전나무 무늬를 붙였다. 점수 상자, 이름표, 피드, 결과 표에 들어간다. 내 팀 점수 상자에는 흰 밑줄. 지금 빌드에는 없다.
4. 목업이 지금 빌드와 다른 곳. 그대로 만들지 정한다.
   - 메뉴: 왼쪽 세로 목록 대신 모드 카드 2x2, 레벨은 오른쪽 위, 오늘의 임무는 오른쪽 아래.
   - 폰: 일시정지 버튼과 점수판 버튼 추가. 터치 버튼은 글자 대신 아이콘이고, 아이콘 아래 작은 이름표를 둘지는 정해야 한다(힌트 문구가 "모으기 버튼"처럼 이름으로 부른다). 돌진은 버튼 위 원형 쿨다운, 눈벽은 버튼 귀퉁이 숫자. 내려놓기 버튼은 자루를 들었을 때만 나온다.
   - PC: 오른쪽 아래 키 안내 한 줄 대신 키가 붙은 행동 칸 다섯 개와 Tab.
   - 체력: 네모 칸 대신 하트.
   - 자루 상태: 글자만 있던 칩에 자루 아이콘. 빼앗김 경고는 팀 빨강 대신 호박색과 경고 세모.
   - 꾸미기: 캐릭터 미리보기, 아이템 그림, 잠긴 항목에 "잠김" 대신 열리는 레벨.
   - 대전 설정: 모드와 맵을 글자 버튼 대신 그림 카드로.
   - 결과: 레벨 달성, 새로 열림, 임무 완료를 한 줄 글 대신 칩 세 개로.
5. 문구는 지금 빌드에서 가져왔다: 부제 "3대3 눈싸움. 팀 데스매치와 선물 쟁탈.", 빠른 대전 "온라인 팀 데스매치, 빈자리는 봇", 봇 대전 "혼자, 모드와 맵 선택", 줄 이름 "모드", "먼저 50번 쓰러뜨리는 팀이 이겨요 · 6분", 시계 아래 "목표 50". 팀 데스매치의 목표 점수와 시간은 코드에서 아직 바뀌고 있다. 넘기기 직전에 `index.html`, `src/main.ts`, `src/sim/rules.ts`와 한 번 더 맞춘다. 목업의 글자는 조금 달라도 다시 뽑지 않는다.
6. 표지의 로고: 글자 없이 받아 로고를 얹기(기본) 또는 그림에 같이 굽기. 굽는 쪽은 로고가 두 벌이 되고 한글이 틀릴 수 있다.
7. 홍보용 그림(선택 S-1~S-8): 뽑을지, 뽑는다면 한 장에 넷(1회)인지 따로 넉 장(4회)인지. 봇 대전 그림은 상대 등에 태엽을 달았다. 게임 속 봇에는 태엽이 없으니 싫으면 그 문장을 지운다.
8. 꾸미기 아이템과 맵 썸네일: 게임 화면을 찍어 쓰기(기본, 생성 0회) 또는 그림으로 새로 뽑기. 뽑으려면 프롬프트를 추가해야 한다.
9. 폰을 세로로 들었을 때의 안내 화면: 지금 빌드에 없다. 넣는다면 아이콘은 3-10의 12번이다.
