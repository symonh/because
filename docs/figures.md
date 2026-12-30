# The landing page and its argument map

`site/index.html` is one example worked through: a passage, its argument map, and
the editor's keys that draw the map. The map is not a picture. It is drawn in the
editor's own grammar from the same kind of data the editor saves, and the page
offers it as a `.mup` and through a link that opens it in Because. The passage
and the map come from the Basics lesson on PhilMaps.

What the page is made of, so that later changes stay in keeping:

- **The page is the editor's canvas.** White, or the editor's dark mode; the
  only boxes on it are claims, keys and the one button. Green and red mean reason
  and objection and are used for nothing else.
- **Two typefaces, two voices.** Literata is the page's; Noto Sans is the
  editor's (claims, keys, controls). `figures/font.py` cuts Literata down to the
  weights and optical sizes in use.
- **One grid.** From 1000px the passage and steps stand beside the map, and the
  list below is set to the same two columns. The columns are divided so that the
  map fills its own in text about the size of the passage's.
- **The headline is one line from 880px**, sized (`cqi`) so that its last letter
  stands on the right margin and the period hangs outside it. Its size depends on
  its words: change them and measure again.
- **The passage, map and steps are tied together** by `site/js/home.js`. Each
  claim's words are a `<span data-claim="2.1">`; an implicit claim has an empty
  `.unsaid` span where it would go, shown as a proofreader's caret. A step's
  `data-adds` names the claim it adds and `data-dashes` the one it marks
  implicit. Where there is no hover or fine pointer the steps show the editor's
  toolbar buttons in place of keys.
- The mark that closes the last paragraph is ∵, the sign for "because".

The component came from **PhilMaps** (`symonh/PhilMaps`, `lib/argmap/` +
`src/assets/{js,css}/argmap.*`), where it was written against this app's theme
in the first place — its comments cite `app/js/themes.js`. This is the same
author's code, brought back to the app it was modelled on. PhilMaps carried
CC BY-NC 4.0 when the port was made; on 2026-07-30 Simon relicensed that repo MIT
too, so both copies are now under the same terms as this one.

## Files

```
figures/maps/enhancement.json  the map
figures/build.mjs         renders the map into the page and card; writes the .mup
figures/font.py           makes site/fonts/literata.woff2
figures/lib/render.js     (mapJson, opts) -> HTML; owns the numbering
figures/lib/describe.js   (mapJson) -> the prose text alternative
figures/lib/mup.js        (mapJson) -> MindMup formatVersion 3, + a validator
figures/lib/smartquotes.js  straight quotes -> curly, for display text only
site/css/site.css         type, color and the parts all the site's pages share
site/css/argmap.css       the whole visual grammar, light and dark
site/js/argmap.js         hydration: layout, connectors, keyboard, parts of a map
site/js/home.js           ties the passage, the map and the steps together
site/maps/*.mup           generated, committed, served for download
docs/og-card.html         the social card's source: the headline and the map again
test/og-shot.js           renders that to site/og.png
```

`figures/` is build-time only and never deployed. `site/` is what `deploy.sh`
rsyncs to the site root.

A figure on the page has a caption, the link into the editor, the `.mup` and a
prose text alternative; it is one tab stop with arrow-key navigation. A **card**
(`kind: 'card'`) is the map alone, for `docs/og-card.html`, the source of
`site/og.png`, the 1200×630 social card. Both draw one map, so the image that a
shared link previews cannot drift from the page. Regenerate the PNG with
`cd test && node og-shot.js`; it needs the port-8871 server the suites do, and
refuses to write a map that is clipped, scrolling or unhydrated.

## Adding or changing a figure

1. Write `figures/maps/<id>.json` (schema below).
2. Add an entry to `FIGURES` in `figures/build.mjs` — its `id`, the `page` it
   goes on, and its `caption`.
3. Put the markers where it belongs in the page:
   `<!-- argmap:<id> -->` … `<!-- /argmap:<id> -->`.
4. `node figures/build.mjs`, then commit the generated `site/index.html` and any
   `site/maps/*.mup` along with the JSON.
5. Also `cd test && node og-shot.js`, and commit `site/og.png`.

If the map's argument changes, the passage's spans and the steps in
`site/index.html` change with it; `site-e2e.js` presses the listed keys in the
editor and compares what they draw with the page's `.mup`.

`claimMaxCh` is also the wrap cap the **no-JS** fallback uses verbatim, with no
fit ladder to widen it, so keep it wide enough for the map's longest word.
`.am-abs .am-claim { min-width: min-content }` guarantees this once the map has
hydrated — a box is never narrower than its longest word — but that rule is
deliberately scoped to the hydrated layout: in the flow fallback the claim is a
flex item, and WebKit sizes its cell from the claim's *unclamped* max-content
width the moment a `min-width` keyword is present, which pushes co-premises apart
and stretches the bracket over the gap. `site-e2e.js` checks every word in every
claim renders in one piece, in both states and both engines.

Never hand-edit between the markers. `node figures/build.mjs --check` fails if
the committed output has drifted; `deploy.sh` runs it, and so does
`test/site-e2e.js`.

Why a build step for a site that otherwise has none: a figure has to be right
with JavaScript switched off, and it must not jump when the script does arrive,
so the markup has to be *in* the HTML. Rendering it here and committing the
result keeps `deploy.sh` doing nothing but rsync, while the source of truth
stays the map JSON rather than a wall of hand-written divs.

## Map JSON

