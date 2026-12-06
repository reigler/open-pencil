<script setup lang="ts">
import { useElementSize, useEventListener, useFullscreen } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { computed, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { slideIslandRoots, type CanvasView, type EditorState } from '@open-pencil/core'
import { clampScroll, placeSlide, resolveScrollTarget, wheelDelta } from '@open-pencil/core/present'
import { SlideIslands } from '@open-pencil/vue/canvas'
import { useCanvas } from '@open-pencil/vue/canvas/surface'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { usePresenterLink } from '@/app/editor/present/link'

/**
 * A deck being presented, filling the screen: its own canvas draws the slide on show and the
 * motion between steps and slides. Keys and clicks move through the deck; Escape, or leaving full
 * screen, ends it.
 */
const store = useEditorStore()
const messages = useMessages('slides')
const root = useTemplateRef<HTMLElement>('root')
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')

const status = computed(() => store.state.presentation)
const { width, height } = useElementSize(root)

/** How far the presented frame's overflowing direct child is scrolled to the left. */
const scrollX = ref(0)
const scrollTarget = computed(() => {
  const current = status.value
  const slideId = current?.slideIds[current.index]
  return slideId ? resolveScrollTarget(store.graph, slideId) : null
})

// A new slide or presentation starts at its left edge, and stopping clears the position too.
watch([() => status.value?.id, () => status.value?.index, () => status.value?.slideIds], () => {
  scrollX.value = 0
})

/**
 * Layers the build keeps off the slide for now, those it has not brought on and those it took
 * off: islands draw them transparent, as the canvas leaves them out, and stay live around them.
 */
const faded = computed(() => {
  void status.value?.played
  void status.value?.index
  return new Set(
    [...store.presentationScene().layers].flatMap(([id, frame]) =>
      frame.opacity === 0 ? [id] : []
    )
  )
})
/**
 * The slide on show's layers that hold controls, run as live islands while nothing moves, unless
 * the build keeps the whole layer off the slide. While a step or a transition moves, the canvas
 * draws them, so they move with the rest.
 */
const islands = computed(() => {
  const current = status.value
  const slideId = current?.slideIds[current.index]
  if (!current || current.moving || !slideId) return []
  const off = faded.value
  const target = scrollTarget.value
  return slideIslandRoots(store.graph, slideId).flatMap((id) => {
    const node = store.graph.getNode(id)
    if (!node || off.has(id)) return []
    // Island roots are the slide's direct children, so the only one inside the target is the
    // target itself; its whole layer moves with the scrolled row, controls included.
    const x = node.x - (target?.id === id ? scrollX.value : 0)
    return [{ id, x, y: node.y }]
  })
})
const islandIds = computed(() => new Set(islands.value.map((island) => island.id)))
const placement = computed(() => {
  const current = status.value
  const slide = current && store.graph.getNode(current.slideIds[current.index] ?? '')
  return slide
    ? placeSlide(slide.width, slide.height, width.value, height.value)
    : { x: 0, y: 0, scale: 1 }
})

const view: CanvasView = {
  id: 'present',
  scene: () => {
    const scene = store.presentationScene()
    const target = scrollTarget.value
    if (!target) return { ...scene, islands: islandIds.value }
    // Only the overflowing child moves; the slide and its clip stay where they are.
    const layers = new Map(scene.layers)
    const layer = layers.get(target.id)
    layers.set(target.id, {
      x: (layer?.x ?? 0) - scrollX.value,
      y: layer?.y ?? 0,
      opacity: layer?.opacity ?? 1
    })
    return { ...scene, layers, islands: islandIds.value }
  }
}
/** The editor's state with this canvas's view; its pan and zoom go unused. */
const getRenderState = (): EditorState => ({ ...store.state, canvasView: view })

usePresenterLink(store)

// The canvas sizes only itself: the editor's own viewport stays as it was.
useCanvas(canvasRef, store, { showRulers: false, getRenderState, onViewportResize: noop })

const counter = computed(() =>
  status.value
    ? messages.value.presentedSlide({
        number: String(status.value.index + 1),
        total: String(status.value.slideIds.length)
      })
    : ''
)

const { isFullscreen, enter, exit } = useFullscreen(root)
let wasFullscreen = false
onMounted(() => {
  // A browser may refuse full screen; the deck then fills the window.
  enter().catch(noop)
  root.value?.focus()
})
watch(isFullscreen, (full) => {
  if (full) wasFullscreen = true
  else if (wasFullscreen) store.stopPresenting()
})
/**
 * The deck ends when another tab comes to the front, as the presenter window is told, rather than
 * coming back without the gesture full screen needs; leaving full screen first ends it too.
 */
function leave() {
  if (isFullscreen.value) exit().catch(noop)
  if (store.state.presentation) store.stopPresenting()
}
onUnmounted(leave)
onDeactivated(leave)

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'])
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'])

// The window's keys, before anything else hears them: the menu that started the deck hands focus
// back to its button, and the editor behind the deck takes no keys while it shows.
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (inControl(event)) return
    if (NEXT_KEYS.has(event.key)) store.presentNext()
    else if (PREVIOUS_KEYS.has(event.key)) store.presentPrevious()
    else if (event.key === 'Home') store.presentSlide(0)
    else if (event.key === 'End') store.presentSlide((status.value?.slideIds.length ?? 1) - 1)
    else if (event.key === 'Escape') store.stopPresenting()
    else return
    event.preventDefault()
    event.stopPropagation()
  },
  { capture: true }
)

/**
 * Whether an event belongs to a live control on the slide or to a button of the presentation,
 * which take their own keys. Focus left on the editor's buttons behind the deck does not count.
 */
function inControl(event: Event): boolean {
  return event
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        (target.dataset.testId === 'slide-islands' ||
          (target.tagName === 'BUTTON' && Boolean(root.value?.contains(target))))
    )
}

function onPointerDown(event: PointerEvent) {
  if (inControl(event)) return
  if (event.button === 0) store.presentNext()
  else if (event.button === 2) store.presentPrevious()
}

/** Scrolls the presented frame's overflowing child; without a target the wheel keeps its default. */
function onWheel(event: WheelEvent) {
  if (inControl(event)) return
  const target = scrollTarget.value
  if (!target) return
  const scale = placement.value.scale
  if (!scale) return
  scrollX.value = clampScroll(scrollX.value + wheelDelta(event) / scale, target.max)
  store.requestRepaint()
  event.preventDefault()
}
</script>

<template>
  <div
    ref="root"
    tabindex="-1"
    dir="ltr"
    role="application"
    :aria-label="counter"
    data-test-id="slides-presentation"
    :data-scroll-x="scrollX"
    :data-scroll-max="scrollTarget?.max ?? 0"
    class="fixed inset-0 z-50 bg-black outline-none"
    @wheel="onWheel"
    @pointerdown="onPointerDown"
    @contextmenu.prevent
  >
    <canvas ref="canvas" class="block size-full" />
    <SlideIslands
      v-if="islands.length > 0"
      :islands="islands"
      :faded="faded"
      :placement="placement"
      :revision="0"
    />
    <button
      type="button"
      :aria-label="messages.exitPresentation"
      class="sr-only"
      @click="store.stopPresenting()"
    />
  </div>
</template>
