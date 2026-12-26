<template>
  <SectionCard :title="t('viajud.home.courts')" flush>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead class="pl-4 sm:pl-5">{{ t('viajud.court.title') }}</TableHead>
          <TableHead>{{ t('viajud.list.title') }}</TableHead>
          <TableHead class="max-md:hidden">{{ t('viajud.list.next') }}</TableHead>
          <TableHead class="text-right">{{ t('viajud.home.pendingShort') }}</TableHead>
          <TableHead v-for="period in PERIODS" :key="period" class="text-right max-lg:hidden">
            {{ t(`viajud.home.period.${period}`) }}
          </TableHead>
          <TableHead v-if="store.agent.canWrite" class="w-px pr-4 sm:pr-5">
            <span class="sr-only">{{ t('globals.terms.action', 2) }}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="system in store.activeDesks" :key="system.id">
          <TableCell class="whitespace-nowrap py-2.5 pl-4 font-semibold sm:pl-5">
            <router-link
              class="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              :to="{ name: 'viajud-notices', params: { system: system.id } }"
            >
              {{ store.labelOf(system.id) }}
            </router-link>
          </TableCell>
          <TableCell><ListSummary :system="system.id" /></TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground max-md:hidden">
            {{ nextReading(system.id) }}
          </TableCell>
          <TableCell class="text-right tabular-nums">{{
            format.count(store.totalOf(system.id))
          }}</TableCell>
          <TableCell
            v-for="period in PERIODS"
            :key="period"
            class="text-right tabular-nums max-lg:hidden"
          >
            {{ format.count(done[system.id]?.[period]) }}
          </TableCell>
          <TableCell v-if="store.agent.canWrite" class="pr-4 text-right sm:pr-5">
            <Button
              size="icon-sm"
              variant="ghost"
              :disabled="busy(system.id)"
              :title="t('viajud.list.refresh')"
              :aria-label="`${t('viajud.list.refresh')} · ${store.labelOf(system.id)}`"
              @click="$emit('refresh', system.id)"
            >
              <IconRefresh aria-hidden="true" />
            </Button>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </SectionCard>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconRefresh from '~icons/material-symbols/refresh-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@shared-ui/components/ui/table'
import { useViajudStore } from '@main/stores/viajud'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { listIsBusy, listState } from '../lib/courts'
import ListSummary from './ListSummary.vue'

const PERIODS = ['hoje', 'semana', 'mes']

defineProps({
  // Notices settled per court: { <system>: { hoje, semana, mes } }
  done: { type: Object, required: true }
})
defineEmits(['refresh'])

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
const busy = (id) => store.originsOf(id).some((origin) => listIsBusy(store.lists[origin]))
const nextReading = (id) => {
  const list = store.lists[id]
  const stopped = ['silent', 'suspended'].includes(listState(list))
  return (!stopped && format.upcoming(list?.auto?.proxima_auto)) || '—'
}
</script>
