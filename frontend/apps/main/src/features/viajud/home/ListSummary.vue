<template>
  <div class="min-w-0">
    <span class="inline-flex min-w-0 items-center gap-1.5" :class="COLORS[state]">
      <SpinnerRing v-if="['reading', 'queued'].includes(state)" class="size-4 text-brand" />
      <router-link
        v-if="state === 'suspended' && store.agent.canManage"
        class="underline underline-offset-4"
        :to="{ name: 'viajud-court', params: { system } }"
      >
        {{ text }}
      </router-link>
      <template v-else>{{ text }}</template>
    </span>
    <p
      v-if="reason"
      class="line-clamp-2 max-w-md text-xs text-muted-foreground [overflow-wrap:anywhere]"
      :title="reason"
    >
      {{ reason }}
    </p>
    <p v-if="COLORS[state] && list.atualizado_em" class="text-xs text-muted-foreground">
      {{ t('viajud.list.summary.lastRead', { when: format.when(list.atualizado_em) }) }}
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudFormat } from '../composables/useViajudFormat'
import { listState } from '../lib/courts'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'

// What went wrong with a list, which then is as old as its last complete reading.
const COLORS = {
  suspended: 'text-destructive',
  failed: 'text-destructive',
  partial: 'text-warning',
  silent: 'text-warning'
}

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
const text = computed(() => {
  const tried = ['failed', 'partial'].includes(state.value)
  const when = format.when(tried ? list.value.tentativa_em : list.value.atualizado_em)
  return t(`viajud.list.summary.${state.value}`, { when }).trim()
})
const reason = computed(() => {
  if (state.value === 'suspended') return list.value.navegador?.suspenso?.mensagem
  return ['failed', 'partial'].includes(state.value) ? list.value.avisos?.[0] : ''
})
</script>
