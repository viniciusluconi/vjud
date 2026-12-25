<template>
  <!-- A conversation and the panel on its right. The border between them is dragged to give the panel
       more or less room, or past its narrowest to close it; dragged back before letting go, it opens
       again. Customers' conversations and Juno's share the width it was left with. -->
  <ResizablePanelGroup
    ref="groupRef"
    direction="horizontal"
    class="h-full min-h-0"
    @layout="onLayoutChange"
  >
    <ResizablePanel
      :order="1"
      :min-size="100 - PANEL_MAX_PERCENT"
      class="min-w-0 overflow-hidden bg-card"
    >
      <slot />
    </ResizablePanel>

    <template v-if="beside">
      <ResizableHandle
        v-show="open"
        class="w-px bg-border after:w-1.5 can-hover:hover:after:bg-border"
        :aria-label="$t('copilot.details')"
        @dragging="resizing = $event"
        @keydown.capture="onResizeKey"
        @keyup="resizing = false"
        @blur="resizing = false"
      />
      <ResizablePanel
        ref="panelRef"
        :order="2"
        :default-size="open ? percent(panelWidth) : 0"
        :min-size="percent(PANEL_MIN_PX)"
        :collapsible="true"
        :collapsed-size="0"
        class="min-w-0 overflow-hidden bg-card"
        @collapse="onDragged(false)"
        @expand="onDragged(true)"
      >
        <slot name="panel" />
      </ResizablePanel>
    </template>
  </ResizablePanelGroup>
</template>

<script>
// With less room than this, the conversation and its panel do not fit side by side.
export const PANEL_BESIDE_MIN_PX = 640
</script>

<script setup>
import { ref, watch } from 'vue'
import { useElementSize, useStorage } from '@vueuse/core'
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@shared-ui/components/ui/resizable'

const PANEL_MIN_PX = 240
const PANEL_MAX_PERCENT = 45

defineProps({
  // False where the two do not fit side by side and the panel is shown some other way.
  beside: { type: Boolean, default: true }
})
const open = defineModel('open', { type: Boolean, required: true })

// 510px by default. A new key, so widths saved under the old 320px default start over at 510px;
// a width the agent drags to is kept from then on.
const panelWidth = useStorage('conversationSidebarWidthV2', 510)
const groupRef = ref(null)
const panelRef = ref(null)
const resizing = ref(false)

const { width: groupWidth } = useElementSize(groupRef)
const percent = (px) => Math.min(PANEL_MAX_PERCENT, (px / groupWidth.value) * 100)

// The panel follows `open` and the saved width, which only change from here while the border is moved.
const laidOut = ref(false)
const applyState = () => {
  if (!laidOut.value) return
  if (open.value) panelRef.value?.resize(percent(panelWidth.value))
  else panelRef.value?.collapse()
}
watch(open, applyState)
// The window or the conversation list gave the two more or less room, or another conversation's
// panel was resized. Post: once the group knows the new limits.
watch([laidOut, panelWidth, groupWidth], () => resizing.value || applyState(), { flush: 'post' })

const onLayoutChange = (sizes) => {
  laidOut.value = sizes.length === 2
  if (resizing.value && sizes[1] > 0) panelWidth.value = (sizes[1] / 100) * groupWidth.value
}

const onDragged = (value) => {
  if (resizing.value) open.value = value
}

const onResizeKey = (event) => {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) resizing.value = true
}
</script>
