<template>
  <!-- WhatsApp Web's "New chat": a drawer over the chat list, with the search first, then the contacts. -->
  <Transition
    enter-active-class="transition-transform duration-200 ease-out motion-reduce:transition-none"
    enter-from-class="-translate-x-full"
    leave-active-class="transition-transform duration-150 ease-in motion-reduce:transition-none"
    leave-to-class="-translate-x-full"
  >
    <section
      v-if="panelOpen"
      class="absolute inset-0 z-20 flex flex-col bg-background"
      role="dialog"
      :aria-label="title"
      data-testid="new-chat-panel"
      @keydown.esc.stop="onEscape"
    >
      <header class="flex h-14 shrink-0 items-center gap-3 pl-2 pr-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground max-lg:size-11"
          :aria-label="t('globals.messages.back')"
          @click="goBack"
        >
          <IconArrowBack aria-hidden="true" />
        </Button>
        <h2 class="min-w-0 flex-1 truncate text-base font-medium">{{ title }}</h2>
      </header>

      <!-- With more than one connected number, which one the message leaves from. -->
      <div
        v-if="inboxes.length > 1"
        role="group"
        :aria-label="t('conversation.newChat.sendFrom')"
        class="flex shrink-0 items-center gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          v-for="inbox in inboxes"
          :key="inbox.id"
          type="button"
          class="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:h-9"
          :class="
            inbox.id === inboxId
              ? 'bg-primary font-medium text-primary-foreground'
              : 'bg-[var(--chat-hover)] text-muted-foreground can-hover:hover:bg-[var(--chat-hover-strong)] can-hover:hover:text-foreground'
          "
          :aria-pressed="inbox.id === inboxId"
          @click="inboxId = inbox.id"
        >
          <WhatsAppIcon class="size-4 shrink-0 text-[#25D366]" aria-hidden="true" />
          {{ inbox.name }}
        </button>
      </div>

      <NewContactForm v-if="view === 'contact'" :busy="busy" :initial-phone="formPhone" @submit="pickNumber" />

      <template v-else>
        <div class="shrink-0 px-3 pb-2">
          <SearchInput
            ref="searchEl"
            v-model="term"
            :placeholder="t('conversation.newChat.search')"
            :clear-label="t('globals.messages.clearSearch')"
            :loading="loading && contacts.length > 0"
            input-class="h-10 rounded-full max-lg:h-11"
            @keydown.enter.prevent="pickFirst"
          />
        </div>

        <div
          v-if="blockLines.length"
          class="mx-3 mb-2 shrink-0 rounded-lg bg-[var(--chat-hover)] px-3 py-2.5 text-sm"
          role="status"
        >
          <p v-for="line in blockLines" :key="line" class="leading-5 text-muted-foreground">{{ line }}</p>
          <button type="button" class="mt-1 text-link hover:underline" @click="openTemplateForm">
            {{ t('globals.messages.sendTemplate') }}
          </button>
        </div>

        <div ref="scrollEl" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2" @scroll.passive="onScroll">
          <button
            v-if="canWriteContacts && (!searching || newNumber)"
            type="button"
            :class="ROW_CLASS"
            @click="openForm"
          >
            <span :class="ACTION_ICON_CLASS" aria-hidden="true"><IconPersonAdd class="size-6" /></span>
            <span class="truncate text-base">{{ t('contact.new') }}</span>
          </button>

          <div v-if="loading && !contacts.length" class="flex flex-col gap-px">
            <ConversationListItemSkeleton v-for="i in 8" :key="i" :index="i - 1" />
          </div>

          <template v-if="contacts.length">
            <h3 :class="HEADING_CLASS">{{ t('conversation.newChat.contacts') }}</h3>
            <template v-for="group in groups" :key="group.letter">
              <h4 v-if="!searching" class="px-[13px] pb-1 pt-4 text-base text-primary">
                {{ group.letter }}
              </h4>
              <button
                v-for="contact in group.items"
                :key="contact.id"
                type="button"
                :class="ROW_CLASS"
                :disabled="busy"
                @click="pickContact(contact)"
              >
                <Avatar class="size-12 shrink-0 rounded-full">
                  <AvatarImage :src="contact.avatar_url || ''" class="object-cover" />
                  <AvatarFallback :name="contactName(contact)" />
                </Avatar>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-base leading-[22px]">{{ contactName(contact) }}</span>
                  <span
                    v-if="phoneOf(contact) !== contactName(contact)"
                    class="block truncate text-sm leading-5 text-muted-foreground"
                    >{{ phoneOf(contact) }}</span
                  >
                </span>
              </button>
            </template>
          </template>

          <!-- A whole number nobody here has: WhatsApp offers to write to it all the same. -->
          <template v-if="newNumber && canWriteContacts">
            <h3 :class="HEADING_CLASS">{{ t('conversation.newChat.notInContacts') }}</h3>
            <button type="button" :class="ROW_CLASS" :disabled="busy" @click="pickNumber(newNumber)">
              <Avatar class="size-12 shrink-0 rounded-full">
                <AvatarFallback :name="newNumber.number" />
              </Avatar>
              <span class="min-w-0 flex-1 truncate text-base">{{ formatPhoneNumber(newNumber.number) }}</span>
              <IconProgressActivity v-if="busy" class="size-5 shrink-0 animate-spin text-muted-foreground" />
              <span v-else class="shrink-0 text-sm font-medium text-primary">{{
                t('conversation.newChat.message')
              }}</span>
            </button>
          </template>

          <p v-else-if="hint" class="px-6 py-10 text-center text-sm text-muted-foreground">{{ hint }}</p>

          <p v-if="failed" class="px-6 py-10 text-center text-sm text-muted-foreground">
            {{ failed }}
            <button type="button" class="text-link hover:underline" @click="load(true)">
              {{ t('globals.terms.tryAgain') }}
            </button>
          </p>
        </div>
      </template>
    </section>
  </Transition>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDebounceFn } from '@vueuse/core'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { formatMessageTimestamp } from '@shared-ui/utils/datetime.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { defaultCountryCode, formatPhoneNumber } from '@shared-ui/utils/phone.js'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { permissions as perms } from '@main/constants/permissions.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useUserStore } from '@main/stores/user'
