<template>
  <span
    class="inline-flex min-w-0 items-center gap-1.5"
    :class="{ 'text-destructive': ['suspended', 'failed'].includes(state) }"
    :title="detail"
  >
    <IconProgress
      v-if="['reading', 'queued'].includes(state)"
      class="size-4 shrink-0 animate-spin text-primary"
      aria-hidden="true"
    />
    <router-link
      v-if="state === 'suspended' && store.agent.canManage"
      class="underline underline-offset-4"
      :to="{ name: 'viajud-court', params: { system } }"
    >
      {{ t('viajud.list.summary.suspended') }}
    </router-link>
    <template v-else>
      {{ t(`viajud.list.summary.${state}`, { when: format.when(list.atualizado_em) }) }}
    </template>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconProgress from '~icons/material-symbols/progress-activity-outline-rounded'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudFormat } from '../composables/useViajudFormat'
import { listState } from '../lib/courts'

const props = defineProps({ system: { type: String, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()

const list = computed(() => store.lists[props.system] || {})
// An appeal court's reading counts for the list it comes on.
const state = computed(() => {
  const states = store.originsOf(props.system).map((origin) => listState(store.lists[origin]))
  return ['reading', 'queued'].find((busy) => states.includes(busy)) || states[0]
})
const detail = computed(
  () =>
    list.value.navegador?.suspenso?.mensagem ||
    (state.value === 'failed' ? list.value.avisos?.[0] : '') ||
    undefined
)
</script>
