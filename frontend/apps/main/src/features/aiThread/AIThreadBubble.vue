<template>
  <div class="flex" :class="fromAI ? 'justify-start' : 'justify-end'" :data-thread-uuid="message.uuid">
    <ContextMenu @update:open="menuOpen = $event">
      <ContextMenuTrigger as-child>
        <!-- As in WhatsApp, the first bubble of a run has a tail at its top corner. -->
        <div
          ref="frameEl"
          class="group/msg relative w-fit min-w-0 max-w-[min(92%,640px)]"
          @contextmenu.capture="keepNativeMenuForSelection"
        >
          <span
            v-if="showTail"
            class="chat-tail"
            :class="[fromAI ? 'chat-tail-in' : 'chat-tail-out', bubbleColorClass]"
            aria-hidden="true"
          />
          <div
            ref="bubbleEl"
            class="message-bubble relative block transition-shadow duration-300"
            :class="[
              bubbleColorClass,
              showTail ? (fromAI ? 'message-bubble-tail-in' : 'message-bubble-tail-out') : '',
              { 'ring-2 ring-primary': highlighted, 'opacity-70': message.status === 'forgotten' }
            ]"
          >
            <!-- WhatsApp's chevron in the top corner opens the same menu as a right-click. -->
            <div
              class="pointer-events-none absolute right-[3px] top-[3px] z-10 flex h-[27px] w-[42px] items-start justify-end rounded-tr-[5px] transition-opacity duration-75 ease-reveal can-hover:opacity-0 can-hover:group-hover/msg:opacity-100 focus-within:!opacity-100"
              :class="{ '!opacity-100': menuOpen }"
              :style="{ background: `radial-gradient(at 100% 0%, var(--${bubbleColorClass}) 60%, transparent 80%)` }"
            >
              <button
                type="button"
                class="pointer-events-auto flex h-[22px] w-[26px] items-center justify-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-haspopup="menu"
                :aria-expanded="menuOpen"
                :aria-label="t('conversation.message.options')"
                @click.stop="openMenuFromChevron"
              >
                <IconExpandMore class="size-5" aria-hidden="true" />
              </button>
            </div>

            <!-- Who wrote it, when someone else of the team did. -->
            <p v-if="authorLine" class="truncate text-[12.8px] font-medium leading-[22px]" :style="{ color: personColor(authorLine) }">
              {{ authorLine }}
            </p>

            <AIThreadQuote
              v-if="meta.reply_to"
              :quote="meta.reply_to"
              class="-ml-[6px] -mr-[4px] mb-1.5 w-[calc(100%+10px)]"
              :class="{ '-mt-[3px]': !authorLine }"
              @open="emit('jump', $event)"
            />

            <!-- What the message is and which debtor it is about, linked to the conversation. -->
            <div
              v-if="kindKey || contactLabel"
              class="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pr-6 text-xs leading-5"
            >
              <span v-if="kindKey" class="font-semibold uppercase tracking-wide" :class="toneClass">
                {{ t(kindKey) }}
              </span>
              <router-link
                v-if="contactLabel && contactRoute"
                :to="contactRoute"
                class="inline-flex min-w-0 items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="t('aiThread.openConversation', { name: contactLabel })"
              >
                <IconChatBubble class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="truncate">{{ contactLabel }}</span>
              </router-link>
              <span v-else-if="contactLabel" class="truncate font-medium">{{ contactLabel }}</span>
            </div>

            <div class="min-w-0 break-words [overflow-wrap:anywhere]">
              <!-- A send confirmation: why, then the messages as the debtor will get them. -->
              <template v-if="message.kind === 'confirm'">
                <p v-if="confirmReason" class="text-muted-foreground">{{ confirmReason }}</p>
                <p class="mt-1 font-medium">{{ t('aiThread.section.message') }}</p>
                <div class="mt-1 space-y-1">
                  <div
                    v-for="(part, index) in meta.parts || []"
                    :key="index"
                    class="chat-bubble-out whitespace-pre-wrap rounded-[7.5px] px-2.5 py-1.5 shadow-bubble"
                    v-html="formatWhatsAppText(part)"
                  />
                </div>
              </template>

              <!-- A scheduled return. -->
              <template v-else-if="message.kind === 'schedule'">
                <!-- While it is ahead, the line under the message already says when. -->
                <p v-if="!['scheduled', 'preparing'].includes(message.status)">
                  <span class="font-medium">{{ t('aiThread.section.when') }}:</span>
                  {{ dueText }}
                </p>
                <p v-if="meta.subject">
                  <span class="font-medium">{{ t('aiThread.section.subject') }}:</span>
                  {{ meta.subject }}
                </p>
                <template v-if="meta.draft">
                  <p class="mt-1 font-medium">{{ t('aiThread.section.draft') }}:</p>
                  <p class="wa-quote whitespace-pre-wrap">{{ meta.draft }}</p>
                </template>
              </template>

              <!-- Something the assistant learnt from the team. -->
              <p v-else-if="message.kind === 'lesson'" class="flex gap-1.5">
                <IconLightbulb class="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                <span class="whitespace-pre-wrap" :class="{ 'line-through': message.status === 'forgotten' }">
                  {{ message.content }}
                </span>
              </p>

              <!-- What the team asked, being answered or ready. -->
              <JunoThinking v-else-if="message.status === 'working'" :label="message.content" />
              <JunoAnswer v-else-if="meta.html" :html="meta.html" />

              <!-- A request or note laid out as the team note it replaces. -->
              <template v-else-if="structured">
                <dl v-if="lines.length" class="space-y-0.5">
                  <div v-for="(line, index) in lines" :key="index">
                    <dt class="inline font-medium">{{ line.label }}:</dt>
                    <dd class="inline whitespace-pre-wrap">{{ ' ' + line.text }}</dd>
                  </div>
                </dl>
                <p v-if="meta.quote" class="wa-quote mt-1 whitespace-pre-wrap italic">{{ meta.quote }}</p>
                <div v-if="meta.text" class="mt-1 whitespace-pre-wrap first:mt-0" v-html="formatWhatsAppText(meta.text)" />
                <template v-if="meta.todo?.length">
                  <p class="mt-2 font-medium">{{ t('aiThread.section.todo') }}</p>
                  <ol class="list-decimal space-y-0.5 pl-5">
                    <li v-for="(item, index) in meta.todo" :key="index" class="whitespace-pre-wrap">{{ item }}</li>
                  </ol>
                </template>
                <template v-if="meta.suggestion?.length">
                  <p class="mt-2 font-medium">{{ t('aiThread.section.suggestion') }}</p>
                  <ol class="list-decimal space-y-0.5 pl-5">
                    <li v-for="(item, index) in meta.suggestion" :key="index" class="whitespace-pre-wrap">
                      {{ item.texto }}
                      <ul v-if="item.detalhes?.length" class="list-disc pl-5 text-muted-foreground">
                        <li v-for="(detail, d) in item.detalhes" :key="d">{{ detail }}</li>
                      </ul>
                    </li>
                  </ol>
                </template>
              </template>

              <div
                v-else
                class="native-html whitespace-pre-wrap"
                @click="openMention"
                v-html="linkMentions(formatWhatsAppText(message.content), meta.mentions)"
              />

              <!-- What the team said about a return or a message, used when the assistant writes it. -->
              <div v-if="meta.guidance?.length" class="mt-2 text-xs text-muted-foreground">
                <p class="font-medium">{{ t('aiThread.section.guidance') }}</p>
                <p v-for="(g, index) in meta.guidance" :key="index" class="whitespace-pre-wrap">
                  {{ g.by ? `${g.by}: ` : '' }}{{ g.text }}
                </p>
              </div>
            </div>

            <!-- What became of it, and the buttons while it waits. -->
            <div v-if="outcome.length || actions.length" class="mt-2 border-t border-foreground/10 pt-2 text-xs">
              <p
                v-for="(line, index) in outcome"
                :key="index"
                class="flex items-start gap-1"
                :class="TONE_CLASSES[line.tone]"
              >
                <component :is="TONE_ICONS[line.tone]" v-if="index === 0" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                <span :class="{ 'pl-[18px]': index > 0 }">{{ line.label }}</span>
              </p>
              <div v-if="actions.length" class="flex flex-wrap gap-2" :class="{ 'mt-2': outcome.length }">
                <Button
                  v-for="action in actions"
                  :key="action"
                  size="xs"
                  :variant="PRIMARY_ACTIONS.includes(action) ? 'default' : 'outline'"
                  class="text-xs font-semibold"
                  :disabled="!!busy"
                  @click="act(action)"
                >
                  <Spinner v-if="busy === action" size="sm" class="mr-1" />
                  {{ t(`aiThread.action.${action}`) }}
                </Button>
              </div>
              <p v-if="replyHint" class="mt-2 flex items-start gap-1 text-muted-foreground">
                <IconReply class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                {{ t('aiThread.hint.reply') }}
              </p>
            </div>

            <div class="mt-0.5 flex justify-end">
              <span class="text-[11px] leading-4 tabular-nums text-muted-foreground" :title="fullTime">{{ time }}</span>
            </div>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent
        class="min-w-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
        :collision-padding="12"
        @close-auto-focus="onMenuClosed"
      >
        <div
          :class="[MENU_SURFACE, 'flex w-max min-w-[183px] flex-col p-1']"
        >
          <ContextMenuItem v-if="canWrite" @select="replyPicked = true">
            <IconReply aria-hidden="true" />
            {{ t('conversation.message.reply') }}
          </ContextMenuItem>
          <ContextMenuItem @select="copy">
            <IconContentCopy aria-hidden="true" />
            {{ t('globals.terms.copy') }}
          </ContextMenuItem>
          <ContextMenuItem v-if="contactRoute" @select="router.push(contactRoute)">
            <IconChatBubble aria-hidden="true" />
            {{ t('aiThread.menu.openConversation') }}
          </ContextMenuItem>
        </div>
      </ContextMenuContent>
    </ContextMenu>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconChatBubble from '~icons/material-symbols/chat-outline-rounded'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconLightbulb from '~icons/material-symbols/lightbulb-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconSchedule from '~icons/material-symbols/schedule-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useAIThreadStore } from '@main/stores/aiThread'
