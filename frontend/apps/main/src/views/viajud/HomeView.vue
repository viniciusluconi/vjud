<template>
  <ViajudPage :title="t('viajud.nav.home')">
    <template #actions>
      <Button
        v-if="store.agent.canWrite && store.activeDesks.length"
        size="sm"
        :is-loading="asking"
        :disabled="allBusy"
        @click="refreshAll"
      >
        <IconRefresh aria-hidden="true" />
        {{ t('viajud.list.refreshAll') }}
      </Button>
    </template>

    <Spinner v-if="!home && !error" />
    <div class="mx-auto w-full max-w-[1400px] space-y-4">
      <NoteBox v-if="error" tone="error">
        <p>{{ error }}</p>
        <Button size="sm" variant="outline" @click="load">{{ t('viajud.action.tryAgain') }}</Button>
      </NoteBox>
      <template v-if="home">
        <NoteBox v-if="silent" tone="warning" role="status">
          <p>{{ t('viajud.list.silent') }}</p>
          <p v-if="readAt">{{ readAt }}</p>
        </NoteBox>
        <p
          v-if="status"
          class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"
          role="status"
        >
          <span class="inline-flex items-center gap-1.5">
            <SpinnerRing
              v-if="status.busy"
              class="size-4 text-brand"
            />
            {{ status.text }}
          </span>
          <span v-if="automatic">{{ automatic }}</span>
        </p>
        <SectionCard v-if="store.loaded && !store.activeDesks.length">
          <EmptyState
            :icon="IconCourt"
            :title="t('viajud.home.noCourt')"
            :description="t('viajud.home.noCourtDescription')"
          >
            <Button v-if="store.agent.canManage" :as="RouterLink" :to="{ name: 'viajud-courts' }">
              {{ t('viajud.court.register') }}
            </Button>
          </EmptyState>
        </SectionCard>

        <HomeNumbers :home="home" />
        <div class="grid items-start gap-4 lg:grid-cols-3">
          <HomeChart class="lg:col-span-2" :series="home.cumpridas.serie" />
          <HomePending :pending="home.pendentes" />
        </div>
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <HomeDeadlines :deadlines="home.prazos" :next="home.proximas" />
          <HomeErrors :errors="home.erros" :total="home.pendentes.erro?.total" />
        </div>
        <HomeCourts
          v-if="store.activeDesks.length"
          :done="home.cumpridas.por_sistema || {}"
          @refresh="refreshSystem"
        />
        <HomeTeam v-if="home.cumpridas.equipe?.length > 1" :team="home.cumpridas.equipe" />
      </template>
    </div>
  </ViajudPage>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconCourt from '~icons/material-symbols/account-balance-outline-rounded'
import IconRefresh from '~icons/material-symbols/refresh-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '@main/features/viajud/components/EmptyState.vue'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import SectionCard from '@main/features/viajud/components/SectionCard.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import { useListRefresh } from '@main/features/viajud/composables/useListRefresh'
import { useViajudEvents } from '@main/features/viajud/composables/useViajudEvents'
import { useViajudFormat } from '@main/features/viajud/composables/useViajudFormat'
import { errorMessage } from '@main/features/viajud/composables/useViajudToast'
import HomeChart from '@main/features/viajud/home/HomeChart.vue'
import HomeCourts from '@main/features/viajud/home/HomeCourts.vue'
import HomeDeadlines from '@main/features/viajud/home/HomeDeadlines.vue'
import HomeErrors from '@main/features/viajud/home/HomeErrors.vue'
import HomeNumbers from '@main/features/viajud/home/HomeNumbers.vue'
import HomePending from '@main/features/viajud/home/HomePending.vue'
import HomeTeam from '@main/features/viajud/home/HomeTeam.vue'
import { automaticReading, listIsBusy, listState } from '@main/features/viajud/lib/courts'
import { sortInstants } from '@main/features/viajud/lib/dates'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
const { asking, refreshAll, refreshSystem } = useListRefresh()
const error = ref('')

// The last summary shows at once and is made again behind it.
const home = computed(() => store.home)
const known = computed(() =>
  store.activeDesks
    .flatMap((system) => store.originsOf(system.id))
    .map((id) => store.lists[id])
    .filter(Boolean)
)
const lists = computed(() => known.value.filter((list) => list.navegador?.configurado))
const silent = computed(
  () => known.value.length > 0 && known.value.every((list) => listState(list) === 'silent')
)
// The oldest: the summary is only as current as the list read longest ago.
const readAt = computed(() => {
  const read = silent.value ? known.value : lists.value
  const [oldest] = sortInstants(read.map((list) => list.atualizado_em))
  return oldest ? t('viajud.list.allReadAt', { when: format.when(oldest) }) : ''
})
const allBusy = computed(() => lists.value.length > 0 && lists.value.every(listIsBusy))

const status = computed(() => {
  if (!lists.value.length) return null
  const reading = store.activeDesks.find((system) =>
    store.originsOf(system.id).some((id) => store.lists[id]?.atualizando)
  )
  if (reading) {
    return { busy: true, text: t('viajud.list.reading', { system: store.nameOf(reading.id) }) }
  }
  if (lists.value.some((list) => list.auto?.na_fila)) {
    return { busy: true, text: t('viajud.list.allQueued') }
  }
  return { text: readAt.value || t('viajud.list.noneRead') }
})
const automatic = computed(() => {
  const next = automaticReading(lists.value)
  if (next === 'off') return t('viajud.list.automaticOff')
  return next ? t('viajud.list.automaticAt', { when: format.upcoming(next) }) : ''
})

const load = async () => {
  try {
    await store.fetchHome()
    error.value = ''
  } catch (failure) {
    error.value = errorMessage(failure)
  }
}
onMounted(load)
useViajudEvents(load)
</script>
