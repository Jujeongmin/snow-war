# UI generation report

| job | status | notes |
|---|---|---|
| s00-styleboard | OK | - |
| a01-logo | OK | - |
| a02-emblem | OK | - |
| a03-tinsel | OK | 3 pieces |
| a04-bigred | OK | - |
| a05-dossier-photos | FAIL | 2 pieces; mina touches its cell edge (may overlap a neighbour); biscuit touches its cell edge (may overlap a neighbour) |
| a06-icons-actions | OK | magenta keyed; 12 pieces |
| a07-icons-mission | OK | 12 pieces |
| a08-awareness | OK | magenta keyed; 6 pieces |
| a09-pad | FAIL | 12 pieces; stick-base touches its cell edge (may overlap a neighbour); stick-base-run touches its cell edge (may overlap a neighbour); btn-l touches its cell edge (may overlap a neighbour); btn-l-pressed touches its cell edge (may overlap a neighbour); btn-l-progress touches its cell edge (may overlap a neighbour) |
| a10-badges | OK | 6 pieces |
| a11-paper | FAIL | 6 pieces; letter touches its cell edge (may overlap a neighbour); note touches its cell edge (may overlap a neighbour); stamp touches its cell edge (may overlap a neighbour); tape touches its cell edge (may overlap a neighbour) |
| m01-hud-pc | OK | - |
| m02-hud-phone | OK | - |
| m03-title | OK | - |
| m04-laptop-brief | OK | - |
| m05-laptop-map | OK | - |
| m06-result | OK | - |
| m07-caught | OK | - |
| m08-pause | OK | - |
| c01-cover-wide | OK | - |
| c02-cover-square | OK | - |
| c03-loading | OK | - |

Contact sheet: `docs/stealth-ui/out/contact.png`

## Retries (5 of 5)

- `a03-tinsel` passed after one retry for cell-boundary overlap.
- `a06-icons-actions` passed after one retry for missing alpha or key color.
- `a07-icons-mission` passed after one retry for cell-boundary overlap.
- `a08-awareness` passed after one retry for missing alpha or key color.
- `a09-pad` still flagged after one retry for cell-boundary overlap.

## Visual checks and remaining issues

- Confirmed the logo and both covers read 산타 잠입 작전 and OPERATION SILENT NIGHT.
- Three sheets still trigger cell-edge warnings: dossier photos, touch pad and paper props. Their slices are included and can contain clipped or neighboring pixels.
- The badge sheet has dark tiles behind the glyphs. The floor-plan mockup includes an extra Santa portrait.
- The styleboard was generated without the Big Red reference. Later jobs used the specified references.
- The built-in generator was asked for the requested canvases. Its actual output sizes are listed below wherever they differ.

## Canvas differences

- a02-emblem requested 1024x1024, raw 1254x1254, final 1254x1254.
- a04-bigred requested 1024x1024, raw 1254x1254, final 1254x1254.
- m02-hud-phone requested 1536x1024, raw 1731x909, final 1731x909.
- m03-title requested 1536x1024, raw 1672x941, final 1672x941.
- m07-caught requested 1536x1024, raw 1672x941, final 1672x941.
- m08-pause requested 1536x1024, raw 1672x941, final 1672x941.
- c01-cover-wide requested 1536x1024, raw 1672x941, final 1672x940.
- c02-cover-square requested 1024x1024, raw 1254x1254, final 1254x1254.
- c03-loading requested 1536x1024, raw 1672x941, final 1672x940.

## Files made