import api from '@main/api'
import ConversationListItemSkeleton from '../list/ConversationListItemSkeleton.vue'
import { linkedBlockLines } from '../whatsappLinkedBlock.js'
import NewContactForm from './NewContactForm.vue'
import { contactName, groupByInitial, parseTypedNumber } from './newChat.js'
import { useNewWhatsAppChat } from './useNewWhatsAppChat.js'
import { useStartChat } from './useStartChat.js'

const ROW_CLASS =
  'flex h-[72px] w-full items-center gap-[15px] rounded-lg pl-[13px] pr-4 text-left text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]'
const ACTION_ICON_CLASS =
  'flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground'
const HEADING_CLASS = 'px-[13px] pb-2 pt-4 text-sm font-medium text-muted-foreground'
const PAGE_SIZE = 60
const MIN_SEARCH_LENGTH = 3
const LOAD_MORE_DISTANCE = 400

const phoneOf = (contact) =>
  formatPhoneNumber(contact.phone_number, contact.phone_number_country_code)

const { t } = useI18n()
const emitter = useEmitter()
const userStore = useUserStore()
const { panelOpen, inboxes, inboxId, closePanel } = useNewWhatsAppChat()
const { startWithContact, startWithNumber } = useStartChat()

const view = ref('list')
const formPhone = ref('')
const term = ref('')
const contacts = ref([])
const hasMore = ref(false)
const loading = ref(false)
const failed = ref('')
const busy = ref(false)
const searchEl = ref(null)
const scrollEl = ref(null)
let page = 0
let sequence = 0