import { useUserStore } from '@main/stores/user'
import { personColor } from '@shared-ui/utils/avatar'
import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat.js'
import JunoAnswer from '@main/features/juno/JunoAnswer.vue'
import JunoThinking from '@main/features/juno/JunoThinking.vue'
import { linkMentions, mentionOf } from '@main/features/juno/composerMenu'
import AIThreadQuote from './AIThreadQuote.vue'
import {
  AUTHOR_AI,
  copyText,
  formatWhen,
  isAwaitingTeam,
  kindLabelKey,
  kindTone,
  threadActions,
  threadMeta,
  threadOutcome
} from './aiThread.js'
import { MENU_SURFACE } from '@shared-ui/lib/surfaces'

// WhatsApp's message menu: 36px rows with 12px corners inside a 16px-cornered panel, 18px icons.
const TONE_CLASSES = {
  done: 'font-medium text-primary',
  waiting: 'font-medium text-foreground',
  muted: 'text-muted-foreground',
  warning: 'font-medium text-warning'
}
const TONE_ICONS = { done: IconCheckCircle, waiting: IconSchedule, muted: IconInfo, warning: IconWarning }
// The buttons that move things forward; cancelling and forgetting stay quiet.
const PRIMARY_ACTIONS = ['accept', 'send', 'resolve']

