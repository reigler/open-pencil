import { describe, expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import { clampScroll, resolveScrollTarget, wheelDelta } from '@open-pencil/core/present'

function design() {
  const graph = createDocumentGraph('design', 'light')
  const pageId = graph.getPages()[0].id
  const frame = graph.createNode('FRAME', pageId, {
    name: 'Frame',
    width: 100,
    height: 100,
    clipsContent: true
  })
  return { graph, pageId, frame }
}

describe('resolving a scroll target', () => {
  test('a frame that does not clip has none', () => {
    const { graph, frame } = design()
    graph.updateNode(frame.id, { clipsContent: false })
    graph.createNode('RECTANGLE', frame.id, { x: 0, width: 300, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toBeNull()
  })

  test('a clipped frame whose children fit has none', () => {
    const { graph, frame } = design()
    graph.createNode('RECTANGLE', frame.id, { x: 0, width: 100, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toBeNull()
  })

  test('one child reaching past the right edge sets the scroll range', () => {
    const { graph, frame } = design()
    const wide = graph.createNode('RECTANGLE', frame.id, { x: 20, width: 280, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toEqual({ id: wide.id, max: 200 })
  })

  test('the direct child reaching furthest right wins', () => {
    const { graph, frame } = design()
    graph.createNode('RECTANGLE', frame.id, { x: 0, width: 200, height: 100 })
    const wider = graph.createNode('RECTANGLE', frame.id, { x: 100, width: 300, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toEqual({ id: wider.id, max: 300 })
  })

  test('a nested child does not count, only direct children do', () => {
    const { graph, frame } = design()
    const child = graph.createNode('FRAME', frame.id, { x: 0, width: 50, height: 100 })
    graph.createNode('RECTANGLE', child.id, { x: 0, width: 500, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toBeNull()
  })

  test('a child starting left of the frame is not scrolled in v1', () => {
    const { graph, frame } = design()
    graph.createNode('RECTANGLE', frame.id, { x: -1, width: 500, height: 100 })
    expect(resolveScrollTarget(graph, frame.id)).toBeNull()
  })

  test('an invisible child is skipped', () => {
    const { graph, frame } = design()
    const hidden = graph.createNode('RECTANGLE', frame.id, {
      x: 0,
      width: 500,
      height: 100,
      visible: false
    })
    const visible = graph.createNode('RECTANGLE', frame.id, {
      x: 0,
      width: 150,
      height: 100
    })
    expect(resolveScrollTarget(graph, frame.id)).toEqual({ id: visible.id, max: 50 })
    graph.updateNode(hidden.id, { visible: true })
    expect(resolveScrollTarget(graph, frame.id)).toEqual({ id: hidden.id, max: 400 })
  })
})

describe('clamping a scroll position', () => {
  test('stays between the left edge and the maximum', () => {
    expect(clampScroll(-20, 200)).toBe(0)
    expect(clampScroll(80, 200)).toBe(80)
    expect(clampScroll(280, 200)).toBe(200)
  })
})

describe('reading a wheel delta', () => {
  test('uses the larger axis and falls back to vertical', () => {
    expect(wheelDelta({ deltaX: 40, deltaY: 10 })).toBe(40)
    expect(wheelDelta({ deltaX: 10, deltaY: 40 })).toBe(40)
    expect(wheelDelta({ deltaX: 20, deltaY: -20 })).toBe(-20)
  })
})
