<template>
  <NoteBox tone="warning">
    <p>
      {{
        t(
          preview.depende_do_cliente ? 'viajud.waiver.clientPending' : 'viajud.waiver.clientUnknown'
        )
      }}
    </p>
    <CheckLine v-model="checked">
      {{ t(several ? 'viajud.waiver.checkedMany' : 'viajud.waiver.checked') }}
    </CheckLine>
  </NoteBox>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import CheckLine from '../components/CheckLine.vue'
import NoteBox from '../components/NoteBox.vue'

defineProps({
  preview: { type: Object, required: true },
  several: { type: Boolean, default: false }
})
const checked = defineModel({ type: Boolean, default: false })
const { t } = useI18n()
</script>
