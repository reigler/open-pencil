# Presenting design frames with nested overflow scrolling

OpenPencil can present a design frame without making a deck. A presented frame can scroll its direct children on the axes its Scroll setting names, and a frame nested inside it can scroll on its own axis. The pointer decides which frame receives the wheel gesture.

This is a personal-fork feature. It does not add prototype interactions, triggers, overlays, smart animate, or scrolling in exports.

## Using it

1. Open a design.
2. Select a top-level frame, or a layer inside it.
3. In the Design panel, next to Clip content, set Scroll to Auto, None, Horizontal, Vertical, or Both.
4. Click Present in the right sidebar header, beside Share and the preview button.
5. Wheel over the frame or a nested frame. The deepest explicit scroll frame under the pointer that accepts the gesture scrolls; move the pointer out to return to the parent.

Clip content must be on for a frame to scroll. The Scroll control is disabled while Clip content is off and keeps its value, so turning clipping back on restores it.

With nothing selected, Present shows all top-level frames. If the selection resolves to no frame, Present does nothing.

![Presenting a scrolling row](docs/assets/present-scroll.gif)

![Nested scrolling: a vertical website frame inside a horizontal desktop frame](docs/assets/present-scroll-nested.png)

## Scroll setting

- **Auto** is the default and keeps the original behaviour: the single visible direct child that reaches furthest right scrolls horizontally. Files that do not set the property keep working.
- **None** never scrolls the frame, even when it clips.
- **Horizontal** scrolls the frame's direct children horizontally.
- **Vertical** scrolls the frame's direct children vertically.
- **Both** scrolls them on both axes.

Only frames, components, component sets, instances, and slides with Clip content on can scroll. The control is hidden for groups and text, and a setting on one of those has no effect.

## Pointer targeting and axes

The presenter builds the explicit scroll frames under the presented frame and tests the pointer against their drawn bounds, including the current offsets of scrolled ancestors. A frame moved by an outer scroll is tested where it is drawn.

The deepest explicit frame that accepts the gesture gets it:

- **Horizontal** accepts `deltaX`. A vertical-dominant wheel maps `deltaY` to horizontal, whichever way its small `deltaX` points, so a one-axis wheel and a trackpad diagonal both scroll a horizontal frame.
- **Vertical** accepts `deltaY` and declines a horizontal-only gesture, so that gesture falls through to a horizontal ancestor.
- **Both** takes both deltas in one gesture.

There is no edge chaining. A frame already at its clamp still takes the gesture and moves by zero, so the event does not bubble to a parent. Move the pointer out of the frame to return to the outer scroll.

The pointer is converted to slide-local coordinates before the hit test: `(clientX - placement.x) / placement.scale`. Wheel deltas are divided by the same scale.

## Auto fallback

The merged Auto rule is used only when the presented frame itself is `Auto`. If the presented frame is `Auto`, a wheel that no explicit nested frame takes scrolls the frame's widest direct child horizontally as before. An explicit frame never inherits the old single-target rule.

A nested explicit frame under an Auto outer still works: a vertical wheel over it stays there, and a horizontal gesture over it falls through to the Auto outer's horizontal target.

## Content and bounds

A scroll frame's content is its direct children. Every visible direct child counts on an explicit axis, not only the widest one. Invisible direct children do not extend the range.

Each axis clamps to `[0, max]`, where `max` is the content extent minus the frame's size. Bounds are absolute positions in the slide, plus the current offsets of scrolled ancestors. Rotated scroll frames are not modeled in this version; the bounds assume unrotated, axis-aligned frames.

The Auto path keeps its original direct-child rule and negative-child behaviour. A direct child with `x < 0` makes an Auto frame non-scrollable.

## Live islands

Live islands are the slide layers that hold controls and run as real DOM over the canvas.

- A scroll frame that is itself an island root is offset as a whole. The island takes the wheel, so scrolling must start outside it; a full-bleed island root has no presenter area from which to start.
- A scroll frame inside an island is not scrolled by the presenter. Do not assume controls inside a scrolled frame move with the canvas.
- No Design JSX or HTML authoring prop was added. Exports keep `overflow: hidden` and do not scroll.

## `.fig` mapping

Figma stores prototype overflow on a frame as `NodeChange.scrollDirection` (field 159) with `NONE`, `HORIZONTAL`, `VERTICAL`, and `BOTH`.

- Import: `NONE`/`HORIZONTAL`/`VERTICAL`/`BOTH` map directly; a frame without the field imports as `Auto`, so existing files keep the merged behaviour.
- Export: `Auto` writes no field; every other value writes `scrollDirection`. Groups and sections never write it.
- Export writes `scrollBehavior: 'SCROLLS'` on each direct child of a frame with an explicit `HORIZONTAL`, `VERTICAL`, or `BOTH` direction. The outer horizontal path worked in Figma without it, but the nested vertical path did not; the nested case needs the marked direct child.
- This mapping is covered by OpenPencil's own encode/decode and round-trip tests.
- **Live Figma acceptance is verified** for the outer horizontal path. The nested vertical path works once the direct child is marked `SCROLLS` and the website content is an auto-layout frame. A freeform rectangle stack did not scroll in Figma. The fixture is `scratch/handoffs/nested-scroll/figma-acceptance/nested-scroll-corrected.fig`.

## Tests

```bash
bun install
bun run build:packages
bun test packages/core/tests/io/formats/fig/roundtrip/overflow-scroll.test.ts
bun test packages/core/tests/present/scroll.test.ts packages/core/tests/present/nested-scroll.test.ts
bun run test -- tests/e2e/slides/present.spec.ts tests/e2e/slides/nested-scroll.spec.ts
bun run typecheck
bun run lint
bun run check
```

The full unit suite is `bun run test:unit`; the full browser suite is `bun run test`.

## macOS build

Requires the Xcode command line tools and the Rust toolchain pinned in `rust-toolchain.toml` (1.98.1, with `wasm32-unknown-unknown`).

```bash
bun install
bun run build:packages
bun run tauri build
```

For a local unsigned build with ad-hoc signing:

```bash
APPLE_SIGNING_IDENTITY=- bun run tauri build --bundles app -c '{"bundle": {"createUpdaterArtifacts": false}}'
```

The app bundle is written under `target/release/bundle/`. The `.app` itself is under `target/release/bundle/macos/`.

## Linux build

Install the Tauri v2 prerequisites for your distribution, including WebKitGTK 2.40 or newer. On Debian/Ubuntu that is typically:

```bash
sudo apt install build-essential curl wget file \
  libwebkit2gtk-4.1-dev libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev
```

Then install the Rust toolchain from `rust-toolchain.toml` (1.98.1) and run:

```bash
bun install
bun run build:packages
bun run tauri build
```

Linux was not run for this change; the commands above are documented prerequisites, not a verification claim.

## Limitations

- No edge chaining: a frame at its clamp keeps the gesture and moves by zero.
- Rotated scroll frames are not modeled.
- A scroll frame inside an island is not scrolled by the presenter, and an island root takes the wheel.
- Export scrolling, Design JSX authoring, and HTML authoring are not supported.
- Touch gestures, prototype connections, triggers, overlays, and smart animate are out of scope.
- In Figma, the nested vertical path needs its direct child marked `scrollBehavior: 'SCROLLS'` and auto-layout website content; the freeform rectangle stack did not scroll.
- The outer horizontal path works without the child field.
