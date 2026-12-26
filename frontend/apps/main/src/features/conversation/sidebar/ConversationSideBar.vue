<template>
  <!-- WhatsApp Web's contact info drawer: a header with close (or back from a list) and the title,
       then the contact, "Media, links and docs" and the conversation's own sections, without tabs. -->
  <ConversationSearchPanel
    v-if="searchOpen && conversationStore.current?.uuid"
    :key="conversationStore.current.uuid"
    :conversation-uuid="conversationStore.current.uuid"
    :drawer="drawer"
    @close="emit('close-search')"
  />
  <div v-else class="flex h-full min-h-0 flex-col bg-card">
    <header class="flex h-16 shrink-0 items-center gap-2 px-2.5">
      <Button
        v-if="view === 'details'"
        type="button"
        variant="ghost"
        size="icon"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t('globals.messages.close')"
        @click="emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)"
      >
        <IconClose aria-hidden="true" />
      </Button>
      <Button
        v-else
        ref="backButton"
        type="button"
        variant="ghost"
        size="icon"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t('globals.messages.back')"
        @click="goBack"
      >
        <IconArrowBack aria-hidden="true" />
      </Button>
      <!-- The media list names itself with its tabs, as WhatsApp's does. -->
      <h2 class="min-w-0 flex-1 truncate text-base leading-6" :class="{ 'sr-only': view === 'media' }">
        {{ title }}
      </h2>
      <!-- WhatsApp's pencil: edits the contact in a dialog in the middle of the page. -->
      <Tooltip v-if="view === 'details' && canEditContact">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :class="PANEL_HEADER_BUTTON_CLASS"
            :aria-label="t('contact.editContact')"
            aria-haspopup="dialog"
            @click="editContactOpen = true"
          >
            <IconEdit aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('contact.editContact') }}</TooltipContent>
      </Tooltip>
    </header>

    <EditContactDialog
      v-if="canEditContact"
      v-model:open="editContactOpen"
      :contact-id="conversationStore.current?.contact_id"
      @saved="onContactSaved"
    />

    <div
      v-if="view === 'details'"
      class="panel-view min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <ConversationSideBarContact @open-copilot="openCopilot" />
      <div :class="PANEL_DIVIDER_CLASS" />
      <SharedMediaSummary @open="openMedia" />

      <template v-if="conversationStore.current">
        <section v-for="section in visibleSections" :key="section.id" :aria-label="section.label">
          <div :class="PANEL_DIVIDER_CLASS" />

          <!-- Assignment as WhatsApp's setting rows: the setting, and its value underneath. -->
          <div v-if="section.id === 'actions'" class="px-2.5 py-2">
            <SelectAgentCombobox
              :model-value="conversationStore.current.assigned_user_id"
              include-none
              current-user-first
              block-away-reassigning
              @select="assign('user', $event)"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS" :disabled="!canAssignAgent">
                  <IconPerson :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.agent', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">{{ agentLabel(selected) }}</span>
                  </span>
                  <IconExpandMore v-if="canAssignAgent" :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectAgentCombobox>

            <SelectTeamCombobox
              :model-value="conversationStore.current.assigned_team_id"
              include-none
              @select="assign('team', $event)"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS" :disabled="!canAssignTeam">
                  <IconGroup :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.team', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">
                      <span v-if="selected?.emoji" class="mr-1">{{ selected.emoji }}</span>{{ optionLabel(selected) }}
                    </span>
                  </span>
                  <IconExpandMore v-if="canAssignTeam" :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectTeamCombobox>

            <SelectComboBox
              :model-value="conversationStore.current.priority_id"
              :items="priorityOptions"
              :placeholder="t('placeholders.selectPriority')"
              type="priority"
              @select="conversationStore.updatePriority"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS" :disabled="!canSetPriority">
                  <IconFlag :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.priority', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">{{ optionLabel(selected) }}</span>
                  </span>
                  <IconExpandMore v-if="canSetPriority" :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectComboBox>

            <div v-if="!canSetTags" :class="PANEL_ROW_CLASS">
              <IconSell :class="PANEL_ICON_CLASS" aria-hidden="true" />
              <span class="flex min-w-0 flex-1 flex-col">
                <span>{{ t('globals.terms.tag', 2) }}</span>
                <span
                  class="flex flex-wrap gap-x-3 text-sm leading-5 text-muted-foreground"
                >
                  <span
                    v-for="tag in conversationStore.current.tags || []"
                    :key="tag"
                    class="inline-flex min-w-0 items-center gap-1"
                  >
                    <TagIcon v-bind="tagStore.lookOfName(tag)" class="size-4 shrink-0" />
                    {{ tag }}
                  </span>
                  <template v-if="!conversationStore.current.tags?.length">
                    {{ t('globals.terms.none') }}
                  </template>
                </span>
              </span>
            </div>
            <div v-else class="flex items-start gap-[22px] rounded-lg py-2 pl-7 pr-5">
              <IconSell :class="[PANEL_ICON_CLASS, 'mt-1.5']" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <SelectTagCombobox
                  multiple
                  compact
                  keep-open-on-select
                  :model-value="conversationStore.current.tags || []"
                  @update:modelValue="onTagsChange"
                >
                  <template #action>
                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          class="text-muted-foreground"
                          :aria-label="t('conversation.sidebar.suggestTags')"
                          :disabled="isSuggestingTags"
                          @click="suggestTags"
                        >
                          <SpinnerRing v-if="isSuggestingTags" />
                          <IconAutoAwesome v-else aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{{ t('conversation.sidebar.suggestTags') }}</TooltipContent>
                    </Tooltip>
                  </template>
                </SelectTagCombobox>
                <div v-if="tagSuggestions.length" class="mt-2 flex flex-wrap items-center gap-1">
                  <Button
                    v-for="suggestion in tagSuggestions"
                    :key="suggestion"
                    type="button"
                    variant="secondary"
                    size="xs"
                    class="max-w-full gap-1 px-2 text-xs"
                    @click="applySuggestedTag(suggestion)"
                  >
                    <IconAdd aria-hidden="true" />
                    <span class="truncate">{{ suggestion }}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <!-- The notes carry their own heading, next to "New note". -->
          <div v-else-if="section.id === 'contact_notes'" class="px-5 pb-4 pt-2">
            <ContactNotes :contact-id="conversationStore.current.contact.id" compact />
          </div>

          <template v-else>
            <h3 :class="PANEL_HEADING_CLASS">{{ section.label }}</h3>
            <div class="px-5 pb-4 pt-1">
              <ConversationInfo v-if="section.id === 'information'" />
              <CustomAttributes
                v-else-if="section.id === 'contact_attributes'"
                :loading="conversationStore.current.loading"
                :attributes="customAttributeStore.contactAttributeOptions"
                :customAttributes="conversationStore.current?.contact?.custom_attributes || {}"
                @change="updateContactCustomAttributes"
              />
              <ConversationSideBarPageVisits v-else-if="section.id === 'page_visits'" />
              <PreviousConversations v-else-if="section.id === 'previous_conversations'" />
            </div>
          </template>
        </section>
      </template>
    </div>

    <div v-else-if="view === 'media'" class="panel-view flex min-h-0 flex-1 flex-col">
      <SharedMediaPanel @retry="loadSharedMedia" />
    </div>

    <div v-else class="panel-view min-h-0 flex-1">
      <CopilotPanel />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted, provide } from 'vue'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconAutoAwesome from '~icons/material-symbols/auto-awesome-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconFlag from '~icons/material-symbols/flag-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconPerson from '~icons/material-symbols/person-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useConversationStore } from '@/stores/conversation'
