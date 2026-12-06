#!/usr/bin/env python3
"""Builds docs/ui-image-prompts.md and its direction-filled copies from template.md.

    python3 docs/ui-prompts-src/build.py
        ui-image-prompts.md              the neutral document (STEP 1 is complete, lock slots are named)
        ui-image-prompts-A.md, -B, -C    one per direction, style lock filled in, transparent backgrounds
        ui-image-prompts-A-magenta.md .. the same with flat magenta instead of transparency

    python3 docs/ui-prompts-src/build.py --mix docs/ui-src/style-lock.txt --base A
        also writes ui-image-prompts-M.md and -M-magenta.md from a seven-line style lock
        (BASE, PANELS AND BUTTONS, IN-MATCH HUD, TYPE, ICONS, LOGO, ILLUSTRATION); --base says whose
        parts list and checklist to use

Edit template.md or the constants below, never the generated files.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'

# from src/sim/rules.ts (RULES.tdm) and the setup screen in src/main.ts; check again before handing the pack over
TDM_GOAL = '50'
TDM_TIME = '6분'

WORLD = (
    'WORLD (as in the attached arena screenshot): a stylised 3D Christmas village square at night. A tall '
    'decorated tree with a glowing star stands in the middle, strings of small lights fan out from it to '
    'snow-covered roofs, a teal aurora crosses a deep navy sky (#141B3A), house windows glow warm yellow, '
    'low walls of rounded snow bricks give cover, snow falls slowly. Simple chunky shapes, cool blue '
    'light with warm gold pools.'
)

CHARS = (
    'CHARACTERS (exactly as in the attached character reference): plush toy Santas, short and round, about two '
    'and a half heads tall, covered in soft short fur. Fluffy white beard and eyebrows, big round glossy '
    'black eyes, a round pink nose, pink cheeks. Fuzzy suit and floppy hat with thick white fur trim, bare '
    'pink plush hands below white fur cuffs, a black belt with a square gold buckle, dark brown boots, and a '
    'white over-ear gaming headset with a cyan light strip and a thin boom microphone. The red team wears '
    'red, the green team dark green.'
)

TEXTRULE = (
    "TEXT: draw each string given in quotes exactly as written, character for character, in the type described "
    "in the style lock, with clean edges. Do not translate, shorten or add words. Numbers appear only where "
    "listed. No other text, no placeholder text, no emojis, no watermark."
)

NOTEXT = "NO TEXT: no letters, numbers or writing of any kind. No emojis, no watermark, no signature."

MOCK16 = (
    "CANVAS: a 16:9 landscape image. The whole image is the game screen, shown flat as a direct screenshot: no "
    "device frame, no perspective, no hands, no bars or borders. If the image cannot be 16:9, keep the screen "
    "16:9 across the full width, centred vertically, and fill the strips above and below it with plain flat "
    "#0B1024."
)

MOCKPHONE = (
    "CANVAS: a wide landscape image. The game screen is a phone screen in landscape, about 2:1, shown flat as a "
    "direct screenshot: no device frame, no notch, no perspective, no hands. It spans the full width of the "
    "image, centred vertically. If the image is taller than the screen, fill the strips above and below it "
    "with plain flat #0B1024."
)

REFMENU = (
    "STYLE REFERENCE (attached): our main-menu mock-up. Match its materials, colours, corner radius, type and "
    "icon treatment. Do not copy its layout, text or scenery."
)

REFMENUHUD = (
    "STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours, "
    "corner radius, type and icon treatment. Do not copy their layout, text or scenery."
)

REFKIT = (
    "STYLE REFERENCE (attached): our main-menu mock-up and our phone HUD mock-up. Match their materials, colours "
    "and corner radius. Do not copy their layout, text, icons or scenery."
)

KITRULES = (
    "RULES FOR EVERY PIECE: Blank surface: no icon, no label, no symbol. Each piece is fully opaque and must "
    "stretch cleanly: identical corners, a border of constant thickness, and a middle area that is flat and even "
    "along its whole length (no highlight spots, no puffiness or shading that changes from left to right). "
    "Straight edges stay plain: no stitches, dots, frost, snow or icicles along them; decoration sits only at the "
    "corners or is added later. The style lock describes stitched edges and puffy felt; on these pieces leave the "
    "stitches off and keep the faces flat, because the stitches are added later in code. Surface texture, if any, "
    "is fine and uniform so it can be tiled. No shadow, glow or reflection outside the outline of a piece; if a "
    "piece needs depth, draw it as a solid darker lip inside its own outline."
)

ICONSHEET = (
    "CANVAS: 1536x1024, @@BG@@. Twelve icons on a strict grid of 4 columns and 3 rows, in equal cells of 384x341 "
    "px. One icon per cell, centred, each fitting inside a 230x230 px box, so clear empty space separates all "
    "icons. No plates, circles, frames or shadows behind the icons. All twelve use the icon treatment of the "
    "style lock with the same weight, the same front-on view and the same light from the upper left. Outlines, "
    "where the style lock has them, are drawn for this size, about 12 px thick, so they survive scaling down to "
    "32 px. Where an icon description names a colour, that colour wins over the default icon fill of the style "
    "lock. Each icon must stay readable at 32 px: one bold silhouette, few details."
)

ICONMATCH = (
    "ATTACHED: icon sheet 1, already approved. Match it exactly: same outline weight, same fill treatment, same "
    "colours, same size inside the cell. Draw new icons; do not copy the ones in it."
)

SPELL = (
    "Spelling by parts: 눈 is ㄴ over ㅜ over ㄴ; 싸 is ㅆ beside ㅏ; 움 is ㅇ over ㅜ over ㅁ; 전 is ㅈ beside ㅓ "
    "over ㄴ; 쟁 is ㅈ beside ㅐ over ㅇ. Every stroke stays visible; snow and decoration never cover or replace "
    "a stroke."
)

CARDHEAD = (
    "CANVAS: 1536x1024. A full-bleed picture: no text, no UI, no logo, no border or frame. The main subject stays "
    "inside the central 60% of the image so it can be cropped to 16:9 or to a square. The lower-left third is "
    "darker and simpler than the rest: a title is placed there as live text."
)

CARDHEADSQ = (
    "CANVAS: 1024x1024, square. A full-bleed picture: no text, no UI, no logo, no border or frame. The main "
    "subject stays inside the central 70% of the image. The bottom fifth is darker and simpler than the rest: a "
    "title is placed there as live text."
)

BG_ALPHA = 'fully transparent background (PNG with a real alpha channel)'
BG_KEY = (
    'a perfectly flat, uniform pure magenta (#FF00FF) background that is removed later in code: no gradient, no '
    'texture, no vignette, no shadow or glow falling on it, and no magenta or hot pink anywhere in the artwork'
)

PARTS = ['BASE', 'PANELS AND BUTTONS', 'IN-MATCH HUD', 'TYPE', 'ICONS', 'LOGO', 'ILLUSTRATION']
# which lines of the style lock a prompt gets. Panel text in an icon prompt puts a plate behind the icons;
# type text in a no-text prompt invites lettering.
SETS = {
    'MENU': ['BASE', 'PANELS AND BUTTONS', 'TYPE', 'ICONS', 'LOGO', 'ILLUSTRATION'],
    'HUD': ['BASE', 'IN-MATCH HUD', 'TYPE', 'ICONS', 'ILLUSTRATION'],
    'SCREEN': ['BASE', 'PANELS AND BUTTONS', 'TYPE', 'ICONS', 'ILLUSTRATION'],
    'KIT': ['BASE', 'PANELS AND BUTTONS'],
    'ICON': ['BASE', 'ICONS'],
    'LOGO': ['BASE', 'LOGO'],
    'BASE': ['BASE'],
    'ALL': PARTS,
}

LOCKS = {
    'A': {
        'HEAD': 'STYLE LOCK, direction A, felt toy.',
        'BASE': 'Every UI piece looks hand-made from wool felt and knit, like the accessories of a plush toy, '
                'seen front-on under soft warm light. Team colours are fixed: red #E5423B, green #35B25E. Other '
                'colours: cream #F4EAD7, darker felt #D8C6A6, berry red #C8232B, pine green #1F7A4A, dark plum '
                '#2A2233, and gold thread or brass #E2B24A for rewards only. Avoid glass, chrome, neon and glossy '
                'plastic.',
        'PANELS AND BUTTONS': 'Panels are thick cream felt (#F4EAD7) with large rounded corners (about 28 px on a '
                '1080p screen), even off-white blanket stitches 10 px inside the edge, and a darker felt layer '
                '(#D8C6A6) showing as a 5 px lip along the bottom instead of a drop shadow. Buttons are puffy '
                'felt pills: primary is berry red (#C8232B) with cream stitching; secondary is cream with a '
                'pine-green (#1F7A4A) stitched outline; pressed looks pushed in and 10% darker; disabled is '
                'grey-beige felt (#BDB3A3). Progress fills are knitted ribbing, slider knobs are white pom-poms.',
        'IN-MATCH HUD': 'Nothing cream and nothing large. Chips, name tags and touch buttons are small patches of '
                'dark plum felt (#2A2233) at about 85% opacity with cream stitching and cream text; touch buttons '
                'are round discs of the same felt. Cream felt is for menus only.',
        'TYPE': 'Heavy rounded sans-serif: dark plum (#2A2233) on cream, cream on red, green and plum.',
        'ICONS': 'Felt applique: chunky flat cut-outs in two or three felt colours on a dark plum backing that '
                'shows as an even outline. No gloss, no gradients.',
        'LOGO': 'Fat rounded letters of layered felt, cream faces on a red underlay, stitched edges, a cap of '
                'white fleece snow on top. The letters sit on a slightly bouncing baseline and the line tilts up '
                'about 3 degrees to the right.',
        'ILLUSTRATION': 'Soft 3D toy renders like the game itself, with warm rim light.',
    },
    'B': {
        'HEAD': 'STYLE LOCK, direction B, clean competitive.',
        'BASE': 'A crisp, flat match UI that stays out of the way of the game. Its one accent is borrowed from '
                'the characters: the white headset and its cyan light. Team colours are fixed: red #E5423B, green '
                '#35B25E; they appear only on team elements. Other colours: deep navy #0E1430, snow white '
                '#F3F6FB, secondary text #9AA6C4, headset cyan #7DEEFF for structure, focus and progress, gold '
                '#F2C14E only for rewards and full charge. No texture, no bevel, no glow. Avoid felt, wood, frost '
                'textures and ornate frames.',
        'PANELS AND BUTTONS': 'Panels are deep navy (#0E1430) at about 80% opacity over the softly blurred scene, '
                'with a 1 px inner hairline of white at 12% opacity and one small corner radius everywhere (10 px '
                'on a 1080p screen). The cyan light strip (#7DEEFF) gives structure: a 4 px bar on the left edge '
                'of headers, selected rows and cards. A fine dotted gold line under headers, like a string of '
                'lights, is the only Christmas detail. Buttons: primary is solid snow white (#F3F6FB) with a navy '
                'label and a cyan light strip along its bottom edge, a rounded plate like the ear cup of the '
                'headset; secondary is see-through with a 1.5 px outline of white at 40%; a selected segment or '
                'tab is navy with the cyan strip under it and white text; pressed is 12% darker; disabled is 35% '
                'opacity.',
        'IN-MATCH HUD': 'The same navy at about 60% opacity with the hairline only. Touch buttons are navy discs '
                'with a white outline at 40%.',
        'TYPE': 'Heavy geometric sans-serif set tight, snow white, secondary text #9AA6C4; numerals condensed and '
                'evenly spaced, scores very large.',
        'ICONS': 'Solid white glyphs of one uniform weight with slightly rounded corners. No outlines, no '
                'gradients; a second colour only where an icon names one.',
        'LOGO': 'Bold condensed white letters with clean angled cuts on a level baseline, a cyan light strip '
                'under the line, one red and one green slash behind the letters, a thin cap of snow on top.',
        'ILLUSTRATION': 'Clean stylised 3D renders of the plush Santas with strong rim light against dark navy.',
    },
    'C': {
        'HEAD': 'STYLE LOCK, direction C, frost and ice.',
        'BASE': 'The UI looks like panes of frosted window glass on a cold night with warm light behind them. '
                'Team colours are fixed: red #E5423B, green #35B25E. Other colours: night blue #0F1A3C, dark navy '
                '#14224A, glacier blue #7FC4F0, ice white #F2F8FF, window amber #F6B545 to orange-red #E8623A. '
                'Avoid felt, flat black panels and hard neon.',
        'PANELS AND BUTTONS': 'Panels are misted pale-blue glass (#DCEBFA at about 70% opacity over a strongly '
                'blurred scene), clearly lighter than the night behind, with a corner radius of 18 px on a 1080p '
                'screen and a 2 px bright ice rim on the top and left edges. Frost crystals grow inward from the '
                'corners only; the centre is clear and even. The top edge of large panels and primary buttons '
                'carries a soft cap of snow 10 to 16 px thick with two or three short rounded icicles, never on '
                'the sides or bottom. Buttons: primary glows like a lit window, amber (#F6B545) down to '
                'orange-red (#E8623A), with an ice-white label; secondary is clear ice with a glacier-blue '
                '(#7FC4F0) rim; pressed loses its glow and is 12% darker; disabled is flat grey-blue ice '
                '(#7C8AA8).',
        'IN-MATCH HUD': 'Chips, tags and touch buttons are night-blue glass (#0F1A3C at about 60% opacity) with '
                'the bright ice rim and ice-white text; touch buttons are round discs of the same glass. No snow '
                'caps or frost in a match.',
        'TYPE': 'Heavy rounded sans-serif: dark navy (#14224A) on glass, ice white on buttons and on the '
                'night-blue HUD.',
        'ICONS': 'Chunky rounded shapes cut from ice: white to pale-blue fill, a bright top edge and a dark-blue '
                'outline; amber only for highlights.',
        'LOGO': 'Thick rounded letters carved from blue-white ice with snow caps and small icicles, lit from '
                'inside by warm amber light. The letters sit on a slightly bouncing baseline and the line tilts '
                'up about 3 degrees to the right.',
        'ILLUSTRATION': 'Stylised 3D renders like the game itself, cold blue ambient light, warm glows from '
                'windows and string lights.',
    },
}

DIRS = {
    'A': ('펠트 토이', 'A (the first mock)', '`s1-menu-a-felt.png`'),
    'B': ('클린 대전', 'B (the second mock)', '`s1-menu-b-clean.png`'),
    'C': ('서리 유리', 'C (the third mock)', '`s1-menu-c-frost.png`'),
}


def lock_block(lock, setname):
    lines = [lock['HEAD']]
    for part in SETS[setname]:
        text = lock[part]
        if setname == 'KIT':  # kit pieces sit on an empty background: no scene behind them
            text = re.sub(r' over (?:the|a) (?:softly |strongly )?blurred scene', '', text)
        lines.append('%s: %s' % (part, text))
    return '\n'.join(lines)


def art_lock(lock):
    return ('ART LOCK: %s Team colours are fixed: red #E5423B, green #35B25E. This is a picture, not a UI '
            'screen: no panels, buttons, frames, stitched or frosted borders.' % lock['ILLUSTRATION'])


def menu_head(new):
    lines = ["Generate one image: the main menu screen of the game, as a design mock-up."]
    if new:
        lines += ["This is a new image, not an edit of the previous mock. Keep only its layout and text. Take no "
                  "material, colour, panel or icon style from it."]
    lines += [
        "",
        MOCK16,
        "",
        WORLD,
        CHARS,
        "",
        "BACKGROUND OF THE SCREEN (the live 3D scene, identical in every version of this mock): the village square, "
        "softly blurred and about 30% darker on the left half so the menu stays readable. Right of centre stands the "
        "red Santa, full body, three-quarter view, about 60% of the screen height, right arm drawn back with a packed "
        "snowball. On the far right behind him, smaller, a green Santa looks over a low snow-brick wall.",
        "",
        "MENU LAYOUT (identical in every version of this mock; only the visual style changes):",
        "1. Top-left, about 30% of the screen width: the logo. Large Korean lettering \"눈싸움 전쟁\" on one line and, "
        "directly under it, small, the Latin capitals \"SNOWBALL WAR\".",
        "2. Under the logo, one small line: \"3대3 눈싸움. 팀 데스매치와 선물 쟁탈.\"",
        "3. Left side below that: four mode cards in a 2-by-2 grid. Each card has a small icon-like picture on its "
        "left, a bold title and a smaller second line:",
        "   - \"빠른 대전\" with \"온라인 팀 데스매치, 빈자리는 봇\" (the primary card, the strongest colour of the four; "
        "picture: a red and a green snowball crossing)",
        "   - \"봇 대전\" with \"혼자, 모드와 맵 선택\" (picture: a toy-robot head in a Santa hat)",
        "   - \"크람푸스 습격\" with \"협동, 선물 더미를 지켜요\" (picture: two curled horns behind a gift box)",
        "   - \"사격 도전\" with \"60초 과녁 맞히기\" (picture: a round red-and-white target)",
        "4. Bottom-left, under the grid: a row of three smaller secondary buttons, each with a small icon and a label: "
        "\"꾸미기\" (knit hat icon), \"순위표\" (podium icon), \"설정과 조작\" (gear icon).",
        "5. Top-right corner: a round level badge with the label \"레벨 7\" and a thin experience bar next to it, about "
        "60% filled.",
        "6. Bottom-right corner: a compact card titled \"오늘의 임무\" with three rows, mission text on the left and "
        "progress on the right:",
        "   - \"꽉 뭉친 눈덩이로 5번 맞히기\" and \"2/5\"",
        "   - \"눈벽 3번 세우기\" and \"3/3\" (finished: dimmed, with a small check mark)",
        "   - \"대전 1번 이기기\" and \"0/1\"",
        "The screen must also work on a phone held in landscape: every label large enough to read, every button at "
        "least fingertip-sized, generous gaps. Nothing covers the red Santa.",
    ]
    return "\n".join(lines)


# id, file, what, size, transparent, expected generations, tier, directions that make it
ROWS = [
    ('1-A', 's1-menu-a-felt.png', '메뉴 목업, 방향 A 펠트 토이', '16:9', False, 1, 1, 'ABC'),
    ('1-B', 's1-menu-b-clean.png', '메뉴 목업, 방향 B 클린 대전', '16:9', False, 1, 1, 'ABC'),
    ('1-C', 's1-menu-c-frost.png', '메뉴 목업, 방향 C 서리 유리', '16:9', False, 1, 1, 'ABC'),
    ('2-1', 's2-hud-phone.png', '폰 대전 화면 목업, 선물 쟁탈 (스타일 기준)', '가로 2:1', False, 2, 1, 'ABC'),
    ('3-1', 'logo-full.png', '로고, 글자 포함. 투명 판정', '가로 3:2', True, 3, 1, 'ABC'),
    ('3-2', 'logo-emblem.png', '엠블럼, 글자 없음. 앱 아이콘', '정사각', True, 1, 1, 'ABC'),
    ('3-6', 'icons-1-actions.png', '아이콘 12개: 행동, 팀, 체력', '가로 3:2', True, 2, 1, 'ABC'),
    ('3-7', 'icons-2-match.png', '아이콘 12개: 눈덩이, 경기', '가로 3:2', True, 2, 1, 'ABC'),
    ('3-3', 'kit-1-buttons.png', '버튼 부품과 펠트 조각 11개', '가로 3:2', True, 2, 1, 'A'),
    ('3-4', 'kit-2-panels.png', '패널 부품 10개', '가로 3:2', True, 2, 1, 'A'),
    ('3-3C', 'kit-c-frost.png', '눈 덮개, 성에 모서리, 메달 12개', '가로 3:2', True, 2, 1, 'C'),
    ('3-8', 'icons-3-modes.png', '아이콘 12개: 모드, 메뉴, 습격', '가로 3:2', True, 2, 2, 'ABC'),
    ('2-3', 's2-result.png', '결과 화면 목업 (스타일 기준)', '16:9', False, 1, 2, 'ABC'),
    ('3-12', 'team-emblems.png', '팀 엠블럼 둘', '가로 3:2', True, 1, 2, 'ABC'),
    ('3-9', 'icons-4-sack.png', '아이콘 12개: 자루, 진영, 과녁', '가로 3:2', True, 2, 2, 'ABC'),
    ('2-2', 's2-hud-pc.png', 'PC 대전 화면 목업, 팀 데스매치 (스타일 기준)', '16:9', False, 1, 2, 'ABC'),
    ('3-13', 'cover-16x9.png', '목록 표지 16:9, 글자 없음', '16:9', False, 1, 2, 'ABC'),
    ('3-14', 'cover-square.png', '목록 표지 정사각, 글자 없음', '정사각', False, 1, 2, 'ABC'),
    ('2-4', 's2-setup.png', '대전 설정 목업 (스타일 기준)', '16:9', False, 1, 2, 'ABC'),
    ('3-5', 'kit-3-controls.png', '조작 부품 11개', '가로 3:2', True, 2, 3, 'A'),
    ('3-10', 'icons-5-common.png', '아이콘 12개: 메뉴, 꾸미기, 보상', '가로 3:2', True, 1, 3, 'AC'),
    ('3-11', 'icons-6-settings.png', '아이콘 12개: 설정, 입력, 연결', '가로 3:2', True, 1, 3, 'AC'),
    ('2-5', 's2-style.png', '꾸미기 목업 (스타일 기준)', '16:9', False, 1, 3, 'ABC'),
    ('3-15', 'bg-loading.png', '불러오는 중 배경', '가로 3:2', False, 1, 3, 'ABC'),
]

# not counted, made only if generations are left over
EXTRA = [
    ('S-1', 'card-modes-sheet.png', '모드 그림 넷을 한 장에', '가로 3:2', 1),
    ('S-2', 'card-mode-quick.png', '모드 그림: 빠른 대전', '가로 3:2', 1),
    ('S-3', 'card-mode-bot.png', '모드 그림: 봇 대전', '가로 3:2', 1),
    ('S-4', 'card-mode-raid.png', '모드 그림: 크람푸스 습격', '가로 3:2', 1),
    ('S-5', 'card-mode-target.png', '모드 그림: 사격 도전', '가로 3:2', 1),
    ('S-6', 'card-rule-sack.png', '규칙 그림: 선물 쟁탈', '정사각', 1),
    ('S-7', 'card-rule-tdm.png', '규칙 그림: 팀 데스매치', '정사각', 1),
    ('S-8', 'bg-title.png', '타이틀 정지 배경', '가로 3:2', 1),
]

TIERS = {
    1: '1순위. 여기까지 하면 대전 화면과 메뉴의 뼈대를 만들 수 있다: 방향, 대전 화면 기준, 로고, 핵심 아이콘, 부품',
    2: '2순위. 메뉴와 결과 화면, 자루 아이콘, 표지',
    3: '3순위. 나머지 화면과 마무리',
}


def rows_for(d):
    return [r for r in ROWS if d in r[7]]


def totals(d):
    rows = rows_for(d)
    return len(rows), sum(r[5] for r in rows)


def checklist(d, key):
    out, running, order = [], 0, 0
    for tier in (1, 2, 3):
        rows = [r for r in rows_for(d) if r[6] == tier]
        sub = sum(r[5] for r in rows)
        running += sub
        out += ['### %s' % TIERS[tier], '', '| 순서 | 번호 | 파일 | 내용 | 비율 | 투명 | 예상 횟수 |', '|---|---|---|---|---|---|---|']
        for i, f, w, s, t, g, _, _ in rows:
            order += 1
            out.append('| %d | %s | `%s` | %s | %s | %s | %d |' % (order, i, f, w, s, ('마젠타' if key else '예') if t else '아니오', g))
        out += ['', '소계 %d회, 누적 %d회.' % (sub, running), '']
    out.append('합계: 파일 %d개, 약 %d회.' % (order, running))
    out += ['', '### 선택 (합계에 넣지 않음)', '', '| 번호 | 파일 | 내용 | 비율 | 횟수 |', '|---|---|---|---|---|']
    for i, f, w, s, g in EXTRA:
        out.append('| %s | `%s` | %s | %s | %d |' % (i, f, w, s, g))
    return '\n'.join(out)


def conditional(tpl, keys):
    """keep the lines between '@@IF X Y@@' and '@@END@@' when one of X, Y is in keys"""
    out, keep, depth = [], True, 0
    for line in tpl.split('\n'):
        m = re.match(r'^@@IF ([A-Z ]+)@@$', line)
        if m:
            assert depth == 0, 'nested @@IF@@'
            depth, keep = 1, bool(set(m.group(1).split()) & keys)
            continue
        if line == '@@END@@':
            assert depth == 1, 'stray @@END@@'
            depth, keep = 0, True
            continue
        if keep:
            out.append(line)
    assert depth == 0, 'unclosed @@IF@@'
    return '\n'.join(out)


def parse_mix(path):
    """a style lock given as labelled lines (BASE: ..., PANELS AND BUTTONS: ..., ...)"""
    text = open(path, encoding='utf-8').read()
    text = re.sub(r'[*_`#]+', '', text)
    label = '|'.join(re.escape(p) for p in sorted(PARTS, key=len, reverse=True))
    found = {}
    for m in re.finditer(r'(?ims)^\s*(?:\d+[.)]\s*)?(%s)\s*[:.-]\s*(.*?)(?=^\s*(?:\d+[.)]\s*)?(?:%s)\s*[:.-]|\Z)' % (label, label), text):
        found[m.group(1).upper()] = ' '.join(m.group(2).split())
    missing = [p for p in PARTS if not found.get(p)]
    if missing:
        sys.exit('style lock file lacks these lines: %s' % ', '.join(missing))
    found['HEAD'] = 'STYLE LOCK, mixed direction.'
    return found


def render(tpl, d, lock, key, name):
    """d: 'MAIN' or a direction; lock: None for the neutral document; key: magenta instead of transparency"""
    base = 'A' if d == 'MAIN' else d
    s = conditional(tpl, {d, 'KEY' if key else 'ALPHA'})
    order = {r[0]: n + 1 for n, r in enumerate(rows_for(base))}
    nfiles, ngen = totals(base)
    if d == 'MAIN':
        nb, gb = totals('B'); nc, gc = totals('C')
        count = '방향 A 기준 파일 %d개, 생성 약 %d회다(B는 %d개 약 %d회, C는 %d개 약 %d회).' % (nfiles, ngen, nb, gb, nc, gc)
        banner = ''
        note = ('순서 번호는 방향 A 기준이다. 방향 B는 부품 석 장과 범용 아이콘 두 장이 빠져 파일 %d개 약 %d회, 방향 C는 부품 석 장 대신 '
                '`kit-c-frost.png` 한 장이라 파일 %d개 약 %d회다. 방향을 고른 뒤에는 적용본의 체크리스트를 따른다.\n\n' % (nb, gb, nc, gc))
        mock, pick = '고른 메뉴 목업', DIRS['A'][1]
        picknote = ' B를 골랐으면 `A (the first mock)`을 `B (the second mock)`으로, C면 `C (the third mock)`으로 바꾼다.'
        mixnote = ' 바탕 글자와 괄호 안 순서도 고른 방향으로 바꾼다.'
        locknote = (' 이 문서의 STEP 2, 3 프롬프트에는 `[STYLE LOCK: BASE, ICONS]`처럼 들어갈 줄 이름만 적혀 있다. 적용본에는 그 줄들이 '
                    '이미 들어가 있다.')
        table = '\n\n'.join('%s. %s\n\n```text\n%s\n```' % (k, DIRS[k][0], lock_block(LOCKS[k], 'ALL')) for k in 'ABC')
        magenta = '`ui-image-prompts-A-magenta.md` 등'
        dirname = ''
    else:
        count = '파일 %d개, 생성 약 %d회다.' % (nfiles, ngen)
        banner = '> %s %s. STEP 2와 STEP 3의 프롬프트에 스타일 고정 문단이 들어가 있어 코드 상자를 그대로 복사하면 된다. 원본은 `ui-image-prompts.md`.\n\n' % (
            name, '마젠타 본' if key else '적용본')
        note = ''
        mock = '`s1-menu-final.png`' if lock.get('MIX') else DIRS[d][2]
        pick = DIRS[d][1]
        picknote = mixnote = ''
        locknote = ' 아래는 이 방향의 일곱 줄 전체와 ART LOCK이다. 프롬프트에 이미 들어가 있으니 따로 붙일 필요는 없다.'
        table = '```text\n%s\n\n%s\n```' % (lock_block(lock, 'ALL'), art_lock(lock))
        magenta = '`ui-image-prompts-%s-magenta.md`' % ('M' if lock.get('MIX') else d)
        dirname = name
    note += '혼합 방향을 고르면 `s1-menu-final.png` 1회가 순서 3 뒤에 더해진다. 방향을 못 골라 2-1을 두 방향으로 뽑으면 1회가 더해진다.'

    def ord_token(m):
        i = m.group(1)
        if i in order:
            return '(순서 %d)' % order[i]
        if d == 'MAIN' and i == '3-3C':
            return '(방향 C 전용)'
        sys.exit('no order for %s in %s' % (i, d))

    def lock_token(m):
        if lock is None:
            return '[STYLE LOCK: %s]' % ', '.join(SETS[m.group(1)])
        return lock_block(lock, m.group(1))

    s = re.sub(r'@@LOCKX:([ABC]):([A-Z]+)@@', lambda m: lock_block(LOCKS[m.group(1)], m.group(2)), s)
    s = re.sub(r'@@LOCK:([A-Z]+)@@', lock_token, s)
    s = s.replace('@@ART@@', '[ART LOCK]' if lock is None else art_lock(lock))
    s = re.sub(r'@@ORD:([0-9A-Z-]+)@@', ord_token, s)
    for k, v in {
        '@@BANNER@@': banner, '@@COUNTLINE@@': count, '@@CHECKLIST@@': checklist(base, key), '@@CHECKNOTE@@': note,
        '@@MOCK@@': mock, '@@PICK@@': pick, '@@PICKNOTE@@': picknote, '@@MIXNOTE@@': mixnote,
        '@@LOCKNOTE@@': locknote, '@@LOCKTABLE@@': table, '@@MAGENTAFILE@@': magenta, '@@DIRNAME@@': dirname,
        '@@MENU_HEAD@@': menu_head(False), '@@MENU_HEAD_NEW@@': menu_head(True),
        '@@WORLD@@': WORLD, '@@CHARS@@': CHARS, '@@TEXTRULE@@': TEXTRULE, '@@NOTEXT@@': NOTEXT,
        '@@MOCK16@@': MOCK16, '@@MOCKPHONE@@': MOCKPHONE, '@@REFMENUHUD@@': REFMENUHUD, '@@REFMENU@@': REFMENU,
        '@@REFKIT@@': REFKIT,
        '@@KITRULES@@': KITRULES, '@@ICONSHEET@@': ICONSHEET, '@@ICONMATCH@@': ICONMATCH, '@@SPELL@@': SPELL,
        '@@CARDHEADSQ@@': CARDHEADSQ, '@@CARDHEAD@@': CARDHEAD,
        '@@TDM_GOAL@@': TDM_GOAL, '@@TDM_TIME@@': TDM_TIME,
        '@@BG@@': BG_KEY if key else BG_ALPHA, '@@TP@@': '마젠타 바탕' if key else '투명',
    }.items():
        s = s.replace(k, v)
    s = re.sub(r'\n{3,}', '\n\n', s)
    check(s, d, base, lock)
    return s


def check(s, d, base, lock):
    left = re.findall(r'@@[A-Z_0-9:-]+@@', s)
    if left:
        sys.exit('unreplaced tokens in %s: %s' % (d, sorted(set(left))))
    # every checklist row has its prompt, and nothing of another direction is left in
    for n, (i, f, *_rest) in enumerate(rows_for(base)):
        if not re.search(r'^### %s\. .*\(순서 %d\) `%s`$' % (re.escape(i), n + 1, re.escape(f)), s, re.M):
            sys.exit('heading mismatch for %s %s (order %d) in %s' % (i, f, n + 1, d))
    for i, f, *_rest in EXTRA:
        if not re.search(r'^### %s\. .* `%s`$' % (re.escape(i), re.escape(f)), s, re.M):
            sys.exit('heading mismatch for %s %s in %s' % (i, f, d))
    made = {r[1] for r in rows_for(base)} | {e[1] for e in EXTRA} | {'s1-menu-final.png'}
    if d == 'MAIN':
        made |= {r[1] for r in ROWS}
    refs = {f.split('-')[0] + '-' + f.split('-')[1].split('.')[0] for f in os.listdir(OUT + 'ui-ref') if f.startswith('ref-')}
    for line in re.findall(r'^.*첨부: .*$', s, re.M):
        att = line.split('첨부: ')[1]
        for name in re.findall(r'`([a-z0-9-]+\.png)`', att):
            if name not in made:
                sys.exit('%s attaches %s, which is not made in this direction' % (d, name))
        for ref in re.findall(r'`(ref-\d+)`', att):
            if ref not in refs:
                sys.exit('%s attaches %s, which is not in docs/ui-ref' % (d, ref))
        if '고른 메뉴 목업' in att and d != 'MAIN':
            sys.exit('unresolved mock name in %s: %s' % (d, line))
    if lock is not None and re.search(r'\[(STYLE|ART) LOCK', s):
        sys.exit('empty lock slot in %s' % d)
    if re.search('[\U0001F000-\U0001FAFF☀-➿⬀-⯿️]', s):
        sys.exit('emoji or pictograph in %s' % d)
    assert s.count('```') % 2 == 0


def main():
    tpl = open(HERE + 'template.md', encoding='utf-8').read()
    written = []

    def write(fn, doc):
        open(OUT + fn, 'w', encoding='utf-8').write(doc)
        written.append((fn, len(re.findall(r'^```text$', doc, re.M))))

    write('ui-image-prompts.md', render(tpl, 'MAIN', None, False, ''))
    for d in 'ABC':
        name = '방향 %s(%s)' % (d, DIRS[d][0])
        write('ui-image-prompts-%s.md' % d, render(tpl, d, LOCKS[d], False, name))
        write('ui-image-prompts-%s-magenta.md' % d, render(tpl, d, LOCKS[d], True, name))

    if '--mix' in sys.argv:
        lock = parse_mix(sys.argv[sys.argv.index('--mix') + 1])
        lock['MIX'] = True
        base = sys.argv[sys.argv.index('--base') + 1] if '--base' in sys.argv else ''
        if base not in DIRS:
            sys.exit('--base A, B or C: the direction the mix started from')
        name = '혼합 방향(바탕 %s)' % base
        write('ui-image-prompts-M.md', render(tpl, base, lock, False, name))
        write('ui-image-prompts-M-magenta.md', render(tpl, base, lock, True, name))

    for fn, n in written:
        print('%-34s %d code blocks' % (fn, n))
    for d in 'ABC':
        print('direction', d, 'files %d, generations %d,' % totals(d), 'lock', sum(len(LOCKS[d][p].split()) for p in PARTS), 'words')


if __name__ == '__main__':
    main()
