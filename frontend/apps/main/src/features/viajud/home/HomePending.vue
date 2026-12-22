<template>
  <SectionCard :title="t('viajud.home.situation')">
    <ul class="-mx-2">
      <li v-for="row in rows" :key="row.filter">
        <component
          :is="row.links.length === 1 ? RouterLink : 'div'"
          :to="row.links[0]?.to"
          class="flex min-h-10 items-center gap-2.5 rounded-xl px-2 text-sm"
          :class="[
            row.links.length === 1 &&
              'outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring',
            !row.total && 'text-muted-foreground'
          ]"
        >
          <span
            class="size-2 shrink-0 rounded-full"
            :class="row.total ? row.dot : 'bg-border'"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ t(`viajud.filter.${row.filter}`) }}</span>
          <span class="font-semibold tabular-nums">{{ format.count(row.total) }}</span>
          <IconChevronRight
            class="size-4 text-muted-foreground"
            :class="{ invisible: row.links.length !== 1 }"
            aria-hidden="true"
          />
        </component>
        <div v-if="row.links.length > 1" class="flex flex-wrap gap-1.5 pb-2 pl-6 pr-2">
          <router-link
            v-for="link in row.links"
            :key="link.system"
            :to="link.to"
            :class="buttonVariants({ variant: 'secondary', size: 'xs' })"
            :aria-label="`${t(`viajud.filter.${row.filter}`)}, ${store.labelOf(link.system)}: ${link.count}`"
          >
            {{ store.labelOf(link.system) }}
            <span class="tabular-nums text-muted-foreground">{{ format.count(link.count) }}</span>
          </router-link>
        </div>
      </li>
    </ul>
  </SectionCard>
</template>

<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { buttonVariants } from '@shared-ui/components/ui/button'
import { useViajudStore } from '@main/stores/viajud'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'

// What needs attention first, then the normal path of the work.
const ROWS = [
  ['erro', 'bg-destructive'],
  ['conferir', 'bg-warning'],
  ['novas', 'bg-primary'],
  ['andamento', 'bg-muted-foreground'],
  ['prontas', 'bg-success'],
  ['sem_peca', 'bg-muted-foreground'],
  ['minhas', 'bg-muted-foreground']
]

const props = defineProps({
  // { <filter>: { total, por_sistema: { <system>: count } } }
  pending: { type: Object, required: true }
})

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()

const rows = computed(() =>
  ROWS.map(([filter, dot]) => {
    const group = props.pending[filter] || { total: 0, por_sistema: {} }
    return {
      filter,
      dot,
      total: group.total,
      links: Object.entries(group.por_sistema || {}).map(([system, count]) => ({
        system,
        count,
        to: { name: 'viajud-notices', params: { system }, query: { filtro: filter } }
      }))
    }
  })
)
</script>
