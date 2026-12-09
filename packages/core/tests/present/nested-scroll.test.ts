import { describe, expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import {
  collectScrollFrames,
  isExplicitScrollFrame,
  resolveScrollStep,
  resolveScrollTarget,
  scrollChainAt,
  scrollRange
} from '@open-pencil/core/present'

/** A horizontal outer frame holding a row that holds a vertical inner frame. */
function nestedDesign() {
  const graph = createDocumentGraph('design', 'light')
  const pageId = graph.getPages()[0].id
  const outer = graph.createNode('FRAME', pageId, {
    name: 'Outer',
    x: 0,
    y: 0,
    width: 200,
    height: 200,
    clipsContent: true,
    overflowScroll: 'HORIZONTAL'
  })
  const row = graph.createNode('FRAME', outer.id, {
    name: 'Row',
    x: 0,
    y: 0,
    width: 600,
    height: 200
  })
  const inner = graph.createNode('FRAME', row.id, {
    name: 'Inner',
    x: 100,
    y: 0,
    width: 200,
    height: 400,
    clipsContent: true,
    overflowScroll: 'VERTICAL'
  })
  graph.createNode('RECTANGLE', inner.id, {
    name: 'Content',
    x: 0,
    y: 0,
    width: 200,
    height: 800
  })
  return { graph, outer, row, inner }
}

describe('collecting explicit scroll frames', () => {
  test('takes clipped frames with an axis, and leaves Auto, None, and unclipped frames alone', () => {
    const { graph, outer, inner } = nestedDesign()
    const auto = graph.createNode('FRAME', outer.id, {
      name: 'Auto',
      width: 200,
      height: 200,
      clipsContent: true,
      overflowScroll: 'AUTO'
    })
    const none = graph.createNode('FRAME', outer.id, {
      name: 'None',
      width: 200,
      height: 200,
      clipsContent: true,
      overflowScroll: 'NONE'
    })
    const unclipped = graph.createNode('FRAME', outer.id, {
      name: 'Unclipped',
      width: 200,
      height: 200,
      clipsContent: false,
      overflowScroll: 'BOTH'
    })

    expect(collectScrollFrames(graph, outer.id)).toEqual([outer.id, inner.id])
    for (const node of [auto, none, unclipped]) {
      expect(isExplicitScrollFrame(node)).toBe(false)
    }
    expect(isExplicitScrollFrame(outer)).toBe(true)
    expect(isExplicitScrollFrame(inner)).toBe(true)
  })

  test('ranges count every visible direct child on the frame’s axes', () => {
    const { graph, outer, inner } = nestedDesign()
    expect(scrollRange(graph, outer.id)).toEqual({ x: 400, y: 0 })
    expect(scrollRange(graph, inner.id)).toEqual({ x: 0, y: 400 })
  })
})

describe('resolving the scroll chain at a point', () => {
  test('runs from the deepest frame under the pointer to the outer one', () => {
    const { graph, outer, inner } = nestedDesign()
    expect(scrollChainAt(graph, outer.id, { x: 150, y: 50 })).toEqual([inner.id, outer.id])
  })

  test('leaves the inner frame out when the pointer is outside it', () => {
    const { graph, outer } = nestedDesign()
    expect(scrollChainAt(graph, outer.id, { x: 50, y: 50 })).toEqual([outer.id])
  })

  test('finds no frame outside the presented frame', () => {
    const { graph, outer } = nestedDesign()
    expect(scrollChainAt(graph, outer.id, { x: 250, y: 50 })).toEqual([])
  })

  test('tests a frame where a scrolled ancestor drew it', () => {
    const { graph, outer, inner } = nestedDesign()
    expect(scrollChainAt(graph, outer.id, { x: 50, y: 50 })).toEqual([outer.id])

    const state = new Map([[outer.id, { x: 100, y: 0 }]])
    expect(scrollChainAt(graph, outer.id, { x: 50, y: 50 }, state)).toEqual([inner.id, outer.id])
  })
})

describe('picking the frame for a wheel gesture', () => {
  test('a vertical gesture over the inner frame stays there', () => {
    const { graph, outer, inner } = nestedDesign()
    expect(
      resolveScrollStep(graph, outer.id, { x: 150, y: 50 }, { deltaX: 0, deltaY: 100 })
    ).toEqual({ frameId: inner.id, deltaX: 0, deltaY: 100, x: 0, y: 100 })
  })

  test('a horizontal gesture over the vertical frame falls through to the outer one', () => {
    const { graph, outer } = nestedDesign()
    expect(
      resolveScrollStep(graph, outer.id, { x: 150, y: 50 }, { deltaX: 100, deltaY: 0 })
    ).toEqual({ frameId: outer.id, deltaX: 100, deltaY: 0, x: 100, y: 0 })
  })

  test('a vertical wheel outside the inner frame scrolls the outer frame horizontally', () => {
    const { graph, outer } = nestedDesign()
    expect(
      resolveScrollStep(graph, outer.id, { x: 50, y: 50 }, { deltaX: 0, deltaY: 100 })
    ).toEqual({ frameId: outer.id, deltaX: 100, deltaY: 0, x: 100, y: 0 })
  })

  test('a diagonal gesture maps vertical movement to a horizontal frame', () => {
    const { graph, outer } = nestedDesign()
    for (const deltaX of [10, -10]) {
      expect(resolveScrollStep(graph, outer.id, { x: 50, y: 50 }, { deltaX, deltaY: 100 })).toEqual(
        { frameId: outer.id, deltaX: 100, deltaY: 0, x: 100, y: 0 }
      )
    }
  })

  test('a frame scrolling both axes takes both deltas in one gesture', () => {
    const graph = createDocumentGraph('design', 'light')
    const pageId = graph.getPages()[0].id
    const frame = graph.createNode('FRAME', pageId, {
      name: 'Both',
      width: 100,
      height: 100,
      clipsContent: true,
      overflowScroll: 'BOTH'
    })
    graph.createNode('RECTANGLE', frame.id, { width: 300, height: 300 })

    expect(
      resolveScrollStep(graph, frame.id, { x: 50, y: 50 }, { deltaX: 30, deltaY: 40 })
    ).toEqual({ frameId: frame.id, deltaX: 30, deltaY: 40, x: 30, y: 40 })
  })
})

describe('clamping a step', () => {
  test('stops a horizontal frame at both edges', () => {
    const { graph, outer } = nestedDesign()
    expect(
      resolveScrollStep(graph, outer.id, { x: 50, y: 50 }, { deltaX: -100, deltaY: 0 })
    ).toEqual({ frameId: outer.id, deltaX: 0, deltaY: 0, x: 0, y: 0 })

    const nearly = new Map([[outer.id, { x: 350, y: 0 }]])
    expect(
      resolveScrollStep(graph, outer.id, { x: 50, y: 50 }, { deltaX: 100, deltaY: 0 }, nearly)
    ).toEqual({ frameId: outer.id, deltaX: 50, deltaY: 0, x: 400, y: 0 })

    const atEdge = new Map([[outer.id, { x: 400, y: 0 }]])
    expect(
      resolveScrollStep(graph, outer.id, { x: 50, y: 50 }, { deltaX: 100, deltaY: 0 }, atEdge)
    ).toEqual({ frameId: outer.id, deltaX: 0, deltaY: 0, x: 400, y: 0 })
  })

  test('stops a vertical frame at both edges', () => {
    const { graph, outer, inner } = nestedDesign()
    expect(
      resolveScrollStep(graph, outer.id, { x: 150, y: 50 }, { deltaX: 0, deltaY: -100 })
    ).toEqual({ frameId: inner.id, deltaX: 0, deltaY: 0, x: 0, y: 0 })

    const nearly = new Map([[inner.id, { x: 0, y: 350 }]])
    expect(
      resolveScrollStep(graph, outer.id, { x: 150, y: 50 }, { deltaX: 0, deltaY: 100 }, nearly)
    ).toEqual({ frameId: inner.id, deltaX: 0, deltaY: 50, x: 0, y: 400 })

    const atEdge = new Map([[inner.id, { x: 0, y: 400 }]])
    expect(
      resolveScrollStep(graph, outer.id, { x: 150, y: 50 }, { deltaX: 0, deltaY: 100 }, atEdge)
    ).toEqual({ frameId: inner.id, deltaX: 0, deltaY: 0, x: 0, y: 400 })
  })

  test('a frame at its edge keeps the gesture instead of passing it to an outer frame', () => {
    const graph = createDocumentGraph('design', 'light')
    const pageId = graph.getPages()[0].id
    const outer = graph.createNode('FRAME', pageId, {
      name: 'Outer',
      width: 200,
      height: 200,
      clipsContent: true,
      overflowScroll: 'HORIZONTAL'
    })
    const row = graph.createNode('FRAME', outer.id, { width: 600, height: 200 })
    const inner = graph.createNode('FRAME', row.id, {
      name: 'Inner',
      x: 50,
      y: 50,
      width: 200,
      height: 200,
      clipsContent: true,
      overflowScroll: 'HORIZONTAL'
    })
    graph.createNode('RECTANGLE', inner.id, { width: 500, height: 200 })

    const state = new Map([[inner.id, { x: 300, y: 0 }]])
    expect(
      resolveScrollStep(graph, outer.id, { x: 100, y: 100 }, { deltaX: 100, deltaY: 0 }, state)
    ).toEqual({ frameId: inner.id, deltaX: 0, deltaY: 0, x: 300, y: 0 })
  })
})

describe('the merged Auto path', () => {
  test('stays out of the explicit chain and keeps its own target', () => {
    const graph = createDocumentGraph('design', 'light')
    const pageId = graph.getPages()[0].id
    const auto = graph.createNode('FRAME', pageId, {
      name: 'Auto',
      width: 100,
      height: 100,
      clipsContent: true,
      overflowScroll: 'AUTO'
    })
    graph.createNode('RECTANGLE', auto.id, { x: 0, y: 0, width: 300, height: 100 })

    expect(collectScrollFrames(graph, auto.id)).toEqual([])
    expect(
      resolveScrollStep(graph, auto.id, { x: 50, y: 50 }, { deltaX: 0, deltaY: 100 })
    ).toBeNull()
    expect(resolveScrollTarget(graph, auto.id)).not.toBeNull()
  })
})
