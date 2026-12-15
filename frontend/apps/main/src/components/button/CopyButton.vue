<template>
  <Button
    type="button"
    variant="ghost"
    size="icon-xs"
    class="text-muted-foreground hover:text-foreground hover:bg-accent"
    @click="copy"
  >
    <IconCheck v-if="copied" class="text-success" />
    <IconContentCopy v-else />
  </Button>
</template>

<script setup>
import { ref } from 'vue'
import { Button } from '@shared-ui/components/ui/button'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'

const props = defineProps({
  text: { type: String, required: true }
})

const copied = ref(false)

const copy = async () => {
  await navigator.clipboard.writeText(props.text)
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 1500)
}
</script>
