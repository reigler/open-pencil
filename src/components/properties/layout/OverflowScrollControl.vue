<script setup lang="ts">
import { computed } from 'vue'

import type { OverflowScroll } from '@open-pencil/scene-graph'
import { MIXED } from '@open-pencil/vue/controls/node-props'
import { useSelectionLayout } from '@open-pencil/vue/controls/selection-layout'
import { useMessages } from '@open-pencil/vue/i18n'

import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

/**
 * Which axes a clipping frame scrolls in the presenter, beside Clip content. The setting is kept
 * while clip content is off, so turning clipping back on restores it.
 */
const layout = useSelectionLayout()
const panels = useMessages('panels')

const selected = computed(() => {
  const value = layout.overflowScroll.value
  return value === undefined || value === MIXED ? 'MIXED' : value
})
const options = computed(() => [
  { value: 'AUTO', label: panels.value.auto },
  { value: 'NONE', label: panels.value.none },
  { value: 'HORIZONTAL', label: panels.value.scrollHorizontal },
  { value: 'VERTICAL', label: panels.value.scrollVertical },
  { value: 'BOTH', label: panels.value.scrollBoth }
])
</script>

<template>
  <PanelFieldGroup
    v-if="layout.overflowScroll.value !== undefined"
    :label="panels.scroll"
    class="mt-2"
  >
    <AppSelect
      data-property="overflow-scroll"
      :model-value="selected"
      :label="panels.scroll"
      :options="options"
      :placeholder="panels.mixed"
      :disabled="!layout.overflowScrollEnabled.value"
      @update:model-value="layout.setOverflowScroll($event as OverflowScroll)"
    />
  </PanelFieldGroup>
</template>
