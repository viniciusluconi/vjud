<template>
  <div
    class="relative flex items-center"
    :class="[mine ? 'justify-end' : 'justify-start', { 'max-lg:pl-9': selecting, 'mb-[22px]': message.reaction }]"
    :data-juno-uuid="message.uuid"
  >
    <!-- Choosing messages, the whole row is the box, out to the edges of the conversation. -->
    <button
      v-if="selecting"
      type="button"
      role="checkbox"
      class="absolute -inset-x-4 -inset-y-0.5 z-10 flex items-center pl-4 lg:-left-[62px] lg:-right-[57px] lg:pl-6 outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      :class="{ 'bg-foreground/[0.06]': selected }"
      :aria-checked="selected"
      :aria-label="message.content || t('conversation.attach.document')"
      @click="emit('toggle')"
    >
      <span
        class="flex size-[18px] items-center justify-center rounded-[4px] border-2"
        :class="selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/70'"
        aria-hidden="true"
      >
        <IconCheck v-if="selected" class="size-3.5" />
      </span>
    </button>

    <JunoMessageMenu
      :message="message"
      :disabled="selecting || active"
      @update:open="menuOpen = $event"
      @reply="emit('reply')"
      @copy="copy"
      @react="(reaction) => mark({ reaction })"
      @more-reactions="openAllReactions"
      @mark="mark"
      @select="emit('select')"
      @delete="emit('delete')"
    >
      <!-- As in WhatsApp, the first bubble of a run has a tail at its top corner. -->
      <div
        ref="frameEl"
        class="group/msg relative w-fit min-w-0 max-w-[max(65%,min(92%,480px))]"
        @contextmenu.capture="keepNativeMenuForSelection"
      >
        <span
          v-if="tail"
          class="chat-tail"
          :class="[mine ? 'chat-tail-out' : 'chat-tail-in', bubbleColor]"
          aria-hidden="true"
        />
        <div
          ref="bubbleEl"
          class="message-bubble relative block transition-shadow duration-300"
          :class="[
            bubbleColor,
            tail ? (mine ? 'message-bubble-tail-out' : 'message-bubble-tail-in') : '',
            { 'ring-2 ring-primary': highlighted }
          ]"
          :style="{ '--juno-meta': metaRoom }"
        >
          <button
            v-if="!selecting && !active"
            type="button"
            class="absolute right-[3px] top-[3px] z-10 flex h-[27px] w-[42px] items-start justify-end rounded-tr-[5px] text-muted-foreground outline-none transition-opacity duration-75 ease-reveal focus-visible:!opacity-100 can-hover:opacity-0 can-hover:group-hover/msg:opacity-100"
            :class="{ '!opacity-100': menuOpen }"
            :style="{ background: `radial-gradient(at 100% 0%, var(--${bubbleColor}) 60%, transparent 80%)` }"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            :aria-label="t('conversation.message.options')"
            @click.stop="openMenuFromChevron"
          >
            <IconExpandMore class="size-5" aria-hidden="true" />
          </button>

          <JunoQuote v-if="message.reply_to" :quote="message.reply_to" class="mb-1.5" @open="emit('jump', message.reply_to.uuid)" />

          <template v-if="mine">
            <div v-if="files.media.length" class="-ml-1.5 -mr-1 -mt-[3px] mb-1">
              <MediaGrid :items="files.media" @open="openPicture" />
            </div>
            <DocumentAttachment
              v-for="file in files.documents"
              :key="file.uuid"
              :attachment="file"
              class="mb-1"
              @open="documentViewer.open({ attachment: file, ...sent })"
            />
            <AudioAttachment v-for="file in files.audio" :key="file.uuid" :attachment="file" outgoing class="mb-1" />
            <!-- The text is escaped before WhatsApp's marks are applied. The box at its end keeps the last
                 line clear of the time. -->
            <p
              v-if="message.content"
              class="native-html whitespace-pre-wrap break-words [overflow-wrap:anywhere] after:inline-block after:h-px after:w-[var(--juno-meta)]"
              @click="openMention"
              v-html="linkMentions(formatWhatsAppText(message.content), message.mentions)"
            />
            <div v-else class="h-4" />
          </template>

          <template v-else>
            <!-- What it changed or sent, each leading to where that can be seen. -->
            <ul v-if="actions.length" class="mb-2 space-y-1">
              <li v-for="step in actions" :key="step.id" class="flex items-start gap-1.5 leading-5">
                <component
                  :is="STEP_MARKS[step.status].icon"
                  class="mt-0.5 size-4 shrink-0"
                  :class="STEP_MARKS[step.status].color"
                  aria-hidden="true"
                />
                <component
                  :is="stepRoute(step) ? RouterLink : 'span'"
                  :to="stepRoute(step) || undefined"
                  class="min-w-0"
                  :class="{ 'underline-offset-2 hover:underline': stepRoute(step), 'text-muted-foreground': step.status !== 'done' }"
                >
                  {{ step.label }}
                </component>
              </li>
            </ul>
            <JunoAnswer :html="message.html" :live="active" :room-for-meta="metaInText" />
            <JunoApproval v-if="approval" :approval="approval" />
            <JunoThinking v-else-if="active" :label="thinkingLabel" :class="{ 'mt-2': message.html || actions.length }" />
            <p v-if="message.status === 'failed'" class="text-destructive" :class="{ 'mt-2': message.html, 'mr-14': !hasDetails }">
              {{ message.error || t('globals.messages.somethingWentWrong') }}
            </p>
            <p
              v-else-if="message.status === 'stopped'"
              class="italic text-muted-foreground"
              :class="{ 'mt-2': message.html, 'mr-14': !hasDetails }"
            >
              {{ t('juno.stopped') }}
            </p>
            <button
              v-if="hasDetails"
              type="button"
              class="mr-14 mt-1 self-start rounded text-sm font-semibold leading-5 text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              @click="emit('details')"
            >
              {{ t('juno.showDetails') }}
            </button>
          </template>

          <span
            v-if="!active"
            class="absolute bottom-[5px] right-[7px] flex items-center gap-1 text-xs leading-4 tabular-nums text-muted-foreground"
          >
            <component :is="OPINION_ICONS[message.feedback]" v-if="message.feedback" class="size-3" aria-hidden="true" />
            <IconStarFilled v-if="message.starred" class="size-3" role="img" :aria-label="t('juno.starred')" />
            <time :datetime="message.created_at" :title="fullTime">{{ time }}</time>
            <IconDoneAll v-if="mine" class="chat-tick-read size-4" aria-hidden="true" />
          </span>
        </div>

        <button
          v-if="message.reaction"
          type="button"
          class="absolute -bottom-[22px] flex h-[26px] items-center rounded-full border border-[color:var(--chat-wallpaper)] bg-[var(--chat-bubble-in)] px-1 text-[17px] leading-none shadow-[0_1px_0_rgba(0,0,0,0.07),0_0_3px_rgba(0,0,0,0.04)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="mine ? 'right-2' : 'left-2'"
          :aria-label="t('juno.removeReaction', { emoji: message.reaction })"
          @click="mark({ reaction: '' })"
        >
          {{ message.reaction }}
        </button>

        <!-- The round button beside the bubble under the pointer; on phones only the reactions' anchor. -->
        <Popover v-if="!selecting && !active" v-model:open="reactOpen">
          <PopoverAnchor as-child>
            <div class="absolute top-1/2 z-10 -translate-y-1/2" :class="mine ? 'right-full mr-1.5' : 'left-full ml-1.5'">
              <PopoverTrigger as-child>
                <button
                  type="button"
                  class="invisible flex size-[26px] items-center justify-center rounded-full bg-[var(--chat-composer)] text-muted-foreground shadow-[0_1px_4px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.1)] outline-none transition-opacity duration-75 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring can-hover:visible can-hover:opacity-0 can-hover:group-hover/msg:opacity-100 can-hover:focus-visible:opacity-100"
                  :class="{ '!visible !opacity-100': reactOpen }"
                  :aria-label="t('conversation.message.react')"
                  @click="allReactions = false"
                >
                  <IconMood class="size-5" aria-hidden="true" />
                </button>
              </PopoverTrigger>
            </div>
          </PopoverAnchor>
          <PopoverContent
            side="top"
            :align="mine ? 'end' : 'start'"
            :side-offset="8"
            :collision-padding="12"
            class="w-auto overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
          >
            <ReactionEmojiPicker v-if="allReactions" @select="(reaction) => mark({ reaction })" />
            <MessageReactionBar
              v-else
              :current="message.reaction"
              @select="(reaction) => mark({ reaction })"
              @more="allReactions = true"
            />
          </PopoverContent>
        </Popover>
      </div>
    </JunoMessageMenu>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconBlock from '~icons/material-symbols/block-outline-rounded'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconDoneAll from '~icons/material-symbols/tick-twice-rounded'
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconStarFilled from '~icons/material-symbols/star-rounded'
import IconThumbDownFilled from '~icons/material-symbols/thumb-down-rounded'
import IconThumbUpFilled from '~icons/material-symbols/thumb-up-rounded'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useJunoStore } from '@main/stores/juno'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import { copyText } from '@main/features/viajud/lib/clipboard'
import { mediaEntry } from '@main/features/conversation/media/mediaGallery'
import MessageReactionBar from '@main/features/conversation/message/MessageReactionBar.vue'
import ReactionEmojiPicker from '@main/features/conversation/message/ReactionEmojiPicker.vue'
import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat.js'
import AudioAttachment from '@main/features/conversation/message/attachment/AudioAttachment.vue'
import DocumentAttachment from '@main/features/conversation/message/attachment/DocumentAttachment.vue'
import MediaGrid from '@main/features/conversation/message/attachment/MediaGrid.vue'
import { groupAttachments } from '@main/features/conversation/message/attachment/attachmentKinds'
import JunoAnswer from './JunoAnswer.vue'
import JunoApproval from './JunoApproval.vue'
import JunoMessageMenu from './JunoMessageMenu.vue'
import JunoQuote from './JunoQuote.vue'
import JunoThinking from './JunoThinking.vue'
import { linkMentions, mentionOf } from './composerMenu'
import { actionSteps, copiedText, currentStep, isActive, isMine, stepRoute, toolSteps } from './junoMessages'

