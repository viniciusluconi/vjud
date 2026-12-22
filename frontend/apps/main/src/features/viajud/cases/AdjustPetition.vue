<template>
  <SectionCard :title="t('viajud.adjust.title')">
    <form class="space-y-3" @submit.prevent="submit">
      <Textarea
        v-model="draft.adendo"
        rows="4"
        :aria-label="t('viajud.adjust.label')"
        :placeholder="t('viajud.adjust.placeholder')"
        :disabled="disabled"
      />
      <CheckLine v-model="draft.recoletar" :disabled="disabled">{{
        t('viajud.adjust.fetchAgain')
      }}</CheckLine>
      <CheckLine v-model="draft.salvar_regra" :disabled="disabled">
        {{ t('viajud.adjust.saveRule') }}
        <template v-if="draft.salvar_regra" #hint>{{ t('viajud.adjust.saveRuleHint') }}</template>
      </CheckLine>
      <div class="flex justify-end">
        <Button type="submit" size="sm" :is-loading="saving" :disabled="disabled || !ready">
          {{ t('viajud.adjust.action') }}
        </Button>
      </div>
    </form>
  </SectionCard>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import { Textarea } from '@shared-ui/components/ui/textarea'
import CheckLine from '../components/CheckLine.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudToast } from '../composables/useViajudToast'
import { caseDraft, clearAdjustment } from './caseDrafts'

const MIN_LENGTH = 3

const props = defineProps({
  item: { type: Object, required: true },
  disabled: { type: Boolean, default: false }
})
const { t } = useI18n()
const toast = useViajudToast()
const { refresh } = useViajudActions()
const saving = ref(false)
const draft = computed(() => caseDraft(props.item.id))
const ready = computed(() => draft.value.adendo.trim().length >= MIN_LENGTH)

const submit = async () => {
  if (saving.value || !ready.value) return
  saving.value = true
  const { id } = props.item
  try {
    const { adendo, recoletar, salvar_regra } = draft.value
    const { data } = await api.adjustPetition(id, {
      adendo: adendo.trim(),
      recoletar,
      salvar_regra
    })
    const { enfileirados, bloqueados } = data.data || {}
    if (enfileirados && !enfileirados.length) {
      toast.error(
        bloqueados?.length
          ? t('viajud.toast.lockedBy', { name: bloqueados[0].por })
          : t('viajud.toast.alreadyRunning')
      )
      return
    }
    clearAdjustment(id)
    toast.success(t('viajud.adjust.queued'))
    refresh()
  } catch (error) {
    toast.error(error)
  } finally {
    saving.value = false
  }
}
</script>
