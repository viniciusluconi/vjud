<template>
  <!-- WhatsApp Web's contact info drawer: a header with close (or back from a list) and the title,
       then the contact, "Media, links and docs" and the conversation's own sections, without tabs. -->
  <div class="flex h-full min-h-0 flex-col bg-background">
    <header class="flex h-14 shrink-0 items-center gap-3 border-b border-border px-2">
      <Button
        v-if="view === 'details'"
        type="button"
        variant="ghost"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t('globals.messages.close')"
        @click="emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)"
      >
        <X aria-hidden="true" />
      </Button>
      <Button
        v-else
        ref="backButton"
        type="button"
        variant="ghost"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t('globals.messages.back')"
        @click="goBack"
      >
        <ArrowLeft aria-hidden="true" />
      </Button>
      <!-- The media list names itself with its tabs, as WhatsApp's does. -->
      <h2 class="min-w-0 flex-1 truncate text-base leading-6" :class="{ 'sr-only': view === 'media' }">
        {{ title }}
      </h2>
      <Tooltip v-if="view === 'details'">
        <TooltipTrigger as-child>
          <Button
            ref="sectionEditorButton"
            type="button"
            variant="ghost"
            :class="PANEL_HEADER_BUTTON_CLASS"
            :aria-label="t('globals.messages.reorderSections')"
            :aria-pressed="editingSections"
            @click="toggleSectionEditor"
          >
            <Pencil aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('globals.messages.reorderSections') }}</TooltipContent>
      </Tooltip>
    </header>

    <div
      v-if="view === 'details'"
      class="panel-view min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <ConversationSideBarContact @open-copilot="openCopilot" />
      <div :class="PANEL_DIVIDER_CLASS" />
      <SharedMediaSummary @open="openMedia" />

      <div v-if="editingSections" class="space-y-3 border-t border-border p-4">
        <Draggable
          v-model="editableSections"
          item-key="id"
          handle=".drag-handle"
          :animation="reducedMotion === 'reduce' ? 0 : 200"
          :force-fallback="true"
          fallback-on-body
          :fallback-tolerance="3"
          ghost-class="drag-ghost"
          tag="ol"
          class="space-y-1"
        >
          <template #item="{ element: section, index }">
            <li class="group/reorder flex items-center gap-2 rounded-xl border border-border bg-background p-2">
              <span class="drag-handle cursor-move text-muted-foreground" aria-hidden="true">
                <GripVertical class="size-4" />
              </span>
              <span class="min-w-0 flex-1 text-sm">{{ section.label }}</span>
              <ReorderButtons
                :index="index"
                :length="editableSections.length"
                @move="moveSection(index, $event)"
              />
            </li>
          </template>
        </Draggable>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" @click="closeSectionEditor">
            {{ t('globals.messages.cancel') }}
          </Button>
          <Button type="button" size="sm" @click="saveSectionOrder">
            {{ t('globals.messages.save') }}
          </Button>
        </div>
      </div>

      <template v-else>
        <section v-for="section in visibleSections" :key="section.id" :aria-label="section.label">
          <div :class="PANEL_DIVIDER_CLASS" />

          <!-- Assignment as WhatsApp's setting rows: the setting, and its value underneath. -->
          <div v-if="section.id === 'actions'" class="space-y-0.5 px-2 py-2">
            <SelectAgentCombobox
              v-model="conversationStore.current.assigned_user_id"
              include-none
              current-user-first
              block-away-reassigning
              @select="selectAgent"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS">
                  <UserRound :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.agent', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">{{ agentLabel(selected) }}</span>
                  </span>
                  <ChevronDown :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectAgentCombobox>

            <SelectTeamCombobox
              :model-value="conversationStore.current.assigned_team_id"
              include-none
              @select="selectTeam"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS">
                  <Users :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.team', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">
                      <span v-if="selected?.emoji" class="mr-1">{{ selected.emoji }}</span>{{ optionLabel(selected) }}
                    </span>
                  </span>
                  <ChevronDown :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectTeamCombobox>

            <SelectComboBox
              v-model="conversationStore.current.priority_id"
              :items="priorityOptions"
              :placeholder="t('placeholders.selectPriority')"
              type="priority"
              @select="selectPriority"
            >
              <template #trigger="{ selected }">
                <button type="button" :class="PANEL_ROW_CLASS">
                  <Flag :class="PANEL_ICON_CLASS" aria-hidden="true" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span>{{ t('globals.terms.priority', 1) }}</span>
                    <span :class="ROW_VALUE_CLASS">{{ optionLabel(selected) }}</span>
                  </span>
                  <ChevronDown :class="ROW_CHEVRON_CLASS" aria-hidden="true" />
                </button>
              </template>
            </SelectComboBox>

            <div v-if="conversationStore.current" class="flex items-start gap-4 rounded-xl px-4 py-2">
              <Tag :class="[PANEL_ICON_CLASS, 'mt-2']" aria-hidden="true" />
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
                          size="icon"
                          class="h-7 w-7 text-muted-foreground"
                          :aria-label="t('conversation.sidebar.suggestTags')"
                          :disabled="isSuggestingTags"
                          @click="suggestTags"
                        >
                          <Loader2 v-if="isSuggestingTags" class="animate-spin" aria-hidden="true" />
                          <Sparkles v-else aria-hidden="true" />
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
                    <Plus class="h-3 w-3" aria-hidden="true" />
                    <span class="truncate">{{ suggestion }}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <!-- The notes carry their own heading, next to "New note". -->
          <div v-else-if="section.id === 'contact_notes'" class="px-6 pb-4 pt-2">
            <ContactNotes :contact-id="conversationStore.current.contact.id" compact />
          </div>

          <template v-else>
            <h3 :class="PANEL_HEADING_CLASS">{{ section.label }}</h3>
            <div class="px-6 pb-4 pt-1">
              <ConversationInfo v-if="section.id === 'information'" />
              <CustomAttributes
                v-else-if="section.id === 'contact_attributes'"
                :loading="conversationStore.current.loading"
                :attributes="customAttributeStore.contactAttributeOptions"
                :customAttributes="conversationStore.current?.contact?.custom_attributes || {}"
                @update:setattributes="updateContactCustomAttributes"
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
import {
  ArrowLeft,
  ChevronDown,
  Flag,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  UserRound,
  Users,
  X
} from 'lucide-vue-next'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useConversationStore } from '@/stores/conversation'
import { useUserStore } from '@/stores/user'
import { useSharedMediaStore } from '@/stores/sharedMedia'
import { COPILOT_NAME } from '@/constants/copilot'
import ConversationInfo from './ConversationInfo.vue'
import ConversationSideBarContact from '@/features/conversation/sidebar/ConversationSideBarContact.vue'
import CopilotPanel from '@/features/conversation/sidebar/CopilotPanel.vue'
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
import { EMITTER_EVENTS, CONVERSATION_ACTIONS } from '@/constants/emitterEvents.js'
import { useEmitter } from '@/composables/useEmitter'
import { useI18n } from 'vue-i18n'
import { useStorage, usePreferredReducedMotion, watchDebounced } from '@vueuse/core'
import Draggable from 'vuedraggable'
import ReorderButtons from '@shared-ui/components/ReorderButtons.vue'
import CustomAttributes from '@/features/conversation/sidebar/CustomAttributes.vue'
import { useCustomAttributeStore } from '@/stores/customAttributes'
import ContactNotes from '@/features/contact/ContactNotes.vue'
import PreviousConversations from '@/features/conversation/sidebar/PreviousConversations.vue'
import ConversationSideBarPageVisits from '@/features/conversation/sidebar/ConversationSideBarPageVisits.vue'
import SelectComboBox from '@main/components/combobox/SelectCombobox.vue'
import SelectAgentCombobox from '@main/components/combobox/SelectAgentCombobox.vue'
import SelectTeamCombobox from '@main/components/combobox/SelectTeamCombobox.vue'
import SelectTagCombobox from '@main/components/combobox/SelectTagCombobox.vue'
import { TAG_ACTION } from '@/constants/conversation'
import api from '@/api'

