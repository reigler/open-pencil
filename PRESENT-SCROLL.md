# Presenting design frames with horizontal overflow scrolling

OpenPencil can present a design frame without making a deck. When that frame clips its content and a direct child is wider than the frame, the presenter scrolls that child horizontally with the wheel or trackpad. The scroll is continuous, stops at both edges, and is clipped by the frame, so the frame itself does not move.

This is a personal-fork feature. It does not add prototype interactions, vertical scrolling, or an explicit overflow property.

## Using it

1. Open a design.
2. Select a top-level frame, or a layer inside it.
3. Click Present in the right sidebar header, beside Share and the preview button.
4. Scroll horizontally with a trackpad, or use a wheel; the larger of the horizontal and vertical deltas is used.
5. Arrow keys change frames. Clicking the presenter advances it. Escape exits.

With nothing selected, Present shows all top-level frames. If the selection resolves to no frame, Present does nothing.

![Presenting a scrolling row](docs/assets/present-scroll.gif)

## Direct-child rule

Only the presented frame's direct children are inspected. The target is the visible direct child with the largest `x + width`; the maximum scroll is that child's right edge minus the frame width. A nested layer that is wider than its parent does not create a scroll target.

Invisible direct children are skipped. A direct child with `x < 0` makes the frame non-scrollable in this version.

## Limitations

- Vertical scrolling is not supported.
- Nested overflow is not inspected.
- A negative direct-child `x` returns no scroll target.
- A live island that is the scrolling row receives the same horizontal offset, so its controls move with the row. The wheel over the island is left to the control through the presenter's `inControl` check. Scrolling must therefore start outside the island; a full-bleed island row has no presenter area from which to start a wheel scroll.
- The scroll position is slide-relative. Resizing the viewport changes the presentation scale but not the scroll position; the maximum is based on scene geometry, not the viewport.
- There is no explicit "Overflow scrolling" property. That optional work is deferred to a separate branch and PR.

## Tests

```bash
bun install
bun run build:packages
bun run test:unit:quick
bun test packages/core/tests/present/scroll.test.ts
bun run test -- tests/e2e/slides/present.spec.ts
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
