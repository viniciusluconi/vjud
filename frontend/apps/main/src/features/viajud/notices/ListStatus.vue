<template>
  <!-- How current the list is, when it is read next and what went wrong. -->
  <div
    class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground"
    role="status"
  >
    <span
      class="inline-flex min-w-0 items-center gap-1.5"
      :class="{ 'text-destructive': status.error }"
    >
      <IconProgress
        v-if="status.busy"
        class="size-4 shrink-0 animate-spin text-primary"
        aria-hidden="true"
      />
      <span class="[overflow-wrap:anywhere]">{{ status.text }}</span>
    </span>
    <router-link
      v-if="courtLink"
      class="link-style"
      :to="{ name: 'viajud-court', params: { system } }"
    >
      {{
        t(state === 'missing' ? 'viajud.court.register' : 'viajud.court.see', {
          system: store.nameOf(system)
        })
      }}
    </router-link>
    <span v-if="automatic">{{ automatic }}</span>
    <Collapsible v-if="warnings.length && state !== 'failed'" class="basis-full">
      <CollapsibleTrigger
        class="group inline-flex items-center gap-1 rounded-sm text-warning-600 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <IconWarning class="size-4" aria-hidden="true" />
        {{ t('viajud.count.warnings', { count: warnings.length }, warnings.length) }}
        <IconChevron
          class="size-4 transition-transform group-data-[state=open]:rotate-90"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul class="mt-1 list-disc space-y-1 pl-6 text-foreground">
          <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
        </ul>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconChevron from '~icons/material-symbols/chevron-right-outline-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@shared-ui/components/ui/collapsible'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudFormat } from '../composables/useViajudFormat'
import { automaticReading, listState } from '../lib/courts'
import { cleanProgress } from '../lib/text'

const props = defineProps({ system: { type: String, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()

const list = computed(() => store.lists[props.system] || {})
const state = computed(() => listState(list.value))
const warnings = computed(() => list.value.avisos || [])
const courtLink = computed(
  () => store.agent.canManage && ['missing', 'suspended'].includes(state.value)
)

const status = computed(() => {
  const system = store.nameOf(props.system)
  switch (state.value) {
    case 'missing':
      return { text: t('viajud.list.missing', { system }) }
    case 'reading':
      return {
        busy: true,
        text: `${t('viajud.list.reading', { system })} ${cleanProgress(list.value.navegador?.mensagem)}`
      }
    case 'suspended':
      return { error: true, text: list.value.navegador.suspenso.mensagem }
    case 'queued':
      return { busy: true, text: t('viajud.list.queued', { system }) }
    case 'failed':
      return {
        error: true,
        text: t('viajud.list.failed', {
          reason: warnings.value[0] || t('viajud.list.failedTryAgain')
        })
      }
    case 'read':
      return {
        text: t('viajud.list.readAt', { system, when: format.when(list.value.atualizado_em) })
      }
    default:
      return { text: t('viajud.list.unread') }
  }
})

const automatic = computed(() => {
  if (!['read', 'failed'].includes(state.value)) return ''
  const next = automaticReading([list.value])
  if (next === 'off') return t('viajud.list.automaticOff')
  return next ? t('viajud.list.automaticAt', { when: format.upcoming(next) }) : ''
})
</script>
