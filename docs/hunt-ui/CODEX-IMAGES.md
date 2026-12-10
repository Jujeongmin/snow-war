# 진짜 산타를 찾아라 UI 이미지 (Codex용)

이미지 생성만 한다. 코드, 스크립트, 후처리, 확인 작업은 하지 않는다. 다른 파일은 읽지 않는다.

- 작업마다 이미지 생성 도구를 한 번씩 부른다. 프롬프트 = 스타일 줄 + 빈 줄 + 작업 프롬프트.
- 투명 배경. 안 되면 "flat pure magenta #FF00FF background".
- 글자, 숫자, 기호를 넣지 않는다.
- 저장: `docs/hunt-ui/out/<이름>.png`. 재시도는 글자가 들어갔거나 물체가 잘렸을 때만.
- 1024x1024, 물체 하나, 가운데, 둘레 여백 15%.

스타일 줄:

```
A single small handmade plush craft object for a cosy Christmas game UI icon, soft felt and knitted wool with visible fibres, gentle warm studio light, three-quarter front view, slight soft shadow under it, nothing else in the frame. No text, letters or numbers. No emoji, no watermark.
```

## 산타 임무 (임무 안내 · 게이지 옆)

| 이름 | 프롬프트 |
|---|---|
| m-list | A small rolled paper scroll list tied with red twine, a tiny felt quill pen lying across it. |
| m-wrap | A small square present half wrapped in red felt paper, a loose gold ribbon and a tiny roll of tape beside it. |
| m-stocking | A red knitted Christmas stocking with a white fluffy cuff, a small gift peeking out of the top. |
| m-chimney | A short brick chimney made of felt with a little round chimney brush leaning on it, a puff of soft grey soot. |
| m-sleigh | A small wooden toy sleigh runner with a felt hammer and two tiny gold bells. |
| m-reindeer | A plush reindeer head with soft antlers and a red harness strap, holding a felt carrot. |
| m-tree | A small felt Christmas tree with a few glass bauble beads and a tiny string of lights. |
| m-star | A plump gold felt star with soft stitched edges and a little sparkle of thread. |

## 꼬마 도구 (버튼 · 남은 개수)

| 이름 | 프롬프트 |
|---|---|
| t-snowball | A round snowball made of white wool felt with soft fluffy texture. |
| t-bell | A small brass felt jingle bell on a short red string loop, like a little trap. |
| t-carol | A small open songbook of cream felt pages with a red cloth cover and a sprig of holly. |

## 판 화면 (역할 · 감옥 · 결과)

| 이름 | 프롬프트 |
|---|---|
| role-santa | A red plush Santa hat with a big white fluffy pom pom and cuff. |
| role-kid | A knitted beanie hat in blue with a white stripe and a big white pom pom. |
| jail | A small round snowman made of white felt with a coal-bead face, standing behind a little gate of crossed wooden sticks. |
| ai-badge | A tiny round felt badge shaped like a simple cute robot face with two button eyes, mint green. |
| human-badge | A tiny round felt badge with a simple smiling face, warm peach colour. |
