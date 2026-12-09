import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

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

/** A wheel movement, in slide pixels. */
export interface WheelInput {
  deltaX: number
  deltaY: number
}

/** The wheel movement to scroll by: horizontal when it is larger, otherwise vertical. */
export function wheelDelta(input: WheelInput): number {
  return Math.abs(input.deltaX) > Math.abs(input.deltaY) ? input.deltaX : input.deltaY
}

/** How far each scroll frame's content is scrolled, by the frame that scrolls it. */
export type ScrollState = ReadonlyMap<string, Vector>

/** A wheel gesture after the frame under the pointer took it, clamped to that frame's range. */
export interface ScrollStep {
  /** The frame that received the gesture. */
  frameId: string
  /** What the frame moved by after clamping; zero at an edge. */
  deltaX: number
  deltaY: number
  /** The frame's offsets after the step. */
  x: number
  y: number
}

const EMPTY_SCROLL_STATE: ScrollState = new Map()

/** Whether a frame scrolls its direct children on an explicit axis when presented. */
export function isExplicitScrollFrame(
  node: Pick<SceneNode, 'type' | 'clipsContent' | 'overflowScroll'>
): boolean {
  return clipsChildren(node) && node.overflowScroll !== 'AUTO' && node.overflowScroll !== 'NONE'
}

/**
 * The frames under `rootId` that scroll on an explicit axis, the root included, in drawing order.
 * A hidden frame, and what it holds, is left out.
 */
export function collectScrollFrames(graph: SceneGraph, rootId: string): string[] {
  const root = graph.getNode(rootId)
  if (!root) return []
  const frames: string[] = []
  const visit = (node: SceneNode): void => {
    if (!node.visible) return
    if (isExplicitScrollFrame(node)) frames.push(node.id)
    for (const child of graph.getChildren(node.id)) visit(child)
  }
  visit(root)
  return frames
}

/** How far a frame's direct children reach past it on each axis it scrolls. */
export function scrollRange(graph: SceneGraph, frameId: string): Vector {
  const frame = graph.getNode(frameId)
  if (!frame || !isExplicitScrollFrame(frame)) return { x: 0, y: 0 }
  let right = frame.width
  let bottom = frame.height
  for (const child of graph.getChildren(frameId)) {
    if (!child.visible) continue
    right = Math.max(right, child.x + child.width)
    bottom = Math.max(bottom, child.y + child.height)
  }
  const scrollsX = frame.overflowScroll === 'HORIZONTAL' || frame.overflowScroll === 'BOTH'
  const scrollsY = frame.overflowScroll === 'VERTICAL' || frame.overflowScroll === 'BOTH'
  return {
    x: scrollsX ? right - frame.width : 0,
    y: scrollsY ? bottom - frame.height : 0
  }
}

function contains(rect: Rect, point: Vector): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  )
}

/** How far a scrolled ancestor moves a frame from where its stored position would draw it. */
function ancestorScrollShift(
  graph: SceneGraph,
  rootId: string,
  frameId: string,
  state: ScrollState
): Vector {
  const shift = { x: 0, y: 0 }
  if (frameId === rootId) return shift
  for (
    let parentId = graph.getNode(frameId)?.parentId;
    parentId;
    parentId = graph.getNode(parentId)?.parentId
  ) {
    const offset = state.get(parentId)
    if (offset) {
      shift.x -= offset.x
      shift.y -= offset.y
    }
    if (parentId === rootId) break
  }
  return shift
}

/** Where a scroll frame is drawn in the root's coordinates, its scrolled ancestors included. */
function scrollFrameRect(
  graph: SceneGraph,
  rootId: string,
  frameId: string,
  state: ScrollState
): Rect {
  const frame = graph.getNode(frameId)
  const root = graph.getNode(rootId)
  if (!frame || !root) return { x: 0, y: 0, width: 0, height: 0 }
  const absolute = graph.getAbsolutePosition(frameId)
  const rootAbsolute = graph.getAbsolutePosition(rootId)
  const shift = ancestorScrollShift(graph, rootId, frameId, state)
  return {
    x: absolute.x - rootAbsolute.x + shift.x,
    y: absolute.y - rootAbsolute.y + shift.y,
    width: frame.width,
    height: frame.height
  }
}

function depthUnder(graph: SceneGraph, rootId: string, frameId: string): number {
  let depth = 0
  let current = graph.getNode(frameId)
  while (current && current.id !== rootId && current.parentId) {
    depth++
    current = graph.getNode(current.parentId)
  }
  return depth
}

/**
 * The explicit scroll frames under a slide-local `point`, deepest first. A frame moved by a
 * scrolled ancestor is tested where it is drawn, not at its stored position.
 */
export function scrollChainAt(
  graph: SceneGraph,
  rootId: string,
  point: Vector,
  state: ScrollState = EMPTY_SCROLL_STATE
): string[] {
  const root = graph.getNode(rootId)
  if (!root) return []
  if (!contains({ x: 0, y: 0, width: root.width, height: root.height }, point)) return []
  const frames = collectScrollFrames(graph, rootId)
  const order = new Map(frames.map((id, index) => [id, index]))
  return frames
    .filter((id) => contains(scrollFrameRect(graph, rootId, id, state), point))
    .sort(
      (a, b) =>
        depthUnder(graph, rootId, b) - depthUnder(graph, rootId, a) ||
        (order.get(b) ?? 0) - (order.get(a) ?? 0)
    )
}

/** What a frame scrolls by for a wheel gesture, or null when its axes do not take it. */
function scrollInput(direction: SceneNode['overflowScroll'], wheel: WheelInput): Vector | null {
  const { deltaX, deltaY } = wheel
  if (direction === 'BOTH') {
    return deltaX === 0 && deltaY === 0 ? null : { x: deltaX, y: deltaY }
  }
  const horizontalDominant = Math.abs(deltaX) > Math.abs(deltaY)
  if (direction === 'HORIZONTAL') {
    if (horizontalDominant) return { x: deltaX, y: 0 }
    // A wheel's vertical movement scrolls a horizontal frame, as the one-axis presenter did,
    // whichever way its small horizontal drift points.
    return deltaY !== 0 ? { x: deltaY, y: 0 } : null
  }
  if (direction === 'VERTICAL') {
    return horizontalDominant || deltaY === 0 ? null : { x: 0, y: deltaY }
  }
  return null
}

/**
 * What a wheel gesture scrolls: the deepest explicit scroll frame under the slide-local pointer
 * that takes its axis, with each axis clamped to that frame's range. A frame already at its edge
 * still takes the gesture, so it does not pass to a parent; the pointer is the way out.
 */
export function resolveScrollStep(
  graph: SceneGraph,
  rootId: string,
  point: Vector,
  wheel: WheelInput,
  state: ScrollState = EMPTY_SCROLL_STATE
): ScrollStep | null {
  for (const frameId of scrollChainAt(graph, rootId, point, state)) {
    const frame = graph.getNode(frameId)
    if (!frame) continue
    const input = scrollInput(frame.overflowScroll, wheel)
    if (!input) continue
    const range = scrollRange(graph, frameId)
    const current = state.get(frameId) ?? { x: 0, y: 0 }
    const x = clampScroll(current.x + input.x, range.x)
    const y = clampScroll(current.y + input.y, range.y)
    return { frameId, deltaX: x - current.x, deltaY: y - current.y, x, y }
  }
  return null
}