const STEP_MARKS = {
  done: { icon: IconCheckCircle, color: 'text-success' },
  failed: { icon: IconError, color: 'text-destructive' },
  declined: { icon: IconBlock, color: 'text-muted-foreground' }
}
const OPINION_ICONS = { good: IconThumbUpFilled, bad: IconThumbDownFilled }

const props = defineProps({
  message: { type: Object, required: true },
  tail: { type: Boolean, default: false },
  highlighted: { type: Boolean, default: false },
  selecting: { type: Boolean, default: false },
  selected: { type: Boolean, default: false }
})
const emit = defineEmits(['reply', 'jump', 'details', 'select', 'toggle', 'delete'])

const { t, locale } = useI18n()
const emitter = useEmitter()
const store = useJunoStore()
const router = useRouter()
const mediaViewer = useMediaViewerStore()
const documentViewer = useDocumentViewerStore()

const frameEl = ref(null)
const bubbleEl = ref(null)
const menuOpen = ref(false)
const reactOpen = ref(false)
const allReactions = ref(false)

const mine = computed(() => isMine(props.message))
const active = computed(() => isActive(props.message))
const bubbleColor = computed(() => (mine.value ? 'chat-bubble-out' : 'chat-bubble-in'))
const files = computed(() => groupAttachments(props.message.attachments || []))
const actions = computed(() => actionSteps(props.message))
const approval = computed(() => (props.message.status === 'waiting' ? props.message.approval : null))
const hasDetails = computed(() => !active.value && toolSteps(props.message).length > 0)
// The words name what is being done; under a text that is still growing only the dots go on.
const thinkingLabel = computed(
  () => currentStep(props.message) || (props.message.html ? '' : t('juno.thinking'))
)
// The time shares the last line of the text when nothing comes under it.
const metaInText = computed(() => props.message.status === 'done' && !hasDetails.value)
const metaRoom = computed(() => {
  const marks = [mine.value, props.message.starred, props.message.feedback].filter(Boolean).length
  return `${42 + marks * 18}px`
})

