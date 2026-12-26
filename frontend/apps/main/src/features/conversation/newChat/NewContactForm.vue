<template>
  <!-- WhatsApp's "New contact": the names and the phone on plain lines, and one button. -->
  <form class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6 pt-4" novalidate @submit.prevent="submit">
    <div class="flex justify-center">
      <Avatar class="size-24 rounded-full">
        <AvatarFallback :name="firstName" />
      </Avatar>
    </div>

    <label :class="FIELD_CLASS">
      <span :class="LABEL_CLASS">{{ t('globals.terms.name', 1) }}</span>
      <input ref="nameEl" v-model="firstName" type="text" maxlength="140" autocomplete="off" :class="INPUT_CLASS" />
    </label>
    <label :class="FIELD_CLASS">
      <span :class="LABEL_CLASS">{{ t('globals.terms.lastName', 1) }}</span>
      <input v-model="lastName" type="text" maxlength="140" autocomplete="off" :class="INPUT_CLASS" />
    </label>

    <div :class="FIELD_CLASS">
      <span :class="LABEL_CLASS">{{ t('globals.terms.phoneNumber', 1) }}</span>
      <div class="flex items-center gap-2">
        <div class="w-fit shrink-0">
          <ComboBox
            v-model="country"
            :items="countries"
            :placeholder="t('globals.terms.country')"
            :aria-label="t('globals.terms.countryCode')"
            buttonClass="h-9 min-w-16 border-0 bg-transparent px-0 font-normal shadow-none hover:bg-transparent"
          >
            <template #item="{ item }">
              <span class="text-sm">{{ item.emoji }} {{ item.label }} ({{ item.calling_code }})</span>
            </template>
            <template #selected="{ selected }">
              <span v-if="selected" class="text-base">{{ selected.emoji }} {{ selected.calling_code }}</span>
            </template>
          </ComboBox>
        </div>
        <input
          v-model="phone"
          type="tel"
          inputmode="tel"
          autocomplete="off"
          :aria-label="t('globals.terms.phoneNumber', 1)"
          :class="INPUT_CLASS"
        />
      </div>
    </div>

    <Button type="submit" class="h-11 w-full rounded-full" :disabled="!number || !firstName.trim()" :isLoading="busy">
      {{ t('conversation.newChat.message') }}
    </Button>
  </form>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarFallback } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import ComboBox from '@shared-ui/components/ui/combobox/ComboBox.vue'
import { useCountries } from '@shared-ui/composables/useCountries'
import { defaultCountryCode } from '@shared-ui/utils/phone.js'
import { parseTypedNumber } from './newChat.js'

const FIELD_CLASS =
  'block border-b border-border pb-1 transition-colors duration-150 focus-within:border-primary'
const LABEL_CLASS = 'block text-sm text-muted-foreground'
const INPUT_CLASS = 'h-9 w-full min-w-0 bg-transparent text-base outline-none'

const props = defineProps({
  busy: { type: Boolean, default: false },
  initialPhone: { type: String, default: '' }
})
const emit = defineEmits(['submit'])
const { t } = useI18n()
const countries = useCountries()

const nameEl = ref(null)
const firstName = ref('')
const lastName = ref('')
const country = ref(defaultCountryCode())
const phone = ref(props.initialPhone)

const number = computed(() => parseTypedNumber(phone.value, country.value))

const submit = () => {
  if (!number.value || !firstName.value.trim() || props.busy) return
  emit('submit', {
    ...number.value,
    first_name: firstName.value.trim(),
    last_name: lastName.value.trim()
  })
}

onMounted(() => nameEl.value?.focus())
</script>
