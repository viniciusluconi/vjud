<template>
  <ViajudPage ref="page" :title="title">
    <template #actions>
      <Button
        v-if="system && store.agent.canWrite"
        size="sm"
        :disabled="refreshing || listBusy"
        :aria-label="t('viajud.list.refresh')"
        @click="refreshSystem(system)"
      >
        <IconRefresh aria-hidden="true" />
        <span class="max-sm:hidden">{{ t('viajud.list.refresh') }}</span>
      </Button>
    </template>

    <EmptyState
      v-if="store.loaded && !system"
      :icon="IconCourt"
      :title="t('viajud.home.noCourt')"
      :description="t('viajud.home.noCourtDescription')"
    >
      <Button v-if="store.agent.canManage" :as="RouterLink" :to="{ name: 'viajud-courts' }">
        {{ t('viajud.court.register') }}
      </Button>
    </EmptyState>

    <div v-else-if="system" class="space-y-4">
      <Tabs v-if="siblings.length > 1" :model-value="system" @update:model-value="changeSystem">
        <TabsList :aria-label="t('viajud.notices.systems', { court: store.courtOf(system) })">
          <TabsTrigger v-for="other in siblings" :key="other.id" :value="other.id" class="gap-1.5">
            {{ other.curto || other.nome }}
            <span class="tabular-nums text-muted-foreground">{{ store.totalOf(other.id) }}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <ListStatus :system="system" />

      <NoticesFilters
        v-model:search="desk.search"
        :order="desk.order"
        v-model:filter="desk.filter"
        v-model:situations="desk.situations"
        :software="isEproc(system) ? 'eproc' : 'projudi'"
        :situation-counts="situationCounts"
        :filter-counts="filterCounts"
        @update:order="orderBy"
      />

      <div
        class="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"
      >
        <span v-if="desk.items.length" role="status">{{ countText }}</span>
        <Button v-if="hasFilters()" variant="link" size="xs" class="px-0" @click="resetFilters">
          {{ t('globals.messages.clearFilters') }}
        </Button>
      </div>

      <NoteBox v-if="error" tone="error">
        <p>{{ error }}</p>
        <Button size="sm" variant="outline" @click="load()">{{
          t('viajud.action.tryAgain')
        }}</Button>
      </NoteBox>
      <div v-if="loading && !desk.items.length" class="space-y-3" aria-busy="true">
        <span class="sr-only" role="status">{{ t('viajud.notices.loading') }}</span>
        <Skeleton v-for="row in 6" :key="row" class="h-[72px] w-full rounded-lg" />
      </div>
      <template v-else-if="visible.length">
        <NoticeCards
          v-if="isNarrow"
          :cases="shown"
          :selected="selected"
          @select="select"
          @run="actions.run"
        />
        <NoticesTable
          v-else
          :cases="shown"
          :selected="selected"
          :order="desk.order"
          :direction="desk.direction"
          @sort="toggleOrder"
          @select="select"
          @select-all="selectAll"
          @run="actions.run"
          @open="open"
        />
        <PaginationBar
          v-if="visible.length > PER_PAGE_OPTIONS[0]"
          v-model:page="desk.page"
          v-model:per-page="desk.perPage"
          class="rounded-lg border"
          :total-pages="totalPages"
          :per-page-options="PER_PAGE_OPTIONS"
        />
      </template>
      <EmptyState
        v-else-if="!error"
        :icon="IconInbox"
        :title="t(desk.items.length ? 'viajud.cases.noneFound' : 'viajud.notices.empty')"
        :description="desk.items.length ? '' : t('viajud.notices.emptyDescription')"
      >
        <Button v-if="desk.items.length" variant="outline" size="sm" @click="resetFilters">
          {{ t('globals.messages.clearFilters') }}
        </Button>
      </EmptyState>

      <BulkBar
        v-if="selectedItems.length"
        :items="selectedItems"
        :busy="busy"
        @run="(action) => runBulk(action, selectedItems)"
        @clear="clearSelection"
      />
    </div>
  </ViajudPage>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useMediaQuery, useStorage } from '@vueuse/core'
import IconCourt from '~icons/material-symbols/account-balance-outline-rounded'
import IconInbox from '~icons/material-symbols/inbox-outline-rounded'
import IconRefresh from '~icons/material-symbols/refresh-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Skeleton } from '@shared-ui/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import api from '@main/api/viajud'
import PaginationBar from '@main/components/pagination/PaginationBar.vue'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '@main/features/viajud/components/EmptyState.vue'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import { useListRefresh } from '@main/features/viajud/composables/useListRefresh'
import { useViajudActions } from '@main/features/viajud/composables/useViajudActions'
import { useViajudEvents } from '@main/features/viajud/composables/useViajudEvents'
import { errorMessage } from '@main/features/viajud/composables/useViajudToast'
import {
  countNotices,
  filterById,
  FILTERS,
  inSituation,
  isEproc,
  isSelectable,
  listCases,
  SITUATIONS
} from '@main/features/viajud/lib/cases'
import { listIsBusy } from '@main/features/viajud/lib/courts'
import BulkBar from '@main/features/viajud/notices/BulkBar.vue'
import ListStatus from '@main/features/viajud/notices/ListStatus.vue'
import NoticeCards from '@main/features/viajud/notices/NoticeCards.vue'
import NoticesFilters from '@main/features/viajud/notices/NoticesFilters.vue'
import NoticesTable from '@main/features/viajud/notices/NoticesTable.vue'
import {
  desk,
  hasFilters,
  openDesk,
  orderBy,
  resetFilters,
  toggleOrder
} from '@main/features/viajud/notices/deskState'
import { useNoticesBulk } from '@main/features/viajud/notices/useNoticesBulk'

const PER_PAGE_OPTIONS = [25, 50, 100]

