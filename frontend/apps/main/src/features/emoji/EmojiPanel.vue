<template>
  <!-- WhatsApp Web's emoji panel: the categories, a search and every emoji in one long list. -->
  <div
    class="flex max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground"
    :class="
      reactions
        ? 'h-[min(324px,var(--radix-popover-content-available-height,324px))] w-[390px] border border-border shadow-[0_12px_16px_-4px_rgb(10_10_10/0.1)]'
        : 'h-[min(450px,var(--radix-popover-content-available-height,450px))] w-[560px] pt-[5px] shadow-[0_2px_5px_rgb(11_20_26/0.26),0_2px_10px_rgb(11_20_26/0.16)]'
    "
    @keydown="onKeydown"
    @mousedown="onMousedown"
  >
    <div class="flex h-11 shrink-0" role="group" :aria-label="t('emoji.categories')">
      <button
        v-for="category in shown"
        :key="category.key"
        type="button"
        class="relative flex min-w-0 flex-1 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=true]:text-foreground"
        :aria-label="category.title"
        :aria-current="!term && category.key === current"
        :title="category.title"
        @click="goTo(category.key)"
      >
        <component :is="ICONS[category.key]" class="size-6" aria-hidden="true" />
        <span
          v-if="!term && category.key === current"
          class="absolute bottom-0 h-1 w-6 rounded bg-primary"
          aria-hidden="true"
        />
      </button>
    </div>

    <SearchInput
      ref="searchEl"
      v-model="term"
      class="mx-4 my-2 shrink-0"
      :placeholder="t(reactions ? 'emoji.searchReaction' : 'emoji.search')"
      :clear-label="t('globals.messages.clearSearch')"
      input-class="h-10 rounded-full bg-foreground/[0.05] pl-12 focus-visible:bg-popover focus-visible:ring-2 focus-visible:ring-primary"
      icon-class="left-4"
    />

    <div
      ref="listEl"
      class="relative min-h-0 flex-1 select-none overflow-y-auto overscroll-contain pb-2"
      @scroll.passive="onScroll"
      @pointerdown="held = false"
      @click="onClick"
      @contextmenu.prevent="askTone(emojiAt($event))"
    >
      <template v-if="term">
        <EmojiGrid :emojis="found" :class="rowGap" />
        <p class="sr-only" role="status">{{ t('emoji.found', found.length) }}</p>
      </template>
      <!-- Each category is only drawn when it comes near, with its height known before that. -->
      <section
        v-for="category in shown"
        v-show="!term"
        :key="category.key"
        :data-category="category.key"
        class="[content-visibility:auto]"
        :style="{ containIntrinsicSize: `auto ${heightOf(category)}px` }"
      >
        <h3 class="px-4 pb-2 pt-2.5 text-sm font-semibold leading-5 text-muted-foreground">{{ category.title }}</h3>
        <EmojiGrid :emojis="category.emojis" :class="rowGap" />
      </section>
    </div>

    <!-- WhatsApp's bar for emoji, GIFs and stickers, where there are only emoji. -->
    <div
      v-if="!reactions"
      class="flex h-12 shrink-0 items-center justify-center border-t border-border max-md:hidden"
      aria-hidden="true"
    >
      <span class="flex h-8 w-[70px] items-center justify-center rounded-full border border-border bg-foreground/[0.05]">
        <IconMood class="size-5" />
      </span>
    </div>

    <Popover v-model:open="toneOpen">
      <PopoverAnchor :element="asked?.button" />
      <PopoverContent
        side="top"
        :side-offset="2"
        :collision-padding="8"
        class="flex w-auto overflow-visible rounded-2xl border-0 bg-[var(--chat-hover)] px-3.5 py-[9px] dark:bg-[var(--chat-hover-strong)] font-emoji shadow-[0_4px_20px_rgb(11_20_26/0.1),0_8px_17px_rgb(11_20_26/0.16)]"
        :aria-label="t('emoji.skinTone')"
        @open-auto-focus="(event) => byPointer && event.preventDefault()"
        @close-auto-focus="onToneClosed"
        @mousedown.prevent
      >
        <button
          v-for="(tone, index) in TONES"
          :key="index"
          type="button"
          class="flex size-8 items-center justify-center rounded-lg text-[24px] leading-none outline-none hover:bg-popover focus-visible:ring-2 focus-visible:ring-ring"
          :class="{ 'ring-2 ring-primary': index === (emojiTones[asked.emoji] || 0) }"
          @click="pickTone(index)"
        >
          {{ withTone(asked.emoji, tone) }}
        </button>
        <PopoverArrow :width="14" :height="7" class="fill-[var(--chat-hover)] dark:fill-[var(--chat-hover-strong)]" />
      </PopoverContent>
    </Popover>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { onLongPress } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconActivities from '~icons/material-symbols/sports-basketball-outline'
import IconFlags from '~icons/material-symbols/flag-outline'
import IconFood from '~icons/material-symbols/emoji-food-beverage-outline'
import IconMood from '~icons/material-symbols/mood-outline'
import IconNature from '~icons/material-symbols/emoji-nature-outline'
import IconObjects from '~icons/material-symbols/emoji-objects-outline'
import IconRecent from '~icons/material-symbols/schedule-outline'
import IconSymbols from '~icons/material-symbols/emoji-symbols-outline'
import IconTravel from '~icons/material-symbols/directions-car-outline'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { Popover, PopoverAnchor, PopoverArrow, PopoverContent } from '@shared-ui/components/ui/popover'
import EmojiGrid from './EmojiGrid.vue'
import { emojiTones, loadEmojis, recentEmojis, rememberEmoji, searchEmojis, takesTone, TONES, withTone } from './emojis'