const canWriteContacts = computed(() => userStore.can(perms.CONTACTS_WRITE))
const canListAll = computed(() => userStore.can(perms.CONTACTS_READ_ALL))
const searching = computed(() => term.value.trim().length > 0)
const title = computed(() =>
  view.value === 'contact' ? t('contact.new') : t('conversation.newConversation')
)
const groups = computed(() =>
  searching.value ? [{ letter: '', items: contacts.value }] : groupByInitial(contacts.value)
)
// A whole number was typed and no contact has it.
const newNumber = computed(() =>
  loading.value || failed.value || contacts.value.length
    ? null
    : parseTypedNumber(term.value, defaultCountryCode())
)
const blockLines = computed(() =>
  linkedBlockLines(
    inboxes.value.find(({ id }) => id === inboxId.value)?.status,
    t,
    formatMessageTimestamp
  )
)
const hint = computed(() => {
  if (loading.value || contacts.value.length || failed.value) return ''
  if (!canListAll.value && term.value.trim().length < MIN_SEARCH_LENGTH) {
    return t('conversation.newChat.searchHint')
  }
  return searching.value ? t('globals.messages.noResultsFor', { query: term.value.trim() }) : ''
})

// Resolves to whether this was still the latest request.
const load = async (fresh) => {
  const current = ++sequence
  loading.value = true
  failed.value = ''
  const next = fresh ? 1 : page + 1
  try {
    const { results, has_more } = (
      await api.getWhatsAppContacts({ query: term.value.trim(), page: next, page_size: PAGE_SIZE })
    ).data.data
    if (current !== sequence) return false
    const known = new Set(fresh ? [] : contacts.value.map(({ id }) => id))
    contacts.value = [...(fresh ? [] : contacts.value), ...results.filter(({ id }) => !known.has(id))]
    hasMore.value = has_more
    page = next
  } catch (error) {
    if (current !== sequence) return false
    if (fresh) contacts.value = []
    hasMore.value = false
    failed.value = handleHTTPError(error).message
  }
  loading.value = false
  return true
}

const search = useDebounceFn(() => panelOpen.value && load(true), 200)

const onScroll = () => {
  const el = scrollEl.value
  if (!el || loading.value || !hasMore.value) return
  if (el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_DISTANCE) load(false)
}

const focusSearch = () => nextTick(() => searchEl.value?.input?.$el?.focus())

const reset = () => {
  sequence++
  view.value = 'list'
  formPhone.value = ''
  term.value = ''
  contacts.value = []
  hasMore.value = false
  loading.value = false
  failed.value = ''
  page = 0
}

watch(
  panelOpen,
  (open) => {
    if (!open) return
    reset()
    load(true)
    focusSearch()
  },
  { immediate: true }
)

watch(term, () => {
  if (!panelOpen.value) return
  // The old list stays until the new one arrives, but no longer answers for it.
  sequence++
  loading.value = true
  if (scrollEl.value) scrollEl.value.scrollTop = 0
  search()
})

const run = async (start) => {
  if (busy.value || !inboxId.value) return
  busy.value = true
  await start()
  busy.value = false
}

const pickContact = (contact) => run(() => startWithContact(contact, inboxId.value))
const pickNumber = (number) => run(() => startWithNumber(number, inboxId.value))

// Enter opens the first result, once the results are the ones for what was typed.
const pickFirst = () => {
  if (!searching.value || loading.value) return
  if (contacts.value.length) pickContact(contacts.value[0])
  else if (newNumber.value && canWriteContacts.value) pickNumber(newNumber.value)
}

const openForm = () => {
  formPhone.value = newNumber.value?.number || ''
  view.value = 'contact'
}

const goBack = () => {
  if (view.value === 'contact') {
    view.value = 'list'
    focusSearch()
    return
  }
  closePanel()
}

const onEscape = () => {
  if (view.value === 'list' && term.value) term.value = ''
  else goBack()
}

const openTemplateForm = () => {
  closePanel()
  emitter.emit(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, { template: true })
}
</script>
