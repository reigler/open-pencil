import {
  allowAppBoot,
  APP_BOOT_TIMEOUT_MS,
  expect,
  test,
  useEditorSetup,
  withHeldClock
} from '#tests/e2e/fixtures'
import { deckDriver } from '#tests/helpers/canvas/deck-driver'
import { createSwitch, island, setSwitchBehaviour } from '#tests/helpers/components/behaviours'

const editor = useEditorSetup('/?test', { clock: true })
const deck = deckDriver(() => editor.page)

test.afterEach(async () => {
  await deck.stopPresenting()
  await deck.close()
})

/** The slide on show and the steps of its build played. */
async function where() {
  const status = await deck.presentation()
  return status && { index: status.index, played: status.played }
}

/** A design with frames A and B and a child of B, with B selected. */
function createDesignFrames() {
  return editor.page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const frame = (name: string, x: number, color: { r: number; g: number; b: number }) =>
      store.graph.createNode('FRAME', pageId, {
        name,
        x,
        y: 0,
        width: 720,
        height: 450,
        fills: [{ type: 'SOLID', color: { ...color, a: 1 }, opacity: 1, visible: true }]
      }).id
    const a = frame('A', 0, { r: 0.85, g: 0.9, b: 1 })
    const b = frame('B', 800, { r: 1, g: 0.85, b: 0.7 })
    const child = store.graph.createNode('RECTANGLE', b, {
      name: 'Child',
      x: 40,
      y: 40,
      width: 120,
      height: 120
    }).id
    store.select([b])
    return { a, b, child }
  })
}

/** Takes design frames back out and clears the selection. */
function deleteDesignFrames(ids: string[]) {
  return editor.page.evaluate((ids) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    for (const id of ids) store.graph.deleteNode(id)
    store.select([])
    store.requestRender()
  }, ids)
}

/** A clipped 1440x900 frame holding a 4320x900 row of three 1440-wide frames. */
function createScrollDesign() {
  return editor.page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const fill = (color: { r: number; g: number; b: number }) => [
      { type: 'SOLID' as const, color: { ...color, a: 1 }, opacity: 1, visible: true }
    ]
    const frame = store.graph.createNode('FRAME', pageId, {
      name: 'Scroll',
      x: 0,
      y: 0,
      width: 1440,
      height: 900,
      clipsContent: true,
      fills: fill({ r: 0.9, g: 0.9, b: 0.9 })
    })
    const row = store.graph.createNode('FRAME', frame.id, {
      name: 'Row',
      x: 0,
      y: 0,
      width: 4320,
      height: 900
    })
    const pages = [
      { r: 1, g: 0.78, b: 0.55 },
      { r: 0.55, g: 0.8, b: 1 },
      { r: 0.65, g: 0.9, b: 0.65 }
    ].map(
      (color, index) =>
        store.graph.createNode('FRAME', row.id, {
          name: `Page ${index + 1}`,
          x: index * 1440,
          y: 0,
          width: 1440,
          height: 900,
          fills: fill(color)
        }).id
    )
    const second = store.graph.createNode('FRAME', pageId, {
      name: 'Second',
      x: 1600,
      y: 0,
      width: 720,
      height: 450,
      fills: fill({ r: 0.7, g: 0.5, b: 0.9 })
    }).id
    store.select([frame.id])
    return { frame: frame.id, row: row.id, pages, second }
  })
}

test('a deck plays its steps and slides from the keyboard, goes back, and ends on Escape', async () => {
  const [first] = await deck.open([3])
  await deck.addAnimatedBox(first)
  await deck.select([first])
  await editor.page.getByTestId('slides-present').click()
  await editor.page.getByTestId('slides-present-start').click()
  await expect(editor.page.getByTestId('slides-presentation')).toBeVisible()
  expect(await where()).toEqual({ index: 0, played: 0 })
  await editor.page.keyboard.press('ArrowRight')
  await expect.poll(where).toEqual({ index: 0, played: 1 })
  await editor.page.keyboard.press('Space')
  await expect.poll(where).toEqual({ index: 1, played: 0 })
  await editor.page.keyboard.press('ArrowLeft')
  await expect.poll(where).toEqual({ index: 0, played: 1 })
  await editor.page.keyboard.press('Escape')
  await expect(editor.page.getByTestId('slides-presentation')).toBeHidden()
  expect(await where()).toBeNull()
})