const ICONS = {
  recent: IconRecent,
  people: IconMood,
  nature: IconNature,
  food: IconFood,
  activities: IconActivities,
  travel: IconTravel,
  objects: IconObjects,
  symbols: IconSymbols,
  flags: IconFlags
}
const HEADING_PX = 38
const CELL_PX = 44

const props = defineProps({
  // The smaller panel, for reacting to a message.
  reactions: { type: Boolean, default: false }
})
const emit = defineEmits(['select'])
const { t, locale } = useI18n()

const searchEl = ref(null)
const listEl = ref(null)
const term = ref('')
const categories = shallowRef([])
const columns = ref(1)
onMounted(async () => {
  // As many as EmojiGrid fits between its margins.
  columns.value = Math.max(1, Math.floor((listEl.value.clientWidth - 24) / 43))
  categories.value = await loadEmojis(locale.value, t('emoji.flags'))
})

// As they were when the panel opened, so that nothing moves under the pointer.
const recent = [...recentEmojis.value]
const shown = computed(() => {
  const list = categories.value.map(({ key, emojis }) => ({
    key,
    title: t(`emoji.${key}`),
    emojis: emojis.map(({ emoji }) => emoji)
  }))
  if (!list.length || !recent.length) return list
  return [{ key: 'recent', title: t(props.reactions ? 'emoji.recentReactions' : 'emoji.recent'), emojis: recent }, ...list]
})
const found = computed(() => searchEmojis(categories.value, term.value))

const rowGap = props.reactions ? 'gap-y-1.5' : ''
const gapPx = props.reactions ? 6 : 0
const heightOf = ({ emojis }) => HEADING_PX + Math.ceil(emojis.length / columns.value) * (CELL_PX + gapPx) - gapPx

// The category at the top of the list is the current one.
const scrolledTo = ref('')
const current = computed(() => scrolledTo.value || shown.value[0]?.key)
const sections = () => [...listEl.value.querySelectorAll('[data-category]')]
const onScroll = () => {
  toneOpen.value = false
  if (term.value) return
  const top = listEl.value.scrollTop + HEADING_PX
  scrolledTo.value = sections().findLast((section) => section.offsetTop < top)?.dataset.category || ''
}
const goTo = async (key) => {
  term.value = ''
  await nextTick()
  listEl.value.scrollTop = sections().find((section) => section.dataset.category === key).offsetTop
}

const pick = (emoji) => {
  rememberEmoji(emoji)
  emit('select', emoji)
}

const emojiAt = (event) => event.target.closest?.('[data-emoji]')

// The emoji whose skin tone is asked for, with its button.
const asked = shallowRef(null)
const toneOpen = ref(false)
const byPointer = ref(false)
const askTone = (button) => {
  if (!button || !takesTone(button.dataset.emoji)) return false
  asked.value = { button, emoji: button.dataset.emoji }
  byPointer.value = document.activeElement !== button
  toneOpen.value = true
  return true
}
const pickTone = (index) => {
  const { emoji } = asked.value
  toneOpen.value = false
  emojiTones.value = { ...emojiTones.value, [emoji]: index }
  pick(withTone(emoji, TONES[index]))
}
const onToneClosed = (event) => {
  event.preventDefault()
  if (!byPointer.value) asked.value.button.focus()
}

// Held down, an emoji asks for its tone again; the click that ends it is not a pick.
const held = ref(false)
onLongPress(listEl, (event) => (held.value = askTone(emojiAt(event))), { delay: 500 })

// The first time, an emoji that takes a skin tone asks for it. From then on it goes with the last one chosen.
const onClick = (event) => {
  const button = emojiAt(event)
  if (!button || held.value) return
  const { emoji } = button.dataset
  if (!takesTone(emoji)) return pick(emoji)
  if (!(emoji in emojiTones.value)) return askTone(button)
  pick(withTone(emoji, TONES[emojiTones.value[emoji]]))
}

// The cursor stays in the message while emoji are picked with the pointer.
const onMousedown = (event) => {
  if (event.target.tagName !== 'INPUT') event.preventDefault()
}

const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }
const onKeydown = (event) => {
  const button = emojiAt(event)
  const buttons = () => [...listEl.value.querySelectorAll(term.value ? ':scope > div [data-emoji]' : '[data-emoji]')]
  if (!button) {
    // From the search, Enter picks the first one found and the arrow goes to it.
    const first = event.key === 'ArrowDown' || (event.key === 'Enter' && found.value.length) ? buttons()[0] : null
    if (!first) return
    event.preventDefault()
    if (event.key === 'Enter') first.click()
    else first.focus()
    return
  }
  const step = STEPS[event.key]
  if (!step) return
  event.preventDefault()
  const all = buttons()
  const from = all.indexOf(button)
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    all[from + step]?.focus()
    return
  }
  // Up and down go to the one in the same column of the next row, or to the last of a shorter one.
  const { top, left } = button.getBoundingClientRect()
  let row = null
  let next = null
  for (let index = from + step; all[index]; index += step) {
    const box = all[index].getBoundingClientRect()
    if (box.top === top) continue
    row ??= box.top
    if (box.top !== row) break
    if (box.left <= left && (!next || step > 0)) next = all[index]
  }
  next?.focus()
}

defineExpose({
  focus: () => searchEl.value?.input?.$el?.focus(),
  // Closes the skin tones, and says whether they were open.
  closeTones: () => {
    const wasOpen = toneOpen.value
    toneOpen.value = false
    return wasOpen
  }
})
</script>
