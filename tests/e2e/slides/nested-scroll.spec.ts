import * as v from 'valibot'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import { expect, test, useEditorSetupWithClear } from '#tests/e2e/fixtures'
import { deckDriver } from '#tests/helpers/canvas/deck-driver'

const editor = useEditorSetupWithClear('/?test')
const deck = deckDriver(() => editor.page)

/** The explicit offsets the presenter publishes for its tests. */
const offsetsSchema = v.record(v.string(), v.object({ x: v.number(), y: v.number() }))
type Offsets = v.InferOutput<typeof offsetsSchema>

/** The viewport the fixture uses, and this 1440x900 slide, share a 16:10 shape. */
const SLIDE_SCALE = Math.min(1280 / 1440, 800 / 900)

test.afterEach(async () => {
  await deck.stopPresenting()
})

/** A 1440x900 frame scrolling horizontally, with a 600x700 frame scrolling vertically inside it. */
function createNestedDesign() {
  return editor.page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const fill = (r: number, g: number, b: number) => [
      { type: 'SOLID' as const, color: { r, g, b, a: 1 }, opacity: 1, visible: true }
    ]
    const outer = store.graph.createNode('FRAME', pageId, {
      name: 'Outer',
      x: 0,
      y: 0,
      width: 1440,
      height: 900,
      clipsContent: true,
      overflowScroll: 'HORIZONTAL',
      fills: fill(0.92, 0.92, 0.94)
    })
    const row = store.graph.createNode('FRAME', outer.id, {
      name: 'Row',
      x: 0,
      y: 0,
      width: 4320,
      height: 900
    })
    const inner = store.graph.createNode('FRAME', row.id, {
      name: 'Inner',
      x: 100,
      y: 100,
      width: 600,
      height: 700,
      clipsContent: true,
      overflowScroll: 'VERTICAL',
      fills: fill(0.98, 0.95, 0.88)
    })
    store.graph.createNode('RECTANGLE', inner.id, {
      name: 'Long',
      x: 0,
      y: 0,
      width: 600,
      height: 2000,
      fills: fill(1, 0.7, 0.4)
    })
    const second = store.graph.createNode('FRAME', pageId, {
      name: 'Second',
      x: 1600,
      y: 0,
      width: 720,
      height: 450,
      fills: fill(0.7, 0.5, 0.9)
    })
    store.select([outer.id])
    return { outer: outer.id, row: row.id, inner: inner.id, second: second.id }
  })
}

async function present(ids: string[]) {
  await editor.page.evaluate((ids) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.select(ids)
    store.requestRender()
  }, ids)
  await editor.page.getByTestId('slides-present').click()
  await expect(editor.page.getByTestId('slides-presentation')).toBeVisible()
}

/** Moves the pointer to a point in the slide's own coordinates. */
async function move(x: number, y: number) {
  await editor.page.mouse.move(x * SLIDE_SCALE, y * SLIDE_SCALE)
}

async function offsets(): Promise<Offsets> {
  const raw = await editor.page.getByTestId('slides-presentation').getAttribute('data-scroll-state')
  if (!raw) return {}
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), offsetsSchema), raw)
  return parsed.success ? parsed.output : {}
}

async function offset(id: string): Promise<Vector> {
  return (await offsets())[id] ?? { x: 0, y: 0 }
}

test('a vertical wheel over the inner frame scrolls only it', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(400, 400)
  await editor.page.mouse.wheel(0, 100)

  await expect.poll(async () => (await offset(ids.inner)).y).toBeGreaterThan(0)
  expect((await offset(ids.outer)).x).toBe(0)
  await editor.page.keyboard.press('Escape')
})

test('a horizontal gesture over the inner frame moves the outer frame', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(400, 400)
  await editor.page.mouse.wheel(100, 0)

  await expect.poll(async () => (await offset(ids.outer)).x).toBeGreaterThan(0)
  expect((await offset(ids.inner)).y).toBe(0)
  await editor.page.keyboard.press('Escape')
})

test('a vertical wheel outside the inner frame moves the outer frame horizontally', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(1000, 400)
  await editor.page.mouse.wheel(0, 100)

  await expect.poll(async () => (await offset(ids.outer)).x).toBeGreaterThan(0)
  expect((await offset(ids.inner)).y).toBe(0)
  await editor.page.keyboard.press('Escape')
})

test('a diagonal gesture outside the inner frame moves the outer frame horizontally', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(1000, 400)
  await editor.page.mouse.wheel(10, 100)

  await expect.poll(async () => (await offset(ids.outer)).x).toBeGreaterThan(0)
  expect((await offset(ids.inner)).y).toBe(0)
  await editor.page.keyboard.press('Escape')
})

test('a diagonal gesture over the inner frame scrolls it vertically', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(400, 400)
  await editor.page.mouse.wheel(10, 100)

  await expect.poll(async () => (await offset(ids.inner)).y).toBeGreaterThan(0)
  expect((await offset(ids.outer)).x).toBe(0)
  await editor.page.keyboard.press('Escape')
})

test('an inner frame at its edge keeps the gesture and does not move the outer frame', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer])
  await move(400, 400)
  await editor.page.mouse.wheel(0, 10000)
  await expect.poll(async () => (await offset(ids.inner)).y).toBe(1300)

  const root = editor.page.getByTestId('slides-presentation')
  const before = await offset(ids.inner)
  await editor.page.mouse.wheel(0, 100)
  expect(await offset(ids.inner)).toEqual(before)
  expect((await offset(ids.outer)).x).toBe(0)
  await expect(root).toHaveAttribute('data-scroll-x', '0')
  await editor.page.keyboard.press('Escape')
})

test('an AUTO outer frame keeps its horizontal path under an explicit inner frame', async () => {
  const ids = await createNestedDesign()
  await editor.page.evaluate((id) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.updateNode(id, { overflowScroll: 'AUTO' })
  }, ids.outer)
  await present([ids.outer])
  const root = editor.page.getByTestId('slides-presentation')

  await move(400, 400)
  await editor.page.mouse.wheel(100, 0)
  await expect.poll(async () => Number(await root.getAttribute('data-scroll-x'))).toBeGreaterThan(0)
  expect((await offset(ids.inner)).y).toBe(0)
  expect((await offset(ids.outer)).x).toBe(0)

  await editor.page.mouse.wheel(0, 100)
  await expect.poll(async () => (await offset(ids.inner)).y).toBeGreaterThan(0)
  await editor.page.keyboard.press('Escape')
})

test('changing slides resets the explicit and AUTO scroll positions', async () => {
  const ids = await createNestedDesign()
  await present([ids.outer, ids.second])
  await move(400, 400)
  await editor.page.mouse.wheel(0, 300)
  await expect.poll(async () => (await offset(ids.inner)).y).toBeGreaterThan(0)

  await editor.page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await deck.presentation())?.index).toBe(1)
  const root = editor.page.getByTestId('slides-presentation')
  await expect(root).toHaveAttribute('data-scroll-state', '{}')
  await expect(root).toHaveAttribute('data-scroll-x', '0')
  await editor.page.keyboard.press('Escape')
})