const props = defineProps({
  message: { type: Object, required: true },
  showTail: { type: Boolean, default: false },
  highlighted: { type: Boolean, default: false },
  // The agent can answer and use the buttons (messages:write).
  canWrite: { type: Boolean, default: true },
  // The newest message waiting for the team says how to answer it.
  showReplyHint: { type: Boolean, default: false }
})
const emit = defineEmits(['reply', 'jump'])

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const emitter = useEmitter()
const store = useAIThreadStore()
const userStore = useUserStore()

const frameEl = ref(null)
const bubbleEl = ref(null)
const menuOpen = ref(false)
const busy = ref('')

const fromAI = computed(() => props.message.author === AUTHOR_AI)
const meta = computed(() => threadMeta(props.message))
const bubbleColorClass = computed(() => (fromAI.value ? 'chat-bubble-in' : 'chat-bubble-out'))

const isMine = computed(
  () => !fromAI.value && Number(props.message.author_id) === Number(userStore.userID)
)
const authorLine = computed(() => (!fromAI.value && !isMine.value ? props.message.author_name : ''))

const kindKey = computed(() => kindLabelKey(props.message))
const toneClass = computed(
  () => ({ destructive: 'text-destructive', success: 'text-success' })[kindTone(props.message)] || 'text-primary'
)