test('a control on a slide stays live while the deck is presented', async () => {
  const [first] = await deck.open([1])
  const ids = await createSwitch(editor.page)
  await setSwitchBehaviour(editor.page, ids.setId)
  await deck.placeOnSlide(ids.instanceId, first, 400, 300)
  await deck.present(first)
  const control = island(editor.page, ids.instanceId).getByRole('switch')
  await expect(control).toHaveAttribute('aria-checked', 'false')
  // It shows where the slide has the layer, the slide as large as fits in the middle.
  const area = await editor.page.getByTestId('slide-islands').boundingBox()
  const box = await control.boundingBox()
  if (!area || !box) throw new Error('Expected the islands and the control to be shown')
  const scale = Math.min(area.width / 1920, area.height / 1080)
  expect(box.x).toBeCloseTo(area.x + (area.width - 1920 * scale) / 2 + 400 * scale, 0)
  expect(box.y).toBeCloseTo(area.y + (area.height - 1080 * scale) / 2 + 300 * scale, 0)
  await control.click()
  await expect(control).toHaveAttribute('aria-checked', 'true')
  // The click worked the control; it did not move the deck on.
  expect(await where()).toEqual({ index: 0, played: 0 })
  // Nor do keys pressed on it.
  await control.press('Space')
  await expect(control).toHaveAttribute('aria-checked', 'false')
  expect(await where()).toEqual({ index: 0, played: 0 })
})

test('a control stays live once a layer beside it has animated away', async () => {
  const [first] = await deck.open([2])
  const ids = await createSwitch(editor.page, { nested: true })
  await setSwitchBehaviour(editor.page, ids.setId)
  await deck.placeOnSlide(ids.islandId, first, 400, 300)
  await deck.addExitingBox(ids.islandId)
  await deck.present(first)
  await editor.page.keyboard.press('ArrowRight')
  await expect.poll(where).toEqual({ index: 0, played: 1 })
  const control = island(editor.page, ids.islandId).getByRole('switch')
  await control.click()
  await expect(control).toHaveAttribute('aria-checked', 'true')
  expect(await where()).toEqual({ index: 0, played: 1 })
  // The layer that left keeps its place in the live island but is not shown again.
  await expect(island(editor.page, ids.islandId).locator('[data-layer="Leaving"]')).toHaveCSS(
    'visibility',
    'hidden'
  )
})

test("the presenter's window shows the notes and moves the deck", async () => {
  const [first] = await deck.open([2])
  await deck.setNotes(first, 'Open with the numbers')
  await deck.select([first])
  await editor.page.getByTestId('slides-present').click()
  const [presenter] = await Promise.all([
    editor.page.context().waitForEvent('page'),
    editor.page.getByTestId('slides-present-notes').click()
  ])
  await expect(presenter.getByTestId('presenter-counter')).toHaveText('1 of 2')
  await expect(presenter.getByTestId('presenter-notes')).toHaveText('Open with the numbers')
  await presenter.keyboard.press('ArrowRight')
  await expect.poll(where).toEqual({ index: 1, played: 0 })
  await expect(presenter.getByTestId('presenter-counter')).toHaveText('2 of 2')
  await presenter.keyboard.press('Escape')
  await expect(editor.page.getByTestId('slides-presentation')).toBeHidden()
  await expect(presenter.getByText('The presentation has ended')).toBeVisible()
  await presenter.close()
})

test("the presenter's window shows each slide's text", async () => {
  const [first] = await deck.open([2])
  await deck.addText(first, 'Hello')
  await deck.select([first])
  await editor.page.getByTestId('slides-present').click()
  const [presenter] = await Promise.all([
    editor.page.context().waitForEvent('page'),
    editor.page.getByTestId('slides-present-notes').click()
  ])
  const picture = presenter.getByTestId('presenter-current')
  // The presenter's window starts an editor of its own.
  allowAppBoot()
  await expect(picture).toBeVisible({ timeout: APP_BOOT_TIMEOUT_MS })
  // The slide is white but for its text: without the text, no pixel of its picture is dark.
  const darkPixels = await picture.evaluate(async (image: HTMLImageElement) => {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D context')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let dark = 0
    for (let at = 0; at < data.length; at += 4) if (data[at] < 64) dark++
    return dark
  })
  expect(darkPixels).toBeGreaterThan(0)
  await presenter.close()
})

test('the Animate tab sets the transition of the slide on the stage', async () => {
  const [first] = await deck.open([2])
  await deck.show(first)
  await editor.page.getByTestId('properties-tab-animate').click()
  await editor.page.getByTestId('animate-add-transition').click()
  await editor.page.locator('[data-property=animate-transition-style]').click()
  await editor.page.getByRole('option', { name: 'Push' }).click()
  await editor.page
    .locator('[data-property=animate-transition-direction]')
    .getByRole('button', { name: 'Up' })
    .click()
  expect(await deck.transitionStyle(first)).toBe('PUSH_FROM_BOTTOM')
  await editor.page.getByTestId('properties-tab-design').click()
})