const ROW_VALUE_CLASS = 'truncate text-sm leading-5 text-muted-foreground'
const ROW_CHEVRON_CLASS = 'size-4 shrink-0 text-muted-foreground'

const props = defineProps({
  // Shown as a drawer over the conversation (narrow screens) rather than beside it.
  drawer: { type: Boolean, default: false }
})

const customAttributeStore = useCustomAttributeStore()
const emitter = useEmitter()
const conversationStore = useConversationStore()
const userStore = useUserStore()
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
const reducedMotion = usePreferredReducedMotion()
const editingSections = ref(false)
const sectionEditorButton = ref(null)
const draftOrder = ref([])
const editableSections = computed({
  get: () =>
    draftOrder.value
      .map((id) => sections.value.find((section) => section.id === id))
      .filter((section) => section && section.permitted !== false),
  set: (reordered) => {
    const editableIds = new Set(editableSections.value.map((section) => section.id))
    let index = 0
    draftOrder.value = draftOrder.value.map((id) =>
      editableIds.has(id) ? reordered[index++].id : id
    )
  }
})

const toggleSectionEditor = () => {
  if (!editingSections.value) draftOrder.value = [...normalizedOrder.value]
  editingSections.value = !editingSections.value
}

const moveSection = (index, direction) => {
  const reordered = [...editableSections.value]
  const [section] = reordered.splice(index, 1)
  reordered.splice(index + direction, 0, section)
  editableSections.value = reordered
}

const closeSectionEditor = async () => {
  editingSections.value = false
  await nextTick()
  sectionEditorButton.value?.$el?.focus()
}

const saveSectionOrder = () => {
  sectionOrder.value = [...draftOrder.value]
  closeSectionEditor()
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

const handleAssignedUserChange = (id) => {
  conversationStore.updateAssignee('user', {
    assignee_id: parseInt(id)
  })
}

const handleAssignedTeamChange = (id) => {
  conversationStore.updateAssignee('team', {
    assignee_id: parseInt(id)
  })
}

const handleRemoveAssignee = (type) => {
  conversationStore.removeAssignee(type)
}

const handlePriorityChange = (priority) => {
  conversationStore.updatePriority(priority)
}

const selectAgent = (agent) => {
  if (agent.value === 'none') {
    handleRemoveAssignee('user')
    return
  }
  conversationStore.current.assigned_user_id = agent.value
  handleAssignedUserChange(agent.value)
}

const selectTeam = (team) => {
  if (team.value === 'none') {
    handleRemoveAssignee('team')
    return
  }
  handleAssignedTeamChange(team.value)
}

const selectPriority = (priority) => {
  conversationStore.current.priority = priority.name
  conversationStore.current.priority_id = priority.value
  handlePriorityChange(priority.name)
}

const updateContactCustomAttributes = async (attributes) => {
  const conv = conversationStore.current
  let previousAttributes = conv.contact.custom_attributes
  try {
    conv.contact.custom_attributes = attributes
    await api.updateContactCustomAttribute(conv.uuid, attributes)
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