const contactLabel = computed(() => {
  const c = meta.value.contact
  if (!c || !fromAI.value) return ''
  return [c.name, c.phone].filter(Boolean).join(' · ')
})
const contactRoute = computed(() =>
  props.message.conversation_uuid
    ? { name: 'inbox-conversation', params: { type: route.params.type || 'all', uuid: props.message.conversation_uuid } }
    : null
)

// The debtor's name is already in the header; its line only repeats it.
const lines = computed(() => {
  const name = (meta.value.contact?.name || '').trim().toLowerCase()
  return (meta.value.lines || []).filter((line) => {
    const text = (line.text || '').trim()
    if (!text) return false
    return !(/^devedor$/i.test((line.label || '').trim()) && text.toLowerCase() === name)
  })
})
const structured = computed(
  () =>
    lines.value.length > 0 ||
    !!meta.value.quote ||
    !!meta.value.text ||
    !!meta.value.todo?.length ||
    !!meta.value.suggestion?.length
)

// A confirmation answering its schedule quotes it, which already says why.
const confirmReason = computed(() =>
  meta.value.reply_to ? '' : [meta.value.reason, meta.value.subject].filter(Boolean).join(': ')
)

const when = (value) => formatWhen(value, { locale: locale.value, t })
const dueText = computed(() => when(props.message.due_at))

const outcome = computed(() =>
  threadOutcome(props.message).map((line) => ({
    tone: line.tone,
    label: line.text || t(line.key, { ...line.params, at: when(line.params?.at) }).replace(/\s·\s*$/, '')
  }))
)
const actions = computed(() => (props.canWrite ? threadActions(props.message) : []))
const replyHint = computed(() => props.showReplyHint && props.canWrite && isAwaitingTeam(props.message))

const time = computed(() => {
  const date = new Date(props.message.created_at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
})
const fullTime = computed(() => {
  const date = new Date(props.message.created_at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale.value)
})

function openMention (event) {
  const uuid = mentionOf(event)
  if (uuid) router.push({ name: 'inbox-conversation', params: { type: route.params.type || 'all', uuid } })
}

async function act (action) {
  if (busy.value) return
  busy.value = action
  try {
    await store.act(props.message.assistant_id, props.message.uuid, action)
  } catch (err) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(err).message })
  } finally {
    busy.value = ''
  }
}

async function copy () {
  try {
    await navigator.clipboard.writeText(copyText(props.message))
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.copied') })
  } catch {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: t('globals.messages.somethingWentWrong') })
  }
}

// Replying starts once the menu has closed: the menu would otherwise take the focus back from
// the composer.
const replyPicked = ref(false)
function onMenuClosed (event) {
  if (!replyPicked.value) return
  replyPicked.value = false
  event.preventDefault()
  emit('reply', props.message)
}

const openMenuFromChevron = (event) => {
  const frame = frameEl.value
  if (!frame) return
  const rect = event.currentTarget.getBoundingClientRect()
  frame.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left, clientY: rect.bottom + 2 })
  )
}

// With text selected in the bubble, a right-click keeps the browser's menu, to copy part of it.
const keepNativeMenuForSelection = (event) => {
  if (!event.isTrusted) return
  const selection = window.getSelection?.()
  if (selection && !selection.isCollapsed && bubbleEl.value?.contains(selection.anchorNode)) {
    event.stopImmediatePropagation()
  }
}
</script>