import { useUserStore } from '@/stores/user'
import { useSharedMediaStore } from '@/stores/sharedMedia'
import { COPILOT_NAME } from '@/constants/copilot'
import ConversationInfo from './ConversationInfo.vue'
import ConversationSideBarContact from '@/features/conversation/sidebar/ConversationSideBarContact.vue'
import CopilotPanel from '@/features/conversation/sidebar/CopilotPanel.vue'
import ConversationSearchPanel from './ConversationSearchPanel.vue'
import SharedMediaPanel from './SharedMediaPanel.vue'
import SharedMediaSummary from './SharedMediaSummary.vue'
import { useSharedFileOpener } from './useSharedFileOpener'
import {
  PANEL_DIVIDER_CLASS,
  PANEL_HEADER_BUTTON_CLASS,
  PANEL_HEADING_CLASS,
  PANEL_ICON_CLASS,
  PANEL_ROW_CLASS
} from './panelStyles'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
import { EMITTER_EVENTS, CONVERSATION_ACTIONS } from '@/constants/emitterEvents.js'
import { useEmitter } from '@/composables/useEmitter'
import { useI18n } from 'vue-i18n'
import { useStorage, watchDebounced } from '@vueuse/core'
import EditContactDialog from '@/features/contact/EditContactDialog.vue'
import CustomAttributes from '@/features/conversation/sidebar/CustomAttributes.vue'
import { useCustomAttributeStore } from '@/stores/customAttributes'
import ContactNotes from '@/features/contact/ContactNotes.vue'
import PreviousConversations from '@/features/conversation/sidebar/PreviousConversations.vue'
import ConversationSideBarPageVisits from '@/features/conversation/sidebar/ConversationSideBarPageVisits.vue'
import SelectComboBox from '@main/components/combobox/SelectCombobox.vue'
import SelectAgentCombobox from '@main/components/combobox/SelectAgentCombobox.vue'
import SelectTeamCombobox from '@main/components/combobox/SelectTeamCombobox.vue'
import TagIcon from '@main/components/tag/TagIcon.vue'
import { useTagStore } from '@main/stores/tag'
import SelectTagCombobox from '@main/components/combobox/SelectTagCombobox.vue'
import { TAG_ACTION } from '@/constants/conversation'
import { permissions as perms } from '@/constants/permissions.js'
import api from '@/api'

