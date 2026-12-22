<template>
  <ViajudPage ref="page" :title="t('viajud.nav.cases')">
    <template #actions>
      <Button v-if="store.agent.canWrite" size="sm" @click="registering = true">
        <IconAdd aria-hidden="true" />
        {{ t('viajud.cases.register.action') }}
      </Button>
    </template>

    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <div
          class="-mx-4 max-w-[100vw] overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          <Tabs v-model="filter">
            <TabsList :aria-label="t('viajud.nav.cases')">
              <TabsTrigger v-for="tab in TABS" :key="tab" :value="tab" class="gap-1.5">
                {{ t(`viajud.cases.tab.${tab}`) }}
                <span v-if="counts[tab] !== undefined" class="tabular-nums text-muted-foreground">
                  {{ counts[tab] }}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <SearchInput
          v-model="search"
          class="min-w-0 flex-1 basis-60 sm:max-w-sm lg:ml-auto"
          :placeholder="t('viajud.cases.search')"
          :clear-label="t('globals.messages.clearSearch')"
          :loading="loading && Boolean(cases)"
        />
      </div>

      <NoteBox v-if="error" tone="error">
        <p>{{ error }}</p>
        <Button size="sm" variant="outline" @click="load">{{ t('viajud.action.tryAgain') }}</Button>
      </NoteBox>
      <div v-if="!cases && !error" class="space-y-3" aria-busy="true">
        <span class="sr-only" role="status">{{ t('viajud.cases.loading') }}</span>
        <Skeleton v-for="row in 7" :key="row" class="h-14 w-full rounded-lg" />
      </div>
      <CasesTable v-else-if="cases?.length" :cases="cases" :narrow="isNarrow" />
      <EmptyState
        v-else-if="!error"
        :icon="IconFolder"
        :title="t(search || filter !== 'todos' ? 'viajud.cases.noneFound' : 'viajud.cases.none')"
        :description="t('viajud.cases.noneDescription')"
      />

      <div
        v-if="total > perPage"
        class="flex items-center justify-between gap-3 text-sm text-muted-foreground"
      >
        <span class="tabular-nums" role="status">
          {{ t('viajud.cases.range', { from: from, to: from + cases.length - 1, total }) }}
        </span>
        <nav class="flex items-center gap-1" :aria-label="t('globals.terms.pagination')">
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="current <= 1"
            :aria-label="t('globals.messages.previousPage')"
            @click="go(current - 1)"
          >
            <IconPrevious aria-hidden="true" />
          </Button>
          <span class="whitespace-nowrap tabular-nums">
            {{ t('globals.messages.pageNofTotal', { page: current, total: pages }) }}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="current >= pages"
            :aria-label="t('globals.messages.nextPage')"
            @click="go(current + 1)"
          >
            <IconNext aria-hidden="true" />
          </Button>
        </nav>
      </div>
    </div>
    <RegisterCaseDialog v-model:open="registering" @registered="(id) => actions.openCase(id)" />
  </ViajudPage>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useMediaQuery, watchDebounced } from '@vueuse/core'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconFolder from '~icons/material-symbols/folder-open-outline-rounded'
import IconNext from '~icons/material-symbols/chevron-right-outline-rounded'
import IconPrevious from '~icons/material-symbols/chevron-left-outline-rounded'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Skeleton } from '@shared-ui/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '@main/features/viajud/components/EmptyState.vue'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import CasesTable from '@main/features/viajud/cases/CasesTable.vue'
import RegisterCaseDialog from '@main/features/viajud/cases/RegisterCaseDialog.vue'
import { useViajudActions } from '@main/features/viajud/composables/useViajudActions'
import { useViajudEvents } from '@main/features/viajud/composables/useViajudEvents'
import { errorMessage } from '@main/features/viajud/composables/useViajudToast'

const TABS = ['todos', 'na_lista', 'fora', 'pecas']
const SEARCH_WAIT_MS = 250

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useViajudStore()
const actions = useViajudActions()
const isNarrow = useMediaQuery('(max-width: 1023px)')

const page = ref(null)
const registering = ref(false)
const cases = ref(null)
const counts = ref({})
const total = ref(0)
const pages = ref(1)
const perPage = ref(30)
const loading = ref(false)
const error = ref('')
let request = 0

// The search lives in the address, so coming back from a case finds the list as it was.
const filter = ref(TABS.includes(route.query.filtro) ? route.query.filtro : 'todos')
const search = ref(String(route.query.q || ''))
const current = ref(Number(route.query.pagina) || 1)
const from = computed(() => (current.value - 1) * perPage.value + 1)

const load = async () => {
  const mine = ++request
  loading.value = true
  try {
    const { data } = await api.getCases({
      q: search.value.trim(),
      filtro: filter.value,
      pagina: current.value
    })
    if (mine !== request) return
    const result = data.data
    cases.value = result.processos
    counts.value = result.contagem || {}
    total.value = result.total
    pages.value = result.paginas
    perPage.value = result.por_pagina
    current.value = result.pagina
    error.value = ''
  } catch (failure) {
    if (mine === request) error.value = errorMessage(failure)
  } finally {
    if (mine === request) loading.value = false
  }
}

const remember = () =>
  router.replace({
    query: {
      ...(search.value.trim() ? { q: search.value.trim() } : {}),
      ...(filter.value !== 'todos' ? { filtro: filter.value } : {}),
      ...(current.value > 1 ? { pagina: current.value } : {})
    }
  })

const restart = () => {
  current.value = 1
  remember()
  load()
}
watch(filter, restart)
watchDebounced(search, restart, { debounce: SEARCH_WAIT_MS })

const go = async (number) => {
  current.value = number
  remember()
  await load()
  page.value?.scroller?.scrollTo({ top: 0 })
}

onMounted(load)
useViajudEvents(load)
</script>