const dated = (options) => {
  const date = new Date(props.message.created_at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale.value, options)
}
const time = computed(() => dated({ hour: '2-digit', minute: '2-digit' }))
const fullTime = computed(() => dated())

const toast = (description, variant) => emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description, variant })

const mark = async (fields) => {
  reactOpen.value = false
  try {
    await store.mark(props.message, fields)
  } catch (error) {
    toast(handleHTTPError(error).message, 'destructive')
  }
}

const copy = async () => {
  if (await copyText(copiedText(props.message))) toast(t('globals.messages.copied'))
}

const openMention = (event) => {
  const uuid = mentionOf(event)
  if (uuid) router.push({ name: 'inbox-conversation', params: { type: 'all', uuid } })
}

const openAllReactions = () => {
  allReactions.value = true
  reactOpen.value = true
}

// The viewers read a message of a conversation.
const sent = computed(() => ({
  message: { ...props.message, type: 'outgoing', content_type: 'text' },
  senderName: t('globals.terms.you')
}))
const openPicture = (file) => {
  const entries = files.value.media.map((attachment) => mediaEntry({ attachment, ...sent.value }))
  mediaViewer.open(entries, files.value.media.indexOf(file))
}

const openMenuFromChevron = (event) => {
  const rect = event.currentTarget.getBoundingClientRect()
  frameEl.value?.dispatchEvent(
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