```jsonc
{
  "id": "enhancement",                 // must match the file name
  "title": "enhancement-technology.mup", // the name of the .mup
  "root": {
    "text": "Medical researchers should not pursue enhancement technology.",
    "groups": [
      {
        "type": "supporting",          // supporting | opposing | neutral
        "strength": "normal",          // strong (5px) | weak (1.5px) | normal (3px)
        "claims": [
          { "text": "Enhancement technology goes beyond the purpose of medicine." },
          { "text": "Medical researchers should only pursue technologies that serve the purposes of medicine.",
            "implicit": true,          // dashed border
            "groups": [ /* claims carry their own groups, recursively */ ] }
        ],
        "inferenceObjections": [       // objects to the bracket, not to a claim
          { "claims": [ { "text": "…" } ] }
        ]
      }
    ]
  },
  "options": {
    "numbered": true,                  // the blue badges; default true
    "claimMaxCh": 20                   // starting wrap width; the fit ladder
  }                                    // may tighten it
}
```

Numbering is computed, never stored: the root is 1.1, and every claim at depth
N gets N.1, N.2, … counted left to right across the whole map — the same numbers
the editor shows. Inference-objection claims number beside the bracket's own
claims (2.3 next to 2.1/2.2), which is what the authentic MindMup figures do.

The three group kinds are the three the editor draws (`GROUP_KINDS` in
`figures/lib/render.js`, matching `app/js/numbering.js`). `neutral` is the one
thing this copy has that PhilMaps does not: Because grew the uninterpreted
connector after PhilMaps was built.

## What the drawing has to get right

Colour is never the only cue (`docs/accessibility.md`, "Map colours and the high-contrast view"). Each
bracket kind has its own shape: a reason's corners are **rounded**, an
objection's are **square**, and the neutral connector's bracket is a **bare flat
bar** with no corners at all — the same three shapes `connector.js`'s
`squareCorners` / `noCorners` flags produce in the app. An implicit claim is
dashed. Claims are numbered.

Geometry, ported from PhilMaps' layout spec and its two amendments:

- **Claims inside a group sit adjacent** — one fixed gap — however wide their
  subtrees are, and the bracket hugs exactly that row. Subtrees hang *below*;
  parent→child horizontal offsets are absorbed by the S-curve connectors, which
  is what the curves are for.
- **Vertical level is argumentative level.** Claims at the same depth sit at the
  same height, always. When a level is too wide, the permitted responses in
  order are: tighten the claim wrap (floor 15ch) → draw the whole map smaller
  (floor 0.75, real layout at reduced metrics) → scroll it sideways. The page
  itself never scrolls sideways, and a map is never stacked.
- **Claims of one level take the same number of lines** wherever their words
  allow it (`evenLevels`), and a map that nearly fills its column is drawn up to a
  fifth larger to fill it (`fillRoom`).
- **The conclusion is the centre**: it centres over its groups' bracket bars,
  not over the whole descendant envelope, so its connector is plumb — and a
  near-plumb drop is drawn as a straight line rather than a vestigial S.
- **Colliding families share the displacement.** A lone child block stays dead
  centred under its parent claim; blocks that must spread to clear each other
  split the shift between them, so both curve symmetrically.

Two states, one geometry. Without JavaScript the map is a nested flex render
whose bracket is assembled from overlapping segments and whose connector is a
straight CSS stem — structurally correct, never clipped. Hydration flips it to
`.am-abs` (wrappers become `display:contents`, every box gets measured
coordinates, the bracket becomes one element) and draws the SVG curves. The two
land on the same bracket line, so the canvas height moves by about a pixel; the
suite holds it to four.

## Accessibility

Each figure is one tab stop. The map is a `role="tree"` of `role="treeitem"`
claims carrying `aria-level`, `aria-selected` and `aria-activedescendant` —
deliberately the same semantics `app/js/a11y-canvas.js` layers onto the editor's
canvas, so a screen reader reads a figure the way it reads the app. Arrow keys
move the selection (Down into the first child group, Up to the parent,
Left/Right between siblings), Escape clears it. `describe.js` writes the hidden
prose alternative that `aria-describedby` points at; it names every claim by its
number, marks implicit ones, and says of a neutral connector only that it links
two things — the prose must not smuggle in a reading the map refuses to make.
`showPart` draws the map as it stands part-way through being built: the
conclusion keeps its place, the claims keep their widths, and they glide to
where they belong unless the reader has asked for reduced motion.

## Left in PhilMaps

The lesson layer did not come over: keyed **demos** with a before and an after
state, the **strength popover** on a connector, and the **quiz cards**. Nor did
two things PhilMaps' figures do that this map never needs, **stacking** on a
phone where nothing else fits and **sticky notes**. The data model and the
renderer are the same, so any of it can be brought across from
`src/assets/js/argmap.js` in that repo.

## Tests

`cd test && npm test -- site-e2e.js` (the runner serves the repo root). In
both Chrome and real WebKit it checks that the committed render is current, the
no-JS figure, the hydrated geometry, the keyboard model, all three bracket shapes
plus the implicit dash and the inference-objection bar, the passage and the map
pointing at each other, the map after each of the six steps, reduced motion, and
the color scheme. At fourteen widths from 320 to 1920px it checks that each
level's boxes are even and side by side, that nothing scrolls sideways, that the
map fills its column and that the headline fills its line. It presses the page's
keys in the editor and compares the result with the generated `.mup`, and runs
axe-core over the site's pages in both schemes for the WCAG 2.2 AA gate.