test('a design presents the selected frame without a deck', async () => {
  const { a, b } = await createDesignFrames()
  try {
    const present = editor.page.getByTestId('slides-present')
    await expect(present).toBeVisible()
    await expect(present).toHaveAttribute('aria-label', 'Present')
    await present.click()
    await expect(editor.page.getByTestId('slides-presentation')).toBeVisible()
    await expect.poll(() => deck.presentation()).toEqual({ index: 0, played: 0, slideIds: [b] })
    await editor.page.keyboard.press('Escape')
    await expect(editor.page.getByTestId('slides-presentation')).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([a, b])
  }
})

test('a design presents the frame holding the selected child', async () => {
  const { a, b, child } = await createDesignFrames()
  try {
    await deck.select([child])
    await editor.page.getByTestId('slides-present').click()
    await expect(editor.page.getByTestId('slides-presentation')).toBeVisible()
    await expect.poll(() => deck.presentation()).toEqual({ index: 0, played: 0, slideIds: [b] })
    await editor.page.keyboard.press('Escape')
    await expect(editor.page.getByTestId('slides-presentation')).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([a, b])
  }
})

test('a clipped design frame scrolls horizontally and clamps at both edges', async () => {
  const { frame, second } = await createScrollDesign()
  try {
    await deck.select([frame])
    await editor.page.getByTestId('slides-present').click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    await expect(root).toHaveAttribute('data-scroll-max', '2880')
    await expect(root).toHaveAttribute('data-scroll-x', '0')

    await editor.page.mouse.move(640, 400)
    await editor.page.mouse.wheel(0, 400)
    await expect
      .poll(async () => Number(await root.getAttribute('data-scroll-x')))
      .toBeGreaterThan(0)
    expect((await deck.presentation())?.index).toBe(0)

    await editor.page.mouse.wheel(0, 10000)
    await expect(root).toHaveAttribute('data-scroll-x', '2880')
    await editor.page.mouse.wheel(0, -10000)
    await expect(root).toHaveAttribute('data-scroll-x', '0')
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second])
  }
})

test('arrow keys change slides and reset the scroll position', async () => {
  const { frame, second } = await createScrollDesign()
  try {
    await deck.select([frame, second])
    await editor.page.getByTestId('slides-present').click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    await expect(root).toHaveAttribute('data-scroll-max', '2880')

    await editor.page.mouse.move(640, 400)
    await editor.page.mouse.wheel(0, 2000)
    await expect
      .poll(async () => Number(await root.getAttribute('data-scroll-x')))
      .toBeGreaterThan(0)

    await editor.page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await deck.presentation())?.index).toBe(1)
    await expect(root).toHaveAttribute('data-scroll-x', '0')
    await expect(root).toHaveAttribute('data-scroll-max', '0')
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second])
  }
})

test('resizing the viewport keeps the slide-relative scroll position', async () => {
  const { frame, second } = await createScrollDesign()
  const fullscreen = await editor.page.evaluateHandle(() => HTMLElement.prototype.requestFullscreen)
  await editor.page.evaluate(() => {
    HTMLElement.prototype.requestFullscreen = () =>
      Promise.reject(new Error('fullscreen is disabled for this resize test'))
  })
  try {
    await deck.select([frame])
    await editor.page.getByTestId('slides-present').click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    await editor.page.mouse.move(640, 400)
    await editor.page.mouse.wheel(0, 640)
    await expect
      .poll(async () => Number(await root.getAttribute('data-scroll-x')))
      .toBeGreaterThan(0)
    const scrolled = Number(await root.getAttribute('data-scroll-x'))

    await editor.page.setViewportSize({ width: 1000, height: 800 })
    await expect(root).toHaveAttribute('data-scroll-x', String(scrolled))
    await expect(root).toHaveAttribute('data-scroll-max', '2880')
    await editor.page.setViewportSize({ width: 1280, height: 800 })
    await expect(root).toHaveAttribute('data-scroll-x', String(scrolled))
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second])
    await editor.page.setViewportSize({ width: 1280, height: 800 })
    await fullscreen.evaluate((restore) => {
      HTMLElement.prototype.requestFullscreen = restore
    })
    await fullscreen.dispose()
  }
})

