# HUD · 결과 화면 이미지 (Codex: 이미지 생성만)

- 이미지 생성만. 코드·후처리·검수 없음. 다른 파일 읽지 않음.
- 투명 배경. 안 되면 "flat pure magenta #FF00FF background".
- 글자·숫자·기호 금지 (글자는 게임이 위에 얹는다). 가운데 빈 자리는 비워 둔다.
- 저장: `docs/hunt-ui/out/<이름>.png`. 각 2장(-a, -b).

스타일 줄 (모든 프롬프트 앞):

```
Handmade plush craft object for a cosy Christmas night game UI, soft felt and knitted wool with visible fibres, small stitches, warm studio light, slight soft shadow, front view, nothing else in the frame. No text, letters, numbers or symbols. No watermark.
```

| 이름 | 크기 | 프롬프트 |
|---|---|---|
| hud-clock | 1024x1024 | A round felt pocket watch with a gold knitted rim and a little bow on top, the face a plain cream felt circle left completely empty. |
| hud-meter | 1536x512 | A long horizontal knitted red-and-white Christmas stocking lying flat, its body an empty cream felt channel, cuff on the left, toe on the right. |
| hud-meter-fill | 1536x256 | A long horizontal strip of stacked tiny wrapped felt presents in red, green and gold, edge to edge, tight. |
| end-banner | 1536x768 | A wide felt ribbon banner with forked tails, deep red with gold stitched edge, the middle a plain flat area left empty. |
| end-santa | 1024x1024 | A plush Santa's sleigh flying off up and to the right with a full sack, a trail of tiny felt stars. |
| end-kid | 1024x1024 | A plush child's red mitten holding up a snowball, a caught Santa's hat lying in the snow beneath. |
| end-time | 1024x1024 | A felt hourglass with snow instead of sand, all the snow fallen to the bottom. |
| end-card | 1024x1280 | An upright sheet of thick cream felt paper with a stitched border and a pine sprig with holly in one top corner, the rest plain and empty. |
| t-whistle | 1024x1024 | A small round felt whistle in red and gold on a knitted cord, a puff of frosty breath and two tiny snowflakes coming out of it. |