const props = defineProps({ system: { type: String, default: '' } })

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useViajudStore()
const actions = useViajudActions()
const { asking: refreshing, refreshSystem } = useListRefresh()
// Below this the table's columns no longer fit beside the side menu.
const isNarrow = useMediaQuery('(max-width: 1023px)')
const lastSystem = useStorage('viajudLastSystem', '')

const page = ref(null)
const loading = ref(false)
const error = ref('')
const selected = ref(new Set())
let request = 0

const system = computed(() => props.system)
const title = computed(() =>
  system.value && store.systemById(system.value)
    ? `${t('viajud.nav.notices')} · ${store.labelOf(system.value)}`
    : t('viajud.nav.notices')
)
const siblings = computed(() =>
  store.activeDesks.filter((other) => other.tribunal === store.courtOf(system.value))
)
const listBusy = computed(() =>
  store.originsOf(system.value).some((origin) => listIsBusy(store.lists[origin]))
)

// ------------------------------------------------------------------ the list
const inChosenSituations = computed(() =>
  desk.items.filter((item) => inSituation(item, desk.situations))
)
const situationCounts = computed(() =>
  Object.fromEntries(
    SITUATIONS.map((situation) => [
      situation,
      countNotices(
        desk.items.filter((item) => inSituation(item, [situation])),
        [situation]
      )
    ])
  )
)
const filterCounts = computed(() =>
  Object.fromEntries(
    FILTERS.map(({ id, test }) => [
      id,
      countNotices(
        inChosenSituations.value.filter((item) => test(item, store.agent.userId)),
        desk.situations
      )
    ])
  )
)
const visible = computed(() =>
  listCases(desk.items, {
    situations: desk.situations,
    filter: desk.filter,
    search: desk.search,
    order: desk.order,
    direction: desk.direction,
    stateName: (state) => t(`viajud.state.${state}`),
    userId: store.agent.userId
  })
)
const totalPages = computed(() => Math.max(1, Math.ceil(visible.value.length / desk.perPage)))
const shown = computed(() => {
  const start = (Math.min(desk.page, totalPages.value) - 1) * desk.perPage
  return visible.value.slice(start, start + desk.perPage)
})
const countText = computed(() => {
  const notices = visible.value.reduce((total, { rows }) => total + rows.length, 0)
  const cases = visible.value.length
  const count = t('viajud.count.notices', { count: notices }, notices)
  return cases < notices
    ? t('viajud.count.inCases', { notices: count, count: cases }, cases)
    : count
})

// ------------------------------------------------------------------ selection
const selectedItems = computed(() => desk.items.filter((item) => selected.value.has(item.id)))
const clearSelection = () => (selected.value = new Set())
const select = (id, checked) => {
  const next = new Set(selected.value)
  if (checked) next.add(id)
  else next.delete(id)
  selected.value = next
}
const selectAll = (ids, checked) => {
  const next = new Set(selected.value)
  ids.forEach((id) => (checked ? next.add(id) : next.delete(id)))
  selected.value = next
}
const { busy, runBulk } = useNoticesBulk({ clear: clearSelection })

const open = (item, event) => {
  const to = { name: 'viajud-case', params: { id: item.id } }
  if (event.ctrlKey || event.metaKey) window.open(router.resolve(to).href, '_blank', 'noopener')
  else router.push(to)
}

// ------------------------------------------------------------------ loading
const load = async ({ silent = false } = {}) => {
  if (!system.value) return
  const current = ++request
  const id = system.value
  if (!silent) {
    loading.value = true
    error.value = ''
  }
  try {
    const { data } = await api.getNotices(id)
    if (current !== request) return
    desk.items = data.data.itens
    store.setLists(data.data.listas)
    error.value = ''
    // What is no longer free leaves the selection.
    const free = new Set(
      desk.items.filter((item) => isSelectable(item, store.agent.userId)).map((item) => item.id)
    )
    selected.value = new Set([...selected.value].filter((other) => free.has(other)))
  } catch (failure) {
    if (current === request) error.value = errorMessage(failure)
  } finally {
    if (current === request) loading.value = false
  }
}

const changeSystem = (id) => {
  if (id && id !== system.value) router.push({ name: 'viajud-notices', params: { system: id } })
}

// Without a court in the address: the last one used, or the first with an access.
watch(
  [system, () => store.loaded],
  ([id, loaded]) => {
    if (id || !loaded || !store.activeDesks.length) return
    const last = store.activeDesks.find((other) => other.id === lastSystem.value)
    router.replace({
      name: 'viajud-notices',
      params: { system: (last || store.activeDesks[0]).id },
      query: route.query
    })
  },
  { immediate: true }
)

watch(
  system,
  (id) => {
    if (!id) return
    lastSystem.value = id
    clearSelection()
    openDesk(id)
    load({ silent: desk.items.length > 0 })
  },
  { immediate: true }
)

// A link with a filter, from the home or a notice of new ones: the list opens with just that filter, so
// it shows the number the link promised.
watch(
  () => [route.query.filtro, system.value],
  ([filter, id]) => {
    if (!filter || !id) return
    resetFilters()
    desk.filter = filterById(filter).id
    router.replace({ name: 'viajud-notices', params: { system: id } })
  },
  { immediate: true }
)

watch(
  [
    () => desk.search,
    () => desk.order,
    () => desk.direction,
    () => desk.filter,
    () => desk.situations
  ],
  () => {
    desk.page = 1
  }
)

useViajudEvents(() => load({ silent: true }))

const scroller = () => page.value?.scroller
onMounted(async () => {
  await nextTick()
  if (desk.scroll && scroller()) scroller().scrollTop = desk.scroll
})
onBeforeUnmount(() => {
  desk.scroll = scroller()?.scrollTop || 0
})
</script>