test('a control inside a scrolling row moves with it and keeps its wheel', async () => {
  const { frame, row, second } = await createScrollDesign()
  const ids = await createSwitch(editor.page, { nested: true })
  await setSwitchBehaviour(editor.page, ids.setId)
  await deck.placeOnSlide(ids.islandId, row, 500, 300)
  try {
    await editor.page.setViewportSize({ width: 1000, height: 800 })
    await deck.select([frame])
    await editor.page.getByTestId('slides-present').click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    const control = island(editor.page, row).getByRole('switch')
    await expect(control).toBeVisible()
    const before = await control.boundingBox()
    if (!before) throw new Error('Expected the control to have a box')

    // The letterbox above the slide is outside the live row, so the wheel reaches the presenter.
    await editor.page.mouse.move(500, 40)
    await editor.page.mouse.wheel(0, 200)
    await expect
      .poll(async () => Number(await root.getAttribute('data-scroll-x')))
      .toBeGreaterThan(0)
    const scrolled = Number(await root.getAttribute('data-scroll-x'))
    const after = await control.boundingBox()
    if (!after) throw new Error('Expected the control to still have a box')
    expect(after.x).toBeLessThan(before.x)
    expect(before.x - after.x).toBeCloseTo(scrolled * Math.min(1000 / 1440, 800 / 900), 0)

    // The wheel over the live control belongs to the control, not the presenter.
    const held = await root.getAttribute('data-scroll-x')
    await editor.page.mouse.move(after.x + after.width / 2, after.y + after.height / 2)
    await editor.page.mouse.wheel(0, 500)
    await expect(root).toHaveAttribute('data-scroll-x', held ?? '0')
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second, ids.setId])
    await editor.page.setViewportSize({ width: 1280, height: 800 })
  }
})

test('a new presentation starts at scroll zero', async () => {
  const { frame, second } = await createScrollDesign()
  try {
    await deck.select([frame])
    const present = editor.page.getByTestId('slides-present')
    await present.click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    await editor.page.mouse.move(640, 400)
    await editor.page.mouse.wheel(0, 500)
    await expect
      .poll(async () => Number(await root.getAttribute('data-scroll-x')))
      .toBeGreaterThan(0)
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()

    await present.click()
    await expect(root).toBeVisible()
    await expect(root).toHaveAttribute('data-scroll-x', '0')
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second])
  }
})

test('clicking the presenter still advances slides', async () => {
  const { frame, second } = await createScrollDesign()
  try {
    await deck.select([frame, second])
    await editor.page.getByTestId('slides-present').click()
    const root = editor.page.getByTestId('slides-presentation')
    await expect(root).toBeVisible()
    await editor.page.mouse.click(640, 400)
    await expect.poll(async () => (await deck.presentation())?.index).toBe(1)
    await expect(root).toHaveAttribute('data-scroll-x', '0')
    await editor.page.keyboard.press('Escape')
    await expect(root).toBeHidden()
  } finally {
    await deck.stopPresenting()
    await deleteDesignFrames([frame, second])
  }
})

test('a design shows a direct Present button', async () => {
  await expect(editor.page.getByTestId('editor-start-preview')).toBeVisible()
  const present = editor.page.getByTestId('slides-present')
  await expect(present).toBeVisible()
  await expect(present).toHaveAttribute('aria-label', 'Present')
})

test("a live control's layers play the slide's timeline at the moment the deck draws", async () => {
  const [first] = await deck.open([1])
  const ids = await createSwitch(editor.page, { nested: true })
  await setSwitchBehaviour(editor.page, ids.setId)
  await deck.placeOnSlide(ids.islandId, first, 400, 300)
  await deck.addFadingGlow(ids.islandId)
  await deck.present(first)
  await expect(island(editor.page, ids.islandId).getByRole('switch')).toBeVisible()
  // Where the glow's track is at a time on the 2 s loop.
  const drawn = (time: number) => {
    const t = time % 2
    if (t >= 1) return 1
    return t < 0.5 ? 1 - t / 0.5 : (t - 0.5) / 0.5
  }
  let lowest = Infinity
  let highest = -Infinity
  await withHeldClock(editor.page, async () => {
    // Samples over more than a whole loop, so the fade is among them wherever they start.
    for (let i = 0; i < 26; i++) {
      // One step to the next moment, drawn once, rather than every frame between.
      await editor.page.clock.fastForward(90)
      const { time, opacity } = await deck.islandLayerAt(ids.islandId, 'Glow')
      expect(time).not.toBeNull()
      expect(opacity).not.toBeNull()
      // The clock stands still, so the layer shows the timeline's time; allow one frame of it.
      expect.soft(Math.abs((opacity ?? 0) - drawn(time ?? 0))).toBeLessThan(0.04)
      lowest = Math.min(lowest, opacity ?? 0)
      highest = Math.max(highest, opacity ?? 0)
    }
  })
  expect(highest - lowest).toBeGreaterThan(0.3)
})
