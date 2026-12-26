<template>
  <div class="min-h-0 flex-1 flex flex-col">
    <div class="pb-4">
      <AdminToolbar class="mb-5">
        <template #left>
          <div class="flex items-center gap-2">
            <!-- Filter Popover -->
            <Popover :open="filtersOpen" @update:open="filtersOpen = $event">
              <PopoverTrigger as-child>
                <Button type="button" variant="outline" class="gap-2">
                  <IconFilterList />
                  <span>{{ t('globals.terms.filter', 1) }}</span>
                  <span
                    v-if="filters.length > 0"
                    class="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground"
                  >
                    {{ filters.length }}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-full p-4 flex flex-col gap-4">
                <div class="w-[32rem] max-w-full">
                  <FilterBuilder
                    :fields="filterFields"
                    :showButtons="true"
                    v-model="filters"
                    @apply="applyFilters"
                    @clear="applyFilters"
                  />
                </div>
              </PopoverContent>
            </Popover>

            <!-- Order By Popover -->
            <Popover>
              <PopoverTrigger as-child>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  :aria-label="t('globals.messages.sortBy')"
                >
                  <IconSort class="text-muted-foreground cursor-pointer" />
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-[200px] p-4 flex flex-col gap-4">
                <!-- order by field -->
                <Select v-model="orderByField">
                  <SelectTrigger class="w-full">
                    <SelectValue :placeholder="orderByField" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem :value="'activity_logs.created_at'">
                      {{ t('globals.terms.createdAt') }}
                    </SelectItem>
                  </SelectContent>
                </Select>

                <!-- order by direction -->
                <Select v-model="orderByDirection">
                  <SelectTrigger class="w-full">
                    <SelectValue :placeholder="orderByDirection" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem :value="'asc'">{{ t('globals.terms.ascending') }}</SelectItem>
                    <SelectItem :value="'desc'">{{ t('globals.terms.descending') }}</SelectItem>
                  </SelectContent>
                </Select>
              </PopoverContent>
            </Popover>
          </div>
        </template>
      </AdminToolbar>

      <div class="w-full overflow-x-auto">
        <SimpleTable
          :headers="[
            t('globals.terms.name'),
            t('globals.terms.timestamp'),
            t('globals.terms.ipAddress')
          ]"
          :keys="['activity_description', 'created_at', 'ip']"
          :data="activityLogs"
          :showDelete="false"
          :loading="loading"
          :skeletonRows="15"
        >
          <template #cell-created_at="{ value }">
            <TableDate :value="value" />
          </template>
        </SimpleTable>
      </div>
    </div>

    <PaginationBar
      class="sticky bottom-0 -mx-4 -mb-4 mt-auto sm:-mx-6 sm:-mb-6 sm:px-6"
      v-model:page="page"
      v-model:per-page="perPage"
      :total-pages="totalPages"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import AdminToolbar from '@main/layouts/admin/AdminToolbar.vue'
import { useStorage } from '@vueuse/core'
import SimpleTable from '@main/components/table/SimpleTable.vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import FilterBuilder from '@main/components/filter/FilterBuilder.vue'
import { Button } from '@shared-ui/components/ui/button'
import IconFilterList from '~icons/material-symbols/filter-list-outline-rounded'
import IconSort from '~icons/material-symbols/sort-outline-rounded'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { useActivityLogFilters } from '@main/composables/useActivityLogFilters'
import { useErrorToast } from '@main/composables/useErrorToast'
import { useI18n } from 'vue-i18n'
import TableDate from '@main/components/table/TableDate.vue'
import PaginationBar from '@main/components/pagination/PaginationBar.vue'
import api from '@main/api'

const activityLogs = ref([])
const { t } = useI18n()
const loading = ref(true)
const page = ref(1)
const perPage = ref(15)
const orderByField = ref('activity_logs.created_at')
const orderByDirection = ref('desc')
const totalPages = ref(0)
const filters = useStorage('activity-log-filters', [])
const filtersOpen = ref(false)
const { activityLogListFilters } = useActivityLogFilters()
const showError = useErrorToast()

const filterFields = computed(() =>
  Object.entries(activityLogListFilters.value).map(([field, value]) => ({
    model: 'activity_logs',
    label: value.label,
    field,
    type: value.type,
    operators: value.operators,
    options: value.options ?? [],
    entity: value.entity
  }))
)

// The results start again from their first page, which the watch below asks for.
function applyFilters() {
  filtersOpen.value = false
  if (page.value === 1) fetchActivityLogs()
  else page.value = 1
}

let requestSeq = 0
async function fetchActivityLogs() {
  const seq = ++requestSeq
  loading.value = true
  try {
    const resp = await api.getActivityLogs({
      page: page.value,
      page_size: perPage.value,
      filters: JSON.stringify(filters.value),
      order: orderByDirection.value,
      order_by: orderByField.value
    })
    if (seq !== requestSeq) return
    activityLogs.value = resp.data.data.results
    totalPages.value = resp.data.data.total_pages
  } catch (error) {
    if (seq !== requestSeq) return
    activityLogs.value = []
    showError(error)
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch([page, perPage, orderByField, orderByDirection], fetchActivityLogs)

onMounted(fetchActivityLogs)
</script>
