<template>
  <form @submit="onSubmit" class="space-y-8">
    <FormGrid>
      <FormField v-slot="{ componentField }" name="name">
        <FormItem>
          <FormLabel>
            {{ t('globals.terms.name') }}
          </FormLabel>
          <FormControl>
            <Input maxlength="140" type="text" placeholder="" v-bind="componentField" />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="description">
        <FormItem>
          <FormLabel>
            {{ t('globals.terms.description') }}
          </FormLabel>
          <FormControl>
            <Input maxlength="300" type="text" placeholder="" v-bind="componentField" />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <FormField v-slot="{ componentField }" name="is_always_open">
      <FormItem>
        <FormLabel>
          {{ t('admin.businessHours.setBusinessHours') }}
        </FormLabel>
        <FormControl>
          <RadioGroup v-bind="componentField">
            <div class="flex flex-col space-y-2">
              <div class="flex items-center space-x-3">
                <RadioGroupItem id="r1" :value="true" />
                <Label for="r1">{{ t('admin.businessHours.alwaysOpen24x7') }}</Label>
              </div>
              <div class="flex items-center space-x-3">
                <RadioGroupItem id="r2" :value="false" />
                <Label for="r2">{{ t('admin.businessHours.customBusinessHours') }}</Label>
              </div>
            </div>
          </RadioGroup>
        </FormControl>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormField name="hours">
      <div v-if="form.values.is_always_open === false">
        <FormItem>
          <div class="space-y-4">
            <div
              v-for="day in WEEKDAYS"
              :key="day"
              class="business-hours-row grid items-center gap-2"
            >
              <div class="flex items-center space-x-3">
                <Checkbox
                  :id="day"
                  :checked="!!selectedDays[day]"
                  @update:checked="handleDayToggle(day, $event)"
                />
                <Label :id="`${day}-label`" :for="day" class="inline-block first-letter:uppercase">
                  {{ weekdayName(day) }}
                </Label>
              </div>
              <div
                class="grid min-w-0 max-w-56 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"
              >
                <div class="min-w-0">
                  <span :id="`${day}-from`" class="sr-only">{{ t('globals.terms.from') }}</span>
                  <TimeField
                    class="min-w-0"
                    :aria-labelledby="`${day}-label ${day}-from`"
                    :modelValue="hours[day]?.open ?? '09:00'"
                    @update:modelValue="(val) => updateHours(day, 'open', val)"
                    :disabled="!selectedDays[day]"
                  />
                </div>
                <span :id="`${day}-to`" class="text-muted-foreground">{{
                  t('globals.terms.to')
                }}</span>
                <div class="min-w-0">
                  <TimeField
                    class="min-w-0"
                    :aria-labelledby="`${day}-label ${day}-to`"
                    :modelValue="hours[day]?.close ?? '17:00'"
                    @update:modelValue="(val) => updateHours(day, 'close', val)"
                    :disabled="!selectedDays[day]"
                  />
                </div>
              </div>
            </div>
          </div>
          <FormMessage />
        </FormItem>
      </div>
    </FormField>

    <Dialog :open="openHolidayForm" @update:open="openHolidayForm = false">
      <section class="space-y-4" aria-labelledby="holidays-heading">
        <div class="flex items-center justify-between gap-4">
          <h3 id="holidays-heading" class="ui-heading">{{ t('businessHour.holidays') }}</h3>
          <DialogTrigger as-child>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="shrink-0"
              @click="openHolidayForm = true"
            >
              <IconAdd aria-hidden="true" />
              {{ t('businessHour.newHoliday') }}
            </Button>
          </DialogTrigger>
        </div>
        <SimpleTable
          :headers="[t('globals.terms.name'), t('globals.terms.date')]"
          :keys="['name', 'date']"
          :data="holidays"
          @deleteItem="deleteHoliday"
        >
          <template #cell-date="{ value }">{{ longDate(value) }}</template>
        </SimpleTable>
      </section>
      <DialogContent class="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>
            {{ t('businessHour.newHoliday') }}
          </DialogTitle>
          <DialogDescription />
        </DialogHeader>
        <div class="grid gap-4">
          <div class="space-y-2">
            <Label for="holiday_name">{{ t('globals.terms.name') }}</Label>
            <Input id="holiday_name" ref="holidayNameRef" v-model="holidayName" />
          </div>
          <div class="space-y-2">
            <Label for="date">{{ t('globals.terms.date') }}</Label>
            <Popover :open="datePickerOpen" @update:open="datePickerOpen = $event">
              <PopoverTrigger as-child>
                <Button
                  type="button"
                  id="date"
                  variant="field"
                  :class="cn('w-full min-w-0 justify-start', !holidayDate && 'text-muted-foreground')"
                >
                  <IconCalendarToday class="text-muted-foreground" />
                  {{ holidayDate ? longDate(holidayDate.toString()) : t('globals.terms.pickDate') }}
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-auto p-0">
                <Calendar v-model="holidayDate" @update:model-value="datePickerOpen = false" />
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" :disabled="!holidayName || !holidayDate" @click="saveHoliday">
            {{ t('globals.messages.add') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Button type="submit" :disabled="isLoading" :isLoading="isLoading">{{ submitLabel }}</Button>
  </form>
</template>

<script setup>
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { ref, watch, reactive, computed, nextTick } from 'vue'
import { Button } from '@shared-ui/components/ui/button/index.js'
import { useForm } from 'vee-validate'
import { revealFormError } from '@shared-ui/utils/inView'
import { toTypedSchema } from '@vee-validate/zod'
import { createFormSchema } from './formSchema.js'
import { Checkbox } from '@shared-ui/components/ui/checkbox/index.js'
import { Label } from '@shared-ui/components/ui/label/index.js'
import { RadioGroup, RadioGroupItem } from '@shared-ui/components/ui/radio-group/index.js'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@shared-ui/components/ui/form/index.js'
import { Calendar } from '@shared-ui/components/ui/calendar/index.js'
import { Input } from '@shared-ui/components/ui/input/index.js'
import TimeField from '@shared-ui/components/TimeField.vue'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover/index.js'
import { cn } from '@shared-ui/lib/utils.js'
import { format, parseISO } from 'date-fns'
import { WEEKDAYS, weekdayName } from '@main/constants/date.js'
import IconAdd from '~icons/material-symbols/add-rounded'
import IconCalendarToday from '~icons/material-symbols/calendar-today-outline-rounded'
import { useI18n } from 'vue-i18n'
import SimpleTable from '@main/components/table/SimpleTable.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@shared-ui/components/ui/dialog/index.js'

const props = defineProps({
  initialValues: {
    type: Object,
    required: false
  },
  submitForm: {
    type: Function,
    required: true
  },
  submitLabel: {
    type: String,
    required: false,
    default: () => ''
  },
  isNewForm: {
    type: Boolean
  },
  isLoading: {
    type: Boolean,
    required: false
  }
})

const submitLabel = computed(() => {
  return (
    props.submitLabel ||
    (props.isNewForm ? t('globals.messages.create') : t('globals.messages.save'))
  )
})

let holidays = reactive([])
const holidayName = ref('')
const holidayDate = ref(null)
const selectedDays = ref({})
const hours = ref({})
const openHolidayForm = ref(false)
const datePickerOpen = ref(false)
const holidayNameRef = ref(null)
const { t } = useI18n()

watch(openHolidayForm, (isOpen) => {
  if (isOpen) {
    nextTick(() => {
      holidayNameRef.value?.$el?.focus()
    })
  }
})

const form = useForm({
  validationSchema: toTypedSchema(createFormSchema(t)),
  initialValues: {
    description: '',
    is_always_open: true
  }
})

const syncHoursToForm = () => {
  form.setFieldValue('hours', { ...hours.value })
}

const saveHoliday = () => {
  holidays.push({
    name: holidayName.value,
    date: holidayDate.value.toString()
  })
  holidayName.value = ''
  holidayDate.value = null
  openHolidayForm.value = false
}

const deleteHoliday = (item) => {
  holidays.splice(holidays.indexOf(item), 1)
}

// A holiday is a day, "2026-12-25", without a time zone.
const longDate = (day) => format(parseISO(day), 'PPP')

const handleDayToggle = (day, checked) => {
  selectedDays.value[day] = checked

  if (checked) {
    hours.value[day] = hours.value[day] || { open: '09:00', close: '17:00' }
  } else {
    delete hours.value[day]
  }

  syncHoursToForm()
}

const updateHours = (day, type, value) => {
  if (!hours.value[day]) {
    hours.value[day] = { open: '09:00', close: '17:00' }
  }
  hours.value[day][type] = value
  syncHoursToForm()
}

const onSubmit = form.handleSubmit((values) => {
  const businessHours = values.is_always_open === true ? {} : { ...hours.value }

  const finalValues = {
    ...values,
    hours: businessHours,
    holidays: [...holidays]
  }
  props.submitForm(finalValues)
}, revealFormError)

const initializeFromValues = (values) => {
  if (!values) return

  hours.value = {}
  selectedDays.value = {}
  holidays.length = 0

  if (values.hours && typeof values.hours === 'object') {
    // Copy each day: mutating a shared day object retriggers the watcher and resets the form.
    hours.value = Object.fromEntries(
      Object.entries(values.hours).map(([day, hour]) => [day, { ...hour }])
    )
    selectedDays.value = Object.keys(values.hours).reduce((acc, day) => {
      acc[day] = true
      return acc
    }, {})
  }

  if (values.holidays) {
    holidays.push(...values.holidays.map((holiday) => ({ ...holiday })))
  }

  form.setValues(values, false)
  syncHoursToForm()
}

watch(() => props.initialValues, initializeFromValues, { immediate: true, deep: true })
</script>

<style scoped>
@container (min-width: 32rem) {
  .business-hours-row {
    grid-template-columns: minmax(8rem, 1fr) minmax(0, 14rem);
  }
}
</style>
