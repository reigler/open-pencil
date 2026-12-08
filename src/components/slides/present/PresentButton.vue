<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { openPresenterWindow } from '@/app/editor/present/window'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'

/**
 * Presents a deck from the slide on the stage or the one selected, or from its start. In a design,
 * presents the frames holding the selected layers, or all top-level frames when nothing is selected.
 */
const store = useEditorStore()
const profile = computed(() => resolveEditorProfile(store.state))
const deck = computed(() => profile.value.filmstrip)
const presentsFrames = computed(() => profile.value.presentFrames)
const messages = useMessages('slides')
const menuUI = menu()

/** Presents the selected design frames, or every top-level frame when nothing is selected. */
function presentDesignFrames() {
  store.presentFrames(store.state.selectedIds)
}

/** The slide being worked on: the one on the stage, else the first selected slide. */
function currentSlide(): string | null {
  if (store.state.focusedSlideId) return store.state.focusedSlideId
  for (const id of store.state.selectedIds) if (store.graph.getNode(id)?.type === 'SLIDE') return id
  return null
}

/** Presents with the presenter's window beside the deck. */
function presentWithNotes() {
  if (!store.present(currentSlide())) return
  const presentation = store.state.presentation
  if (presentation) openPresenterWindow(presentation.id, messages.value.presenterView)
}
</script>

<template>
  <AppDropdownMenuRoot v-if="deck">
    <DropdownMenuTrigger as-child>
      <IconButton :label="messages.present" data-test-id="slides-present">
        <icon-lucide-presentation class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent side="bottom" align="end" :side-offset="4" :class="menuUI.content()">
        <DropdownMenuItem
          :class="menuUI.item({ justify: 'start' })"
          data-test-id="slides-present-current"
          @select="store.present(currentSlide())"
        >
          <icon-lucide-presentation :class="menuUI.icon()" />
          {{ messages.present }}
        </DropdownMenuItem>
        <DropdownMenuItem
          :class="menuUI.item({ justify: 'start' })"
          data-test-id="slides-present-start"
          @select="store.present()"
        >
          <icon-lucide-skip-back :class="menuUI.icon()" />
          {{ messages.presentFromStart }}
        </DropdownMenuItem>
        <DropdownMenuItem
          :class="menuUI.item({ justify: 'start' })"
          data-test-id="slides-present-notes"
          @select="presentWithNotes"
        >
          <icon-lucide-notebook-text :class="menuUI.icon()" />
          {{ messages.presentWithNotes }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
  <IconButton
    v-else-if="presentsFrames"
    :label="messages.present"
    data-test-id="slides-present"
    @click="presentDesignFrames"
  >
    <icon-lucide-presentation class="size-3.5" />
  </IconButton>
</template>