const ROW_VALUE_CLASS = 'truncate text-sm leading-5 text-muted-foreground'
const ROW_CHEVRON_CLASS = 'size-5 shrink-0 text-muted-foreground'

const props = defineProps({
  // Shown as a drawer over the conversation (narrow screens) rather than beside it.
  drawer: { type: Boolean, default: false },
  // The search in the conversation's messages takes the panel's place.
  searchOpen: { type: Boolean, default: false }
})
const emit = defineEmits(['close-search'])

const customAttributeStore = useCustomAttributeStore()
const emitter = useEmitter()
const conversationStore = useConversationStore()
const userStore = useUserStore()
const tagStore = useTagStore()
const sharedMedia = useSharedMediaStore()
const { t } = useI18n()
customAttributeStore.fetchCustomAttributes()

// The drawer shows the contact, or one of the lists it opens: Juno is kept across visits, as its
// tab was; "Media, links and docs" closes with the panel.
const panelTab = useStorage('conversation-sidebar-tab', 'details')
const mediaOpen = ref(false)
const view = computed(() => {
  if (panelTab.value === 'copilot') return 'copilot'
  return mediaOpen.value ? 'media' : 'details'
})
const title = computed(() => {
  if (view.value === 'copilot') return COPILOT_NAME
  if (view.value === 'media') return t('conversation.sidebar.sharedMedia')
  return t('conversation.sidebar.contactInfo')
})
const backButton = ref(null)
const focusBack = async () => {
  await nextTick()
  backButton.value?.$el?.focus()
}
const openCopilot = () => {
  panelTab.value = 'copilot'
  focusBack()
}
const openMedia = () => {
  mediaOpen.value = true
  focusBack()
}
const goBack = () => {
  panelTab.value = 'details'
  mediaOpen.value = false
}

