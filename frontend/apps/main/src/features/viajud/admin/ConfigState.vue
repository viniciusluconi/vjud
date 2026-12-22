<template>
  <LoadingOverlay :loading="loading" reserve-height>
    <NoteBox v-if="error" tone="error">
      <p>{{ error }}</p>
      <Button size="sm" variant="outline" @click="$emit('retry')">{{
        t('viajud.action.tryAgain')
      }}</Button>
    </NoteBox>
    <slot v-else-if="ready" />
  </LoadingOverlay>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import LoadingOverlay from '@main/components/layout/LoadingOverlay.vue'
import { Button } from '@shared-ui/components/ui/button'
import NoteBox from '../components/NoteBox.vue'

defineProps({
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  ready: { type: Boolean, default: false }
})
defineEmits(['retry'])
const { t } = useI18n()
</script>
