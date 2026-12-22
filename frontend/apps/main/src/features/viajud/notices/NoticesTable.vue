<template>
  <div class="overflow-x-auto rounded-lg border border-border bg-card">
    <table class="w-full min-w-[56rem] table-fixed text-sm" :aria-label="t('viajud.notices.table')">
      <colgroup>
        <col class="w-11" />
        <col class="w-60" />
        <col />
        <col class="w-[7.5rem]" />
        <col class="w-[23%]" />
        <col class="w-[13rem]" />
      </colgroup>
      <thead class="border-b border-border bg-muted/40 text-left text-muted-foreground">
        <tr class="[&>th]:h-11 [&>th]:px-3 [&>th]:font-medium">
          <th scope="col" class="!pr-0">
            <Checkbox
              :checked="allSelected ? true : someSelected ? 'indeterminate' : false"
              :disabled="!selectableIds.length"
              :aria-label="t('viajud.notices.selectAll')"
              :title="t('viajud.notices.selectAll')"
              @update:checked="$emit('selectAll', selectableIds, !allSelected)"
            >
              <!-- A dash while only some are selected. -->
              <IconSome v-if="someSelected && !allSelected" class="size-3.5" aria-hidden="true" />
              <IconAll v-else class="size-3.5" aria-hidden="true" />
            </Checkbox>
          </th>
          <SortHeader
            column="processo"
            :label="t('viajud.case.title')"
            :order="order"
            :direction="direction"
            @sort="$emit('sort', $event)"
          />
          <SortHeader
            column="intimacao"
            :label="t('viajud.notice.title')"
            :order="order"
            :direction="direction"
            @sort="$emit('sort', $event)"
          />
          <SortHeader
            column="prazo"
            :label="t('viajud.notice.deadline')"
            :order="order"
            :direction="direction"
            date
            @sort="$emit('sort', $event)"
          />
          <SortHeader
            column="situacao"
            :label="t('viajud.notice.state')"
            :order="order"
            :direction="direction"
            @sort="$emit('sort', $event)"
          />
          <th scope="col">
            <span class="sr-only">{{ t('globals.terms.action', 2) }}</span>
          </th>
        </tr>
      </thead>

      <!-- One group per case: its number, owner and check once, and a line for each notice. -->
      <tbody
        v-for="{ item, rows } in cases"
        :key="item.id"
        class="border-b border-border/60 transition-colors last:border-0"
        :class="[
          selected.has(item.id) ? 'bg-accent' : 'hover:bg-muted/40',
          lockedByOther(item) && 'text-muted-foreground'
        ]"
        @click="onRowClick($event, item)"
      >
        <tr
          v-for="(row, index) in rows"
          :key="row.key"
          class="[&>td]:px-3 [&>td]:py-3 [&>td]:align-top"
          :class="{ '[&>td.notice-cell]:border-t [&>td.notice-cell]:border-border/60': index > 0 }"
        >
          <td v-if="index === 0" :rowspan="rows.length" class="!pr-0" @click.stop>
            <Checkbox
              :checked="selected.has(item.id)"
              :disabled="!isSelectable(item, agent.userId)"
              :aria-label="t('viajud.notices.selectCase', { number: item.numero })"
              @update:checked="$emit('select', item.id, $event)"
            />
          </td>
          <td v-if="index === 0" :rowspan="rows.length">
            <router-link
              class="block truncate rounded-sm font-medium tabular-nums text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              :to="{ name: 'viajud-case', params: { id: item.id } }"
              :title="item.numero"
            >
              {{ item.numero }}
            </router-link>
            <p
              v-for="line in [describeCase(item).kind, describeCase(item).unit].filter(Boolean)"
              :key="line"
              class="truncate text-xs text-muted-foreground"
              :title="line"
            >
              {{ line }}
            </p>
            <div class="mt-1 flex flex-wrap gap-1 empty:hidden"><CaseTags :item="item" /></div>
            <CaseOwner
              class="mt-1 text-xs [&>button:first-child]:-ml-1.5"
              :item="item"
              :lock="lockOf(item)"
              :free="t('viajud.owner.free')"
              @run="(action) => $emit('run', action, item)"
            />
          </td>
          <td class="notice-cell">
            <p class="line-clamp-3 [overflow-wrap:anywhere]" :title="row.notice.evento">
              {{ row.notice.evento }}
            </p>
            <p
              class="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]"
              :title="describeNotice(item, row.notice)"
            >
              {{ describeNotice(item, row.notice) }}
            </p>
          </td>
          <td class="notice-cell">
            <NoticePeriod :item="item" :notice="row.notice" :live="deadlineIsLive(item, row.act)" />
          </td>
          <td
            v-if="index === 0 || perNotice(item)"
            class="notice-cell"
            :rowspan="perNotice(item) ? 1 : rows.length"
          >
            <NoticeState :item="item" :act="row.act" />
          </td>
          <td
            v-if="index === 0 || perNotice(item)"
            class="notice-cell"
            :rowspan="perNotice(item) ? 1 : rows.length"
            @click.stop
          >
            <NoticeActions
              class="justify-end"
              :item="item"
              :row="row"
              :first="index === 0"
              @run="(action) => $emit('run', action, item)"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAll from '~icons/material-symbols/check-outline-rounded'
import IconSome from '~icons/material-symbols/remove-outline-rounded'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import { useViajudStore } from '@main/stores/viajud'
import CaseOwner from '../components/CaseOwner.vue'
import { caseActions, deadlineIsLive, isProjudi, isSelectable } from '../lib/cases'
import CaseTags from './CaseTags.vue'
import NoticeActions from './NoticeActions.vue'
import NoticePeriod from './NoticePeriod.vue'
import NoticeState from './NoticeState.vue'
import SortHeader from './SortHeader.vue'
import { useNoticeRow } from './useNoticeRow'

const props = defineProps({
  // From listCases: [{ item, rows }]
  cases: { type: Array, required: true },
  selected: { type: Set, required: true },
  order: { type: String, required: true },
  direction: { type: String, required: true }
})
const emit = defineEmits(['select', 'selectAll', 'run', 'open', 'sort'])

const { t } = useI18n()
const store = useViajudStore()
const { describeCase, describeNotice } = useNoticeRow()
const agent = computed(() => store.agent)

const selectableIds = computed(() =>
  props.cases
    .map(({ item }) => item)
    .filter((item) => isSelectable(item, agent.value.userId))
    .map((item) => item.id)
)
const allSelected = computed(
  () => selectableIds.value.length > 0 && selectableIds.value.every((id) => props.selected.has(id))
)
const someSelected = computed(() => selectableIds.value.some((id) => props.selected.has(id)))

// On Projudi each notice has its own waiver, and so its own state; on eproc the case has one.
const perNotice = (item) => isProjudi(item.sistema)
const lockedByOther = (item) => item.bloqueado_por && item.bloqueado_por !== agent.value.userId
const lockOf = (item) => caseActions(item, agent.value).lock

const onRowClick = (event, item) => {
  if (event.target.closest('a, button') || window.getSelection()?.toString()) return
  emit('open', item, event)
}
</script>