// The conversation's files and links, loaded while the panel is open.
const panelOpen = useStorage('conversationSidebarOpen', true)
const visible = computed(() => props.drawer || panelOpen.value)
const loadSharedMedia = () => {
  const uuid = conversationStore.current?.uuid
  if (uuid) sharedMedia.load(uuid)
}
watch(
  [() => conversationStore.current?.uuid, visible],
  ([uuid, isVisible]) => {
    if (uuid && isVisible) sharedMedia.load(uuid)
  },
  { immediate: true }
)
// A file or link the list does not have yet, sent or received in the thread, reloads it.
const LINK_PATTERN = /(https?:\/\/|www\.)\S/i
const latestSharedMessageUUID = computed(() => {
  let latest = null
  for (const message of conversationStore.conversationMessages || []) {
    if (message.private || !['incoming', 'outgoing'].includes(message.type)) continue
    const hasFile = (message.attachments || []).some((a) => a.disposition !== 'inline')
    if (!hasFile && !LINK_PATTERN.test(message.text_content || '')) continue
    if (!latest || new Date(message.created_at) > new Date(latest.created_at)) latest = message
  }
  return latest?.uuid || ''
})
watchDebounced(
  latestSharedMessageUUID,
  (uuid) => {
    if (!uuid || !visible.value || sharedMedia.conversationUUID !== conversationStore.current?.uuid) return
    const known =
      sharedMedia.files.some((file) => file.message_uuid === uuid) ||
      sharedMedia.links.some((link) => link.message_uuid === uuid)
    if (!known) loadSharedMedia()
  },
  { debounce: 800 }
)

const opener = useSharedFileOpener({ drawer: computed(() => props.drawer) })
provide('openSharedFile', opener.open)
provide('goToSharedMessage', opener.goToMessage)
provide('sharedSenderName', opener.senderName)

const agentLabel = (selected) => {
  if (!selected || selected.value === 'none') return t('globals.terms.none')
  const isMe = String(selected.value) === String(userStore.userID)
  return isMe ? `${selected.label} (${t('globals.terms.you')})` : selected.label
}
const optionLabel = (selected) => selected?.label || t('globals.terms.none')

const sections = computed(() => [
  { id: 'actions', label: t('globals.terms.action', 2) },
  { id: 'information', label: t('conversation.sidebar.information') },
  {
    id: 'contact_attributes',
    label: t('conversation.sidebar.contactAttributes'),
    visible: customAttributeStore.contactAttributeOptions.length > 0
  },
  {
    id: 'page_visits',
    label: t('conversation.sidebar.lastVisitedPages'),
    visible: conversationStore.current?.inbox_channel === 'livechat'
  },
  {
    id: 'contact_notes',
    label: t('globals.terms.note', 2),
    visible: !!conversationStore.current?.contact?.id,
    permitted: userStore.can('contact_notes:read')
  },
  { id: 'previous_conversations', label: t('globals.terms.conversation', 2) }
])
const sectionOrder = useStorage(
  computed(() => `conversation-sidebar-section-order:${userStore.userID}`),
  []
)
const normalizedOrder = computed(() => {
  const ids = sections.value.map((section) => section.id)
  const saved = Array.isArray(sectionOrder.value) ? sectionOrder.value : []
  return [...new Set([...saved.filter((id) => ids.includes(id)), ...ids])]
})
const visibleSections = computed(() =>
  normalizedOrder.value
    .map((id) => sections.value.find((section) => section.id === id))
    .filter((section) => section.visible !== false && section.permitted !== false)
)
// WhatsApp's "Edit contact", for agents who may change contacts.
const canEditContact = computed(
  () => userStore.can('contacts:write') && !!conversationStore.current?.contact_id
)
const editContactOpen = ref(false)
watch(
  () => conversationStore.current?.uuid,
  () => {
    editContactOpen.value = false
  }
)
// The header, the panel and the conversation's row show the new name and number at once.
const onContactSaved = (contact) => {
  const uuid = conversationStore.current?.uuid
  if (!contact || !uuid) return
  const fields = {}
  for (const key of [
    'first_name',
    'last_name',
    'email',
    'phone_number',
    'phone_number_country_code',
    'country',
    'avatar_url'
  ]) {
    if (key in contact) fields[key] = contact[key]
  }
  conversationStore.mergeConversationUpdate({ uuid, contact: fields })
}