- `docs/stealth-ui/out/contact.png`
- `docs/stealth-ui/out/mockups/m01-hud-pc.png`
- `docs/stealth-ui/out/mockups/m02-hud-phone.png`
- `docs/stealth-ui/out/mockups/m03-title.png`
- `docs/stealth-ui/out/mockups/m04-laptop-brief.png`
- `docs/stealth-ui/out/mockups/m05-laptop-map.png`
- `docs/stealth-ui/out/mockups/m06-result.png`
- `docs/stealth-ui/out/mockups/m07-caught.png`
- `docs/stealth-ui/out/mockups/m08-pause.png`
- `docs/stealth-ui/out/mockups/s00-styleboard.png`
- `docs/stealth-ui/out/raw/a01-logo.png`
- `docs/stealth-ui/out/raw/a02-emblem.png`
- `docs/stealth-ui/out/raw/a03-tinsel.png`
- `docs/stealth-ui/out/raw/a04-bigred.png`
- `docs/stealth-ui/out/raw/a05-dossier-photos.png`
- `docs/stealth-ui/out/raw/a06-icons-actions.png`
- `docs/stealth-ui/out/raw/a07-icons-mission.png`
- `docs/stealth-ui/out/raw/a08-awareness.png`
- `docs/stealth-ui/out/raw/a09-pad.png`
- `docs/stealth-ui/out/raw/a10-badges.png`
- `docs/stealth-ui/out/raw/a11-paper.png`
- `docs/stealth-ui/out/raw/c01-cover-wide.png`
- `docs/stealth-ui/out/raw/c02-cover-square.png`
- `docs/stealth-ui/out/raw/c03-loading.png`
- `docs/stealth-ui/out/raw/m01-hud-pc.png`
- `docs/stealth-ui/out/raw/m02-hud-phone.png`
- `docs/stealth-ui/out/raw/m03-title.png`
- `docs/stealth-ui/out/raw/m04-laptop-brief.png`
- `docs/stealth-ui/out/raw/m05-laptop-map.png`
- `docs/stealth-ui/out/raw/m06-result.png`
- `docs/stealth-ui/out/raw/m07-caught.png`
- `docs/stealth-ui/out/raw/m08-pause.png`
- `docs/stealth-ui/out/raw/s00-styleboard.png`
- `docs/stealth-ui/out/report.md`
- `docs/stealth-ui/tools/generate.py`
- `docs/stealth-ui/tools/postprocess.py`
- `public/ui/awareness-alerted.png`
- `public/ui/awareness-asleep.png`
- `public/ui/awareness-hearing.png`
- `public/ui/awareness-searching.png`
- `public/ui/awareness-sniffing.png`
- `public/ui/awareness-suspicious.png`
- `public/ui/awareness.png`
- `public/ui/badges-cookie.png`
- `public/ui/badges-ghost.png`
- `public/ui/badges-silent.png`
- `public/ui/badges-star-empty.png`
- `public/ui/badges-star-full.png`
- `public/ui/badges-unseen.png`
- `public/ui/badges.png`
- `public/ui/bigred.png`
- `public/ui/cover-square.png`
- `public/ui/cover-wide.png`
- `public/ui/dossier-photos-biscuit.png`
- `public/ui/dossier-photos-mina.png`
- `public/ui/dossier-photos.png`
- `public/ui/emblem.png`
- `public/ui/icons-actions-aim.png`
- `public/ui/icons-actions-back.png`
- `public/ui/icons-actions-close.png`
- `public/ui/icons-actions-crouch.png`
- `public/ui/icons-actions-laptop.png`
- `public/ui/icons-actions-map.png`
- `public/ui/icons-actions-pause.png`
- `public/ui/icons-actions-run.png`
- `public/ui/icons-actions-settings.png`
- `public/ui/icons-actions-sound.png`
- `public/ui/icons-actions-throw.png`
- `public/ui/icons-actions-use.png`
- `public/ui/icons-actions.png`
- `public/ui/icons-mission-child.png`
- `public/ui/icons-mission-chimney.png`
- `public/ui/icons-mission-cookies.png`
- `public/ui/icons-mission-creak.png`
- `public/ui/icons-mission-dog.png`
- `public/ui/icons-mission-door.png`
- `public/ui/icons-mission-eye.png`
- `public/ui/icons-mission-gift.png`
- `public/ui/icons-mission-noise.png`
- `public/ui/icons-mission-stairs.png`
- `public/ui/icons-mission-stocking.png`
- `public/ui/icons-mission-toy.png`
- `public/ui/icons-mission.png`
- `public/ui/loading.png`
- `public/ui/logo.png`
- `public/ui/pad-btn-l-pressed.png`
- `public/ui/pad-btn-l-progress.png`
- `public/ui/pad-btn-l.png`
- `public/ui/pad-btn-m-on.png`
- `public/ui/pad-btn-m-pressed.png`
- `public/ui/pad-btn-m.png`
- `public/ui/pad-btn-s-pressed.png`
- `public/ui/pad-btn-s.png`
- `public/ui/pad-stick-base-run.png`
- `public/ui/pad-stick-base.png`
- `public/ui/pad-stick-knob-pressed.png`
- `public/ui/pad-stick-knob.png`
- `public/ui/pad.png`
- `public/ui/paper-clip.png`
- `public/ui/paper-frame.png`
- `public/ui/paper-letter.png`
- `public/ui/paper-note.png`
- `public/ui/paper-stamp.png`
- `public/ui/paper-tape.png`
- `public/ui/paper.png`
- `public/ui/tinsel-alarm.png`
- `public/ui/tinsel-neutral.png`
- `public/ui/tinsel-smile.png`
- `public/ui/tinsel.png`
