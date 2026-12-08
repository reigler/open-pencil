import type { SceneGraph } from '@open-pencil/scene-graph'

/** The direct child a presented frame scrolls, and how far it may move. */
export interface ScrollTarget {
  id: string
  max: number
}

/**
 * What a presented frame scrolls horizontally: its widest visible direct child, when the frame
 * clips and that child reaches past its right edge. Only direct children are inspected, and the
 * range is in slide pixels, so the viewport's size does not change it. A negative child x is not
 * scrolled in v1 and makes the frame un-scrollable.
 */
export function resolveScrollTarget(graph: SceneGraph, frameId: string): ScrollTarget | null {
  const frame = graph.getNode(frameId)
  if (!frame || !frame.clipsContent) return null
  let right = frame.width
  let target: { id: string } | null = null
  for (const child of graph.getChildren(frameId)) {
    if (!child.visible) continue
    if (child.x < 0) return null
    const childRight = child.x + child.width
    if (childRight > right) {
      right = childRight
      target = child
    }
  }
  if (!target) return null
  return { id: target.id, max: right - frame.width }
}

/** A horizontal scroll position kept between 0 and `max`. */
export function clampScroll(value: number, max: number): number {
  return Math.max(0, Math.min(max, value))
}

/** The wheel movement to scroll by: horizontal when it is larger, otherwise vertical. */
export function wheelDelta(input: { deltaX: number; deltaY: number }): number {
  return Math.abs(input.deltaX) > Math.abs(input.deltaY) ? input.deltaX : input.deltaY
}
