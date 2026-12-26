<template>
  <div class="relative overflow-auto rounded-lg border bg-card">
    <table class="w-full table-auto text-sm">
      <thead>
        <tr class="border-b">
          <th
            v-for="(header, index) in headers"
            :key="index"
            scope="col"
            class="h-12 whitespace-nowrap px-4 text-left text-sm font-semibold tracking-label text-muted-foreground"
          >
            {{ header }}
          </th>
          <th v-if="showDelete" scope="col" class="w-px px-4"></th>
        </tr>
      </thead>
      <tbody class="divide-y divide-border">
        <!-- Loading State -->
        <template v-if="loading">
          <tr v-for="i in skeletonRows" :key="`skeleton-${i}`">
            <td
              v-for="(header, index) in headers"
              :key="`skeleton-cell-${index}`"
              class="px-4 py-3"
            >
              <Skeleton class="h-4 w-[85%]" />
            </td>
            <td v-if="showDelete" class="px-4 py-2">
              <Skeleton class="size-8 rounded-full" />
            </td>
          </tr>
        </template>

        <!-- No Results State -->
        <template v-else-if="data.length === 0">
          <tr>
            <td
              :colspan="headers.length + (showDelete ? 1 : 0)"
              class="px-4 py-10 text-center text-muted-foreground"
            >
              <IconSearchOff class="mx-auto mb-2 size-8" aria-hidden="true" />
              {{ $t('globals.messages.noResultsFound') }}
            </td>
          </tr>
        </template>

        <!-- Data Rows -->
        <template v-else>
          <tr
            v-for="(item, index) in data"
            :key="index"
            class="transition-colors can-hover:hover:bg-[var(--chat-hover)]"
          >
            <td v-for="key in keys" :key="key" class="px-4 py-3 break-words text-foreground">
              <slot :name="`cell-${key}`" :value="item[key]" :item="item">
                {{ item[key] }}
              </slot>
            </td>
            <td v-if="showDelete" class="px-4 py-2 text-muted-foreground">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                :aria-label="$t('globals.messages.delete')"
                @click="deleteItem(item)"
              >
                <IconDelete aria-hidden="true" />
              </Button>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconSearchOff from '~icons/material-symbols/search-off-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Skeleton } from '@shared-ui/components/ui/skeleton'

defineProps({
  headers: {
    type: Array,
    required: true,
    default: () => []
  },
  keys: {
    type: Array,
    required: true,
    default: () => []
  },
  data: {
    type: Array,
    required: true,
    default: () => []
  },
  showDelete: {
    type: Boolean,
    default: true
  },
  loading: {
    type: Boolean,
    default: false
  },
  skeletonRows: {
    type: Number,
    default: 5
  }
})

const emit = defineEmits(['deleteItem'])

function deleteItem(item) {
  emit('deleteItem', item)
}
</script>
