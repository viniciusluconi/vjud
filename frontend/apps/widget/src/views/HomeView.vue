<template>
  <div class="relative flex flex-col h-full bg-background">
    <div
      class="pointer-events-none absolute inset-x-0 top-0"
      :style="[backgroundStyle, { height: `${headerHeight + 56}px` }]"
    >
      <div v-if="showFade" class="absolute inset-x-0 bottom-0 h-20" :style="fadeStyle"></div>
    </div>

    <div
      class="relative flex-1 min-h-0 overflow-y-auto scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/30 hover:scrollbar-thumb-muted-foreground/50"
    >
      <HomeHeader ref="headerRef" :config="config">
        <RecentConversationCard
          v-if="mostRecentConversation"
          :conversation="mostRecentConversation"
        />
        <button
          v-if="canStartNewConversation"
          type="button"
          class="ld-card flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="startNewConversation"
        >
          <span class="min-w-0 text-sm font-semibold leading-5 text-foreground">{{ startLabel }}</span>
          <IconSend class="size-5 shrink-0 text-primary" aria-hidden="true" />
        </button>
      </HomeHeader>

      <div v-if="homeItems.length" class="space-y-2.5 px-5 pb-5">
        <template v-for="(item, index) in homeItems" :key="index">
          <HomeHelp v-if="item.type === 'help'" />
          <AnnouncementCard v-else-if="item.type === 'announcement'" :announcement="item" />
          <HomeExternalLink v-else-if="item.type === 'external_link'" :link="item" />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import IconSend from '~icons/material-symbols/send-rounded'
import { useWidgetStore } from '@widget/store/widget.js'
import { useHeaderTheme } from '@widget/composables/useHeaderTheme.js'
import { useStartConversation } from '@widget/composables/useStartConversation.js'
import { useChatStore } from '@widget/store/chat.js'
import HomeHeader from '@widget/components/HomeHeader.vue'
import HomeExternalLink from '@widget/components/HomeExternalLink.vue'
import AnnouncementCard from '@widget/components/AnnouncementCard.vue'
import RecentConversationCard from '@widget/components/RecentConversationCard.vue'
import HomeHelp from '@widget/components/HomeHelp.vue'
import { useHelpStore } from '@widget/store/help.js'

const widgetStore = useWidgetStore()
const chatStore = useChatStore()
const { t } = useI18n()
const config = computed(() => widgetStore.config)
const { backgroundStyle, showFade, fadeStyle } = useHeaderTheme()
const { configuredLabel, canStartNewConversation, startNewConversation } = useStartConversation()
const startLabel = computed(() => configuredLabel.value || t('globals.messages.sendUsMessage'))
const headerRef = ref(null)
// The coloured band covers the greeting and fades out behind the top of the first card.
const { height: headerHeight } = useElementSize(
  computed(() => headerRef.value?.$el?.firstElementChild),
  { width: 0, height: 0 },
  { box: 'border-box' }
)
const help = useHelpStore()
const homeItems = computed(() =>
  (config.value.home_apps || []).filter((item) => item.type !== 'help' || help.available)
)

// The most recent conversation (the store keeps them sorted by last message).
const mostRecentConversation = computed(() => chatStore.getConversations?.[0] || null)
</script>