const onTagsChange = (newTags) => {
  const conv = conversationStore.current
  if (!conv) return
  const current = conv.tags || []
  if (newTags.length === current.length && newTags.every((t) => current.includes(t))) return
  conversationStore.updateConversationTags(conv.uuid, TAG_ACTION.SET, newTags)
}

const isSuggestingTags = ref(false)
const tagSuggestions = ref([])

// Suggestions belong to one conversation; drop them when the sidebar switches so they never leak.
watch(
  () => conversationStore.current?.uuid,
  () => {
    tagSuggestions.value = []
  }
)

const suggestTags = async () => {
  const conv = conversationStore.current
  if (!conv || isSuggestingTags.value) return
  const uuid = conv.uuid
  isSuggestingTags.value = true
  try {
    const resp = await api.aiSuggestTags({ conversation_uuid: uuid })
    if (conversationStore.current?.uuid !== uuid) return
    const current = conversationStore.current.tags || []
    const suggestions = (resp.data.data || []).filter((tag) => !current.includes(tag))
    if (suggestions.length === 0) {
      tagSuggestions.value = []
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        description: t('conversation.sidebar.noTagSuggestions')
      })
      return
    }
    tagSuggestions.value = suggestions
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isSuggestingTags.value = false
  }
}

const onPaletteAction = (action) => {
  if (action === CONVERSATION_ACTIONS.SUGGEST_TAGS) suggestTags()
}

onMounted(() => emitter.on(EMITTER_EVENTS.CONVERSATION_ACTION, onPaletteAction))
onUnmounted(() => emitter.off(EMITTER_EVENTS.CONVERSATION_ACTION, onPaletteAction))

const applySuggestedTag = (tag) => {
  const conv = conversationStore.current
  if (!conv) return
  const current = conv.tags || []
  if (!current.includes(tag)) onTagsChange([...current, tag])
  tagSuggestions.value = tagSuggestions.value.filter((suggestion) => suggestion !== tag)
}

const priorityOptions = computed(() => conversationStore.priorityOptions)

const canAssignAgent = computed(() => userStore.can(perms.CONVERSATIONS_UPDATE_USER_ASSIGNEE))
const canAssignTeam = computed(() => userStore.can(perms.CONVERSATIONS_UPDATE_TEAM_ASSIGNEE))
const canSetPriority = computed(() => userStore.can(perms.CONVERSATIONS_UPDATE_PRIORITY))
const canSetTags = computed(() => userStore.can(perms.CONVERSATIONS_UPDATE_TAGS))

const assign = (type, { value }) =>
  value === 'none'
    ? conversationStore.removeAssignee(type)
    : conversationStore.updateAssignee(type, { assignee_id: parseInt(value) })

const updateContactCustomAttributes = async (change) => {
  const conv = conversationStore.current
  const previousAttributes = conv.contact.custom_attributes
  try {
    conv.contact.custom_attributes = { ...previousAttributes, ...change }
    await api.updateContactCustomAttribute(conv.uuid, change)
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('globals.messages.savedSuccessfully')
    })
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
    conv.contact.custom_attributes = previousAttributes
  }
}
</script>

<style scoped>
/* The lists slide in from the side and the contact comes back, as in WhatsApp's drawer. */
.panel-view {
  animation: panel-view-in 160ms ease-out;
}

@keyframes panel-view-in {
  from {
    opacity: 0.6;
    transform: translateX(12px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .panel-view {
    animation-name: panel-view-fade;
  }

  @keyframes panel-view-fade {
    from {
      opacity: 0.85;
    }
  }
}
</style>
