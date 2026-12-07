# Too Many Santas UI 이미지 (Codex용)

이미지 생성만 한다. 코드, 스크립트, 후처리, 확인 작업은 하지 않는다. 다른 파일은 읽지 않는다.

- 아래 작업마다 이미지 생성 도구를 한 번씩 부른다. 프롬프트 = 스타일 줄 + 빈 줄 + 작업 프롬프트.
- 투명 배경을 요청한다. 안 되면 "flat pure magenta #FF00FF background" 로 요청한다.
- 모든 그림에 글자를 넣지 않는다. 글자는 게임이 한국어/영어로 위에 얹는다.
- 저장: `docs/town-ui/out/raw/<이름>.png`. 끝나면 끝. 재시도는 글자가 들어갔거나 물체가 잘렸을 때만.

스타일 줄:

```
Physical craft object photographed flat from straight above under soft warm light, for a cosy Christmas game UI. Real paper, card, twine and felt textures, crisp edges, no perspective, no background scene. No text, letters or numbers anywhere. No emoji, no watermark.
```

| 이름 | 크기 | 프롬프트 |
|---|---|---|
| ledger | 1024x1536 | A single sheet of old ledger paper, portrait, warm off-white (#F3EBDD), faint pale-blue ruled lines and one thin red margin line down the left, slightly uneven edges, a soft fold crease across the middle. Empty. |
| tag | 1536x1024 | One wide kraft-brown card gift tag (#C89A62) lying horizontally, clipped corners on the left end with a punched hole and paper ring, a short twist of red-and-white baker's twine through the hole. Blank face with lots of empty space. |
| tag-red | 1536x1024 | The same wide gift tag in deep Santa red card (#B8322A), same clipped corners, hole, ring and twine. Blank face. |
| note | 1536x1024 | A small rectangular kraft-paper note card, landscape, hanging from a short piece of red-and-white twine at the top centre, very slightly tilted. Blank. |
| stamp | 1024x1024 | A round red rubber-stamp impression (#C8372D), uneven ink with small gaps, double ring border with a small star at top and bottom. The centre is completely empty: no letters, no symbols. |
| felt-red | 1024x1024 | One round flat felt badge, deep red #B8322A, soft felt fibres, neat blanket-stitch edge in off-white thread all round, slightly puffy. Blank face. |
| felt-gold | 1024x1024 | Same felt badge in warm gold #E2B04A. |
| felt-cream | 1024x1024 | Same felt badge in cream #F1E6CF. |
| felt-green | 1024x1024 | Same felt badge in pine green #2F7D4A. |
| string | 1536x1024 | A single straight horizontal length of red-and-white baker's twine, slightly twisted, spanning the full width. |
