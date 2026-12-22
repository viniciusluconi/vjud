<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-3">
      <SearchInput
        v-model="search"
        class="min-w-0 flex-1 basis-60 sm:max-w-md"
        :placeholder="t('viajud.notices.search')"
        :clear-label="t('globals.messages.clearSearch')"
      />
      <div class="flex items-center gap-2">
        <Label :for="orderId" class="whitespace-nowrap text-muted-foreground max-sm:sr-only">
          {{ t('globals.messages.sortBy') }}
        </Label>
        <Select v-model="order">
          <SelectTrigger :id="orderId" class="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="value in ORDERS" :key="value" :value="value">
              {{ t(`viajud.order.${value}`) }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <fieldset class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <legend class="sr-only">{{ t('viajud.notices.situation') }}</legend>
      <div v-for="situation in SITUATIONS" :key="situation" class="flex items-center gap-2">
        <Checkbox
          :id="`${orderId}-${situation}`"
          :checked="situations.includes(situation)"
          @update:checked="toggleSituation(situation)"
        />
        <Label :for="`${orderId}-${situation}`" class="cursor-pointer font-normal">
          {{ t(`viajud.situation.${software}.${situation}`) }}
          <span class="tabular-nums text-muted-foreground">{{ situationCounts[situation] }}</span>
        </Label>
      </div>
    </fieldset>

    <div
      class="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
      role="group"
      :aria-label="t('viajud.notices.filterByState')"
    >
      <Button
        v-for="option in shownFilters"
        :key="option.id"
        size="sm"
        :variant="filter === option.id ? 'default' : 'secondary'"
        class="shrink-0"
        :aria-pressed="filter === option.id"
        @click="filter = option.id"
      >
        {{ t(`viajud.filter.${option.id}`) }}
        <span class="tabular-nums" :class="{ 'text-muted-foreground': filter !== option.id }">
          {{ filterCounts[option.id] || 0 }}
        </span>
      </Button>
    </div>
  </div>
</template>

<script setup>
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import { Label } from '@shared-ui/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import { FILTERS, ORDERS, SITUATIONS } from '../lib/cases'

const props = defineProps({
  // The words of the system: 'projudi' or 'eproc'.
  software: { type: String, required: true },
  situationCounts: { type: Object, required: true },
  filterCounts: { type: Object, required: true }
})
const search = defineModel('search', { type: String, default: '' })
const order = defineModel('order', { type: String, default: 'prazo' })
const filter = defineModel('filter', { type: String, default: 'todas' })
const situations = defineModel('situations', { type: Array, required: true })

const { t } = useI18n()
const orderId = useId()

// Empty filters stay out, except the one in use.
const shownFilters = computed(() =>
  FILTERS.filter(({ id }) => id === 'todas' || id === filter.value || props.filterCounts[id])
)

// The list is never without a situation: unchecking the last one does nothing.
const toggleSituation = (situation) => {
  const next = SITUATIONS.filter((other) =>
    other === situation ? !situations.value.includes(situation) : situations.value.includes(other)
  )
  situations.value = next.length ? next : [...situations.value]
}
</script>
