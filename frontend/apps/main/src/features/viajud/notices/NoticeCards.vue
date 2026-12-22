<template>
  <!-- The list on phones and narrow windows. -->
  <ul class="space-y-3">
    <li
      v-for="{ item, rows } in cases"
      :key="item.id"
      class="rounded-lg border border-border bg-card p-3.5 text-sm"
      :class="{ 'border-primary/50 bg-accent': selected.has(item.id) }"
    >
      <div class="flex items-start gap-3">
        <Checkbox
          class="mt-0.5"
          :checked="selected.has(item.id)"
          :disabled="!isSelectable(item, store.agent.userId)"
          :aria-label="t('viajud.notices.selectCase', { number: item.numero })"
          @update:checked="$emit('select', item.id, $event)"
        />
        <router-link
          class="min-w-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :to="{ name: 'viajud-case', params: { id: item.id } }"
        >
          <span class="block truncate font-semibold tabular-nums">{{ item.numero }}</span>
          <span
            v-for="line in [describeCase(item).kind, describeCase(item).unit].filter(Boolean)"
            :key="line"
            class="block truncate text-xs text-muted-foreground"
          >
            {{ line }}
          </span>
        </router-link>
      </div>
      <div class="mt-2 flex flex-wrap gap-1 empty:hidden"><CaseTags :item="item" /></div>

      <div
        v-for="(row, index) in rows"
        :key="row.key"
        class="mt-3 space-y-2.5 border-t border-border/60 pt-3"
      >
        <div>
          <p class="line-clamp-3 [overflow-wrap:anywhere]">{{ row.notice.evento }}</p>
          <p class="text-xs text-muted-foreground">{{ describeNotice(item, row.notice) }}</p>
        </div>
        <NoticePeriod
          class="block"
          labelled
          :item="item"
          :notice="row.notice"
          :live="deadlineIsLive(item, row.act)"
        />
        <template v-if="index === 0 || isProjudi(item.sistema)">
          <NoticeState :item="item" :act="row.act" />
          <NoticeActions
            class="[&_button]:min-h-10"
            :item="item"
            :row="row"
            :first="index === 0"
            @run="(action) => $emit('run', action, item)"
          />
        </template>
      </div>
      <div class="mt-3 border-t border-border/60 pt-2.5">
        <CaseOwner
          :item="item"
          :lock="caseActions(item, store.agent).lock"
          :free="t('viajud.owner.free')"
          @run="(action) => $emit('run', action, item)"
        />
      </div>
    </li>
  </ul>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import { useViajudStore } from '@main/stores/viajud'
import CaseOwner from '../components/CaseOwner.vue'
import { caseActions, deadlineIsLive, isProjudi, isSelectable } from '../lib/cases'
import CaseTags from './CaseTags.vue'
import NoticeActions from './NoticeActions.vue'
import NoticePeriod from './NoticePeriod.vue'
import NoticeState from './NoticeState.vue'
import { useNoticeRow } from './useNoticeRow'

defineProps({
  cases: { type: Array, required: true },
  selected: { type: Set, required: true }
})
defineEmits(['select', 'run'])
const { t } = useI18n()
const store = useViajudStore()
const { describeCase, describeNotice } = useNoticeRow()
</script>
