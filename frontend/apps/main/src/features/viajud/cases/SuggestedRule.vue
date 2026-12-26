<template>
  <FoldingCard
    :title="t('viajud.suggestedRule.title')"
    :start-open="caseDraft(item.id).regra !== null"
  >
    <form class="space-y-3" @submit.prevent="generate">
      <p class="text-xs text-muted-foreground">{{ t('viajud.suggestedRule.description') }}</p>
      <Textarea
        v-model="text"
        rows="4"
        :aria-label="t('viajud.suggestedRule.title')"
        :readonly="saving"
      />
      <NoteBox v-if="saving" tone="progress">{{ t('viajud.rules.writing') }}</NoteBox>
      <div class="flex justify-end">
        <Button
          type="submit"
          size="sm"
          variant="outline"
          :is-loading="saving"
          :disabled="!text.trim()"
        >
          <IconBookmark aria-hidden="true" />
          {{ t('viajud.rules.generate') }}
        </Button>
      </div>
    </form>
  </FoldingCard>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBookmark from '~icons/material-symbols/bookmark-add-outline-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import { Textarea } from '@shared-ui/components/ui/textarea'
import NoteBox from '../components/NoteBox.vue'
import { useViajudToast } from '../composables/useViajudToast'
import { generatedRulesSummary } from '../lib/rules'
import { caseDraft } from './caseDrafts'
import FoldingCard from './FoldingCard.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const toast = useViajudToast()
const saving = ref(false)
const text = computed({
  get: () => caseDraft(props.item.id).regra ?? props.item.resultado.regra_sugerida,
  set: (value) => (caseDraft(props.item.id).regra = value)
})

const generate = async () => {
  if (saving.value || !text.value.trim()) return
  saving.value = true
  try {
    const { data } = await api.createCaseRule(props.item.id, text.value)
    toast.success(`${generatedRulesSummary(t, data.data)} ${t('viajud.suggestedRule.applies')}`)
  } catch (error) {
    toast.error(error)
  } finally {
    saving.value = false
  }
}
</script>
