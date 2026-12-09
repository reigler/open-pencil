import type { NodeType } from '@open-pencil/scene-graph'

import { expect, test, useEditorSetupWithClear } from '#tests/e2e/fixtures'
import { deckDriver } from '#tests/helpers/canvas/deck-driver'
import { getSelectedNode } from '#tests/helpers/store'

const editor = useEditorSetupWithClear('/?test')
const deck = deckDriver(() => editor.page)

const scrollControl = () => editor.page.getByRole('combobox', { name: 'Scroll' })

async function selectOverflow(label: string) {
  await scrollControl().click()
  await editor.page.getByRole('option', { name: label, exact: true }).click()
}

async function overflowScroll(): Promise<string | undefined> {
  return (await getSelectedNode(editor.page))?.overflowScroll
}

async function selectNode(id: string) {
  await editor.page.evaluate((id) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.select([id])
    store.requestRender()
  }, id)
}

test('the Scroll control appears for clipping layers only', async () => {
  const ids = await editor.page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const make = (type: NodeType) =>
      store.graph.createNode(type, pageId, { name: type.toLowerCase(), width: 100, height: 100 }).id
    const component = make('COMPONENT')
    const instance = store.graph.createInstance(component, pageId)?.id
    if (!instance) throw new Error('Missing instance')
    const group = make('GROUP')
    store.graph.createNode('RECTANGLE', group, { width: 10, height: 10 })
    return {
      frame: make('FRAME'),
      component,
      set: make('COMPONENT_SET'),
      instance,
      group,
      text: make('TEXT')
    }
  })

  for (const id of [ids.frame, ids.component, ids.set, ids.instance]) {
    await selectNode(id)
    await expect(scrollControl()).toBeVisible()
  }
  for (const id of [ids.group, ids.text]) {
    await selectNode(id)
    await expect(scrollControl()).toHaveCount(0)
  }
})

test('the Scroll control appears for a slide', async () => {
  const [slide] = await deck.open([1])
  try {
    await deck.select([slide])
    await expect(scrollControl()).toBeVisible()
    await expect(scrollControl()).toBeEnabled()
  } finally {
    await deck.close()
  }
})

test('the Scroll control writes each direction as one undo step', async () => {
  await editor.canvas.clearCanvas()
  await editor.canvas.pressKey('f')
  await editor.canvas.drag(100, 100, 300, 300)
  await editor.canvas.waitForRender()
  expect(await overflowScroll()).toBe('AUTO')

  for (const [label, value] of [
    ['None', 'NONE'],
    ['Horizontal', 'HORIZONTAL'],
    ['Vertical', 'VERTICAL'],
    ['Both', 'BOTH']
  ] as const) {
    await selectOverflow(label)
    await expect.poll(overflowScroll).toBe(value)
    await editor.canvas.pressKey('Meta+z')
    await expect.poll(overflowScroll).toBe('AUTO')
  }

  // Auto writes the default back, and its undo returns the direction it replaced.
  await selectOverflow('Both')
  await expect.poll(overflowScroll).toBe('BOTH')
  await selectOverflow('Auto')
  await expect.poll(overflowScroll).toBe('AUTO')
  await editor.canvas.pressKey('Meta+z')
  await expect.poll(overflowScroll).toBe('BOTH')
})

test('Clip content off disables the control and keeps its direction', async () => {
  await editor.canvas.clearCanvas()
  await editor.canvas.pressKey('f')
  await editor.canvas.drag(100, 100, 300, 300)
  await editor.canvas.waitForRender()
  await selectOverflow('Vertical')
  await expect.poll(overflowScroll).toBe('VERTICAL')

  const clip = editor.page.getByTestId('clip-content-checkbox')
  await clip.click()
  await editor.canvas.waitForRender()
  await expect(scrollControl()).toBeVisible()
  await expect(scrollControl()).toBeDisabled()
  expect(await overflowScroll()).toBe('VERTICAL')

  await clip.click()
  await editor.canvas.waitForRender()
  await expect(scrollControl()).toBeEnabled()
  expect(await overflowScroll()).toBe('VERTICAL')
  await expect(scrollControl()).toContainText('Vertical')
})
