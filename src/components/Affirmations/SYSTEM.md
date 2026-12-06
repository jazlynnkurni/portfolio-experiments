# Fortune cookie affirmations, the design system

One sheet, `system.css`, holds every value the experience uses, as a role on
`:root`, prefixed `--aff-` so it never collides with another experiment. CSS
reads roles with `var()`. WebGL, canvas bakes and rAF tweens read the same
roles through `system.ts` (`token`, `num`, `ms`, `rad`, `rgb`, `rgba`, `curve`,
`mix`). Nothing holds a value of its own.

## Rules

- Use a role, never a raw value. A new value is a new role in `system.css`
  first, with a line here, then used.
- Palette primitives (`--aff-palette-*`) are referenced only inside
  `system.css`. Components use roles.
- Gold and plum exist as primitives only. Nothing in this experience means
  them yet; give one a role before using it.
- Geometry stays in code: the cookie's shape, the fold model, crease depths
  and the camera are physics, not tokens.
- Guard: `node src/components/Affirmations/system.check.mjs` fails on a raw
  hex, rgb(), curve or ms in the files that have moved onto the system
  (Cookie.tsx, FoldedNote.tsx, cookie.module.css, system.ts). Add a file to its
  list once it has moved. It is not in CI yet.

## Colour

| Token | Use it for | Not for |
| --- | --- | --- |
| `--aff-ground` | Paper ground of the standalone reveal routes (1 to 6) | The experience, which goes white |
| `--aff-ground-montage` | The warm riso ground under the stipple montage | Anything after the dots fall |
| `--aff-ground-white` | The ground once the dots have fallen, under the cookie | |
| `--aff-text` | All type, the hint and Again | |
| `--aff-text-muted-opacity` | The hint and Again at rest (as opacity on `--aff-text`) | Disabled states |
| `--aff-focus` | Focus rings | Borders |
| `--aff-shade` | Shadow tint, fold shading, crease grooves | Type |
| `--aff-highlight` | Crease lips and ridges on the note | Fills |
| `--aff-line`, `--aff-line-alpha` | The 1px 10% edge on the printed sheet and on images | Dividers, outlines on controls |
| `--aff-glass-fill`, `-hover`, `--aff-glass-backdrop`, `--aff-glass-shadow` | The one glass pill over the montage | Anything on the white ground |
| `--aff-sheet` | The note's printed inside | The outside |
| `--aff-sheet-back` | Under the crumpled outside, before its texture lands | |
| `--aff-sheet-outside` | The crumpled outside's paper colour (baked) | |
| `--aff-dough-*` | The cookie bake only: crumb, centre to rim, mottling, speckle, pores, sheen | UI of any kind |
| `--aff-light-*` | The four lights the cookie sits in | |
| `--aff-contact` | The soft pool of shade under the cookie | The note's shadow (that is `--aff-shade`) |

## Type

| Token | Use it for |
| --- | --- |
| `--aff-font-display` | PP Kyoto, the one headline face. The montage loads the files by @font-face |
| `--aff-weight-display` (500, Medium, the default), `--aff-weight-display-light` (300) | The headline. Light only when asked |
| `--aff-text-display` 39px, `--aff-text-display-wide` 48.83px from 768px, `--aff-leading-display`, `--aff-tracking-display` | The question over the montage |
| `--aff-font-ui`, `--aff-text-ui` 14/`--aff-leading-ui` 20, `--aff-weight-ui` 400 | Hint and Again |
| `--aff-weight-nav` 500 | The 1 to 6 switcher digits |
| `--aff-text-pill` 16/`--aff-leading-pill` 24, `--aff-weight-pill` 500 | The glass pill label |

One style per role. Never override a label's type locally.

## Space and radius

`--aff-space-1/2/3/5` (8, 16, 24, 40) are the only gaps. `--aff-hit` 40px is the
smallest target. `--aff-pill-h` 48px is the glass pill. The note fits under
`--aff-note-max-w` 380px and `--aff-note-max-h` (a share of the viewport
height), with `--aff-note-gutter` each side (`noteSize()` in FoldedNote.tsx).
`--aff-radius-pill` for capsules, `--aff-radius-hit` for the stage focus ring.

## Elevation

The note has one shadow, `--aff-elevation-note`: a 4% hairline ring, a near
shadow and a far one. Its parts (`--aff-shadow-*`) exist so the WebGL note can
draw the same shadow exactly (an erf box shadow, clipped under the paper like
box-shadow, and only under paper that lies flat). The cookie has
`--aff-contact-opacity` (0.12) as its pool of shade. Nothing else casts.

## Motion

| Token | Value | Use it for |
| --- | --- | --- |
| `--aff-ease` | cubic-bezier(0.2, 0.8, 0.1, 1) | Every move. No springs, no overshoot |
| `--aff-dur-quick` | 250ms | The crack, hint and Again changes |
| `--aff-dur-delight` | 400ms | The note coming forward, each fold opening |
| `--aff-dur-fade` | 200ms | The cookie's opacity on arrival; every reduced-motion crossfade |
| `--aff-dur-arrive` | 650ms | The cookie coming to you |
| `--aff-dur-ground` | 900ms | The montage ground turning white |
| `--aff-arrive-depth` | 3 | How far back the cookie starts, in camera distances: it first reads at a quarter of its size |
| `--aff-enter-yaw`, `--aff-enter-pitch` | -25deg, -8deg | The turn the cookie unwinds as it arrives |
| `--aff-note-tilt` | 16deg | The closed note leaning back; it stands square as it opens |

Every motion starts on a tap (the arrival starts on mount), runs on its own
clock so a tab switch finishes it, and ends dead still. Reduced motion:
opacity only, `--aff-dur-fade`, nothing travels, folds open at once.

## The pieces

**Cookie** (Cookie.tsx). A baked 3D cookie in one transparent canvas over
whatever is behind. It arrives down the line of sight (`--aff-dur-arrive`),
turning square, opacity over `--aff-dur-fade`, its pool of shade arriving with
it. Tap anywhere: it snaps along the jagged break (`--aff-dur-quick`).

**Slip and note** (Cookie.tsx with FoldedNote.tsx). They are one object. The
slip between the halves is the note folded three times, its crumpled outside
showing. Tap: it comes forward, square to the eye and at its true px size
(`--aff-dur-delight`), while the halves fall back and away. Each tap opens one
fold, last fold first (`--aff-dur-delight`), hinged on its real crease, the
view staying centred on what is open. It ends on the printed sheet with the
image whole. The fold model, crease data, outside crumple and inside print
live once in FoldedNote.tsx; the HTML note (direction 3) and the WebGL note
both read them. Direction 3 keeps its own 620ms fold until asked.

**Hint** (Shell). One line under the object, `--aff-text` at
`--aff-text-muted-opacity`, UI type. Says the next verb only: "Tap to crack it
open", "Pull the slip", "Tap to unfold", "2 more", "1 more". Gone once the
image is out.

**Again** (Shell). Appears where the hint was, after the last fold lands,
`--aff-dur-quick` after a `--aff-dur-delight` wait. Text only, no tile, full
opacity on hover. It replays the arrival with a fresh cookie; the host may
deal a new image.

**Stage tap target** (cookie.module.css). The whole stage answers a tap, on
press, not release. Keyboard Enter or Space does the same. Focus ring in
`--aff-focus`.
