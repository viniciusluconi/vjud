<template>
  <!-- On phones: one card per case. -->
  <ul v-if="narrow" class="space-y-2.5">
    <li v-for="row in rows" :key="row.id">
      <router-link
        :to="{ name: 'viajud-case', params: { id: row.id } }"
        class="block space-y-1 rounded-lg border border-border bg-card p-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span class="block truncate font-semibold tabular-nums">{{ row.number }}</span>
        <span class="block text-xs text-muted-foreground">{{ row.meta }}</span>
        <span v-if="row.author || row.defendant" class="line-clamp-2">
          {{ [row.author, row.defendant].filter(Boolean).join(' × ') }}
        </span>
        <span v-if="row.kind || row.unit" class="line-clamp-2 text-xs text-muted-foreground">
          {{ [row.kind, row.unit].filter(Boolean).join(' · ') }}
        </span>
        <span v-if="row.event" class="line-clamp-2 text-xs text-muted-foreground">
          {{ [row.eventDate, row.event].filter(Boolean).join(' · ') }}
        </span>
      </router-link>
    </li>
  </ul>

  <div v-else class="overflow-x-auto rounded-lg border border-border bg-card">
    <table class="w-full min-w-[60rem] table-fixed text-sm" :aria-label="t('viajud.cases.table')">
      <colgroup>
        <col class="w-60" />
        <col />
        <col />
        <col />
        <col />
        <col class="w-[22%]" />
      </colgroup>
      <thead class="border-b border-border bg-muted/40 text-left text-muted-foreground">
        <tr class="[&>th]:h-11 [&>th]:px-3 [&>th]:font-medium">
          <th scope="col">{{ t('viajud.case.title') }}</th>
          <th scope="col">{{ t('viajud.cases.author') }}</th>
          <th scope="col">{{ t('viajud.cases.defendant') }}</th>
          <th scope="col">{{ t('viajud.cases.kind') }}</th>
          <th scope="col">{{ t('viajud.cases.unit') }}</th>
          <th scope="col">{{ t('viajud.cases.lastEvent') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.id"
          class="cursor-pointer border-b border-border/60 align-top transition-colors last:border-0 hover:bg-muted/40 [&>td]:px-3 [&>td]:py-3"
          @click="open($event, row.id)"
        >
          <td>
            <router-link
              class="block truncate rounded-sm font-medium tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              :to="{ name: 'viajud-case', params: { id: row.id } }"
              :title="row.number"
            >
              {{ row.number }}
            </router-link>
            <span class="block text-xs text-muted-foreground">{{ row.meta }}</span>
          </td>
          <td v-for="field in ['author', 'defendant', 'kind', 'unit']" :key="field">
            <span
              v-if="row[field]"
              class="line-clamp-2 [overflow-wrap:anywhere]"
              :title="row[field]"
              >{{ row[field] }}</span
            >
            <span v-else class="text-muted-foreground">—</span>
          </td>
          <td>
            <template v-if="row.event">
              <span class="block text-xs tabular-nums text-muted-foreground">{{
                row.eventDate
              }}</span>
              <span class="line-clamp-2 [overflow-wrap:anywhere]" :title="row.event">{{
                row.event
              }}</span>
            </template>
            <span v-else class="text-muted-foreground">—</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import { courtUnitName, titleCase } from '../lib/text'

const props = defineProps({
  // The API's `processos`.
  cases: { type: Array, required: true },
  narrow: { type: Boolean, default: false }
})

const { t } = useI18n()
const router = useRouter()
const store = useViajudStore()

const rows = computed(() =>
  props.cases.map((item) => ({
    id: item.id,
    number: item.numero,
    meta: [
      item.sistema_nome || store.nameOf(item.sistema),
      item.versao ? t('viajud.cases.petitionVersion', { version: item.versao }) : '',
      !item.na_lista && item.origem === 'cadastro' ? t('viajud.cases.byNumber') : ''
    ]
      .filter(Boolean)
      .join(' · '),
    author: item.autor,
    defendant: item.reu,
    kind: titleCase(item.classe),
    unit: courtUnitName(item.juizo, store.courtOf(item.sistema)),
    event: item.ultimo_evento,
    eventDate: item.ultimo_evento_data
  }))
)

// The whole row opens the case; its number is the link, for the keyboard and for new tabs.
const open = (event, id) => {
  if (event.target.closest('a') || window.getSelection()?.toString()) return
  router.push({ name: 'viajud-case', params: { id } })
}
</script>
