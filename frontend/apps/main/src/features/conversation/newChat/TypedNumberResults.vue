<template>
  <!-- What the "new conversation" panel shows for a typed number, inside the chat list's search. -->
  <section :aria-label="heading">
    <h3 class="px-[13px] pb-2 pt-4 text-sm font-medium text-muted-foreground">{{ heading }}</h3>
    <button
      v-for="row in rows"
      :key="row.key"
      type="button"
      class="flex h-[72px] w-full items-center gap-[15px] rounded-lg pl-[13px] pr-4 text-left text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]"
      :disabled="busy"
      @click="pick(row)"
    >
      <Avatar class="size-12 shrink-0 rounded-full">
        <AvatarImage :src="row.avatar" class="object-cover" />
        <AvatarFallback :name="row.avatarName" />
      </Avatar>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-base leading-[22px]">{{ row.title }}</span>
        <span v-if="row.detail" class="block truncate text-sm leading-5 text-muted-foreground">{{
          row.detail
        }}</span>
      </span>
      <IconProgressActivity
        v-if="busy && picked === row.key"
        class="size-5 shrink-0 animate-spin text-muted-foreground"
        aria-hidden="true"
      />
      <span v-else class="shrink-0 text-sm font-medium text-primary">{{
        t('conversation.newChat.message')
      }}</span>
    </button>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import { contactName } from './newChat.js'

const props = defineProps({
  contacts: { type: Array, default: () => [] },
  // { country, number } when no contact has the typed number.
  newNumber: { type: Object, default: null },
  // The inbox the message leaves from, named when there is more than one.
  inboxName: { type: String, default: '' },
  busy: { type: Boolean, default: false }
})
const emit = defineEmits(['pickContact', 'pickNumber'])

const { t } = useI18n()
const picked = ref(null)

const heading = computed(() =>
  t(props.contacts.length ? 'conversation.newChat.contacts' : 'conversation.newChat.notInContacts')
)
const sendFrom = computed(() =>
  props.inboxName ? `${t('conversation.newChat.sendFrom')} ${props.inboxName}` : ''
)
const rows = computed(() => {
  if (props.contacts.length) {
    return props.contacts.map((contact) => {
      const phone = formatPhoneNumber(contact.phone_number, contact.phone_number_country_code)
      const name = contactName(contact)
      return {
        key: contact.id,
        contact,
        title: name || phone,
        detail: [name && name !== phone ? phone : '', sendFrom.value].filter(Boolean).join(' · '),
        avatar: contact.avatar_url || '',
        avatarName: name
      }
    })
  }
  if (!props.newNumber) return []
  const { number } = props.newNumber
  return [
    {
      key: number,
      title: formatPhoneNumber(number),
      detail: sendFrom.value,
      avatar: '',
      avatarName: number
    }
  ]
})

const pick = (row) => {
  picked.value = row.key
  if (row.contact) emit('pickContact', row.contact)
  else emit('pickNumber')
}
</script>
