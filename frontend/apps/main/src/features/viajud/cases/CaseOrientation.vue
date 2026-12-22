<template>
  <!-- Open before the first petition, when it matters most; later the adjustment is the usual way. -->
  <FoldingCard
    :title="t('viajud.orientation.title')"
    :start-open="!hasResult || Boolean(text.trim())"
  >
    <form class="space-y-3" @submit.prevent="save">
      <p class="text-xs text-muted-foreground">{{ t('viajud.orientation.description') }}</p>
      <Textarea
        v-model="text"
        rows="3"
        :aria-label="t('viajud.orientation.title')"
        :placeholder="t('viajud.orientation.placeholder')"
        :disabled="disabled"
      />
      <div v-if="store.agent.canWrite" class="flex justify-end">
        <Button
          type="submit"
          size="sm"
          variant="outline"
          :is-loading="saving"
          :disabled="disabled || !changed"
        >
          {{ t('viajud.orientation.save') }}
        </Button>
      </div>
    </form>
  </FoldingCard>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import { Textarea } from '@shared-ui/components/ui/textarea'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudToast } from '../composables/useViajudToast'
import { caseDraft } from './caseDrafts'
import FoldingCard from './FoldingCard.vue'

const props = defineProps({
  item: { type: Object, required: true },
  disabled: { type: Boolean, default: false }
})
const { t } = useI18n()
const store = useViajudStore()
const toast = useViajudToast()
const { refresh } = useViajudActions()
const saving = ref(false)

const hasResult = computed(() => Object.keys(props.item.resultado || {}).length > 0)
const text = computed({
  get: () => caseDraft(props.item.id).orientacao ?? props.item.orientacao ?? '',
  set: (value) => (caseDraft(props.item.id).orientacao = value)
})
const changed = computed(() => text.value !== (props.item.orientacao ?? ''))

const save = async () => {
  if (saving.value) return
  saving.value = true
  try {
    await api.saveOrientation(props.item.id, text.value)
    toast.success(t('viajud.orientation.saved'))
    refresh()
  } catch (error) {
    toast.error(error)
  } finally {
    saving.value = false
  }
}
</script>
