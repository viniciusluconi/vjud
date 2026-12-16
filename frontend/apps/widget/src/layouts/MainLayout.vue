<template>
  <div
    class="flex flex-col h-full relative"
    :class="{ 'pb-[env(safe-area-inset-bottom)]': widgetStore.isMobileFullScreen }"
  >
    <div
      v-if="widgetStore.currentView === 'home'"
      class="absolute right-5 z-20"
      :class="widgetStore.isMobileFullScreen ? 'top-[max(2rem,env(safe-area-inset-top))]' : 'top-8'"
    >
      <CloseWidgetButton :color-class="textColorClass" />
    </div>
    <Tabs
      :modelValue="widgetStore.currentView"
      @update:modelValue="handleTabChange"
      class="flex flex-col h-full"
    >
      <main class="flex-1 min-h-0">
        <TabsContent value="home" class="h-full mt-0">
          <HomeView />
        </TabsContent>
        <TabsContent value="messages" class="h-full mt-0">
          <Transition
            mode="out-in"
            enter-active-class="transition duration-200 ease-drawer"
            :enter-from-class="
              widgetStore.isChatView
                ? 'opacity-0 motion-safe:translate-x-3'
                : 'opacity-0 motion-safe:-translate-x-3'
            "
          >
            <ConversationsView v-if="!widgetStore.isChatView" />
            <ChatView v-else />
          </Transition>
        </TabsContent>
        <TabsContent value="help" class="h-full mt-0"><HelpView /></TabsContent>
      </main>
      <TabsList
        v-if="!widgetStore.isChatView && visibleTabs.length > 1"
        class="ld-tab-bar relative z-10 flex h-auto bg-background border-t border-border rounded-none p-0"
      >
        <TabsTrigger v-for="tab in visibleTabs" :key="tab.value" :value="tab.value" class="nav-tab">
          <component
            :is="widgetStore.currentView === tab.value ? tab.activeIcon : tab.icon"
            class="size-6"
            aria-hidden="true"
          />
          <span class="text-sm leading-5">{{ tab.label }}</span>
        </TabsTrigger>
      </TabsList>
      <div
        v-if="widgetStore.config?.show_powered_by !== false && widgetStore.isChatView"
        class="flex items-center justify-center pb-1.5"
      >
        <PoweredBy />
      </div>
      <ConnectionBanner />
    </Tabs>
  </div>
</template>

<script setup>
import PoweredBy from '@shared-ui/components/PoweredBy.vue'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@shared-ui/components/ui/tabs'
import HomeView from '@widget/views/HomeView.vue'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconChatFilled from '~icons/material-symbols/chat-rounded'
import IconHelp from '~icons/material-symbols/help-outline-rounded'
import IconHelpFilled from '~icons/material-symbols/help-rounded'
import IconHome from '~icons/material-symbols/home-outline-rounded'
import IconHomeFilled from '~icons/material-symbols/home-rounded'
import HelpView from '@widget/views/HelpView.vue'
import { useHelpStore } from '@widget/store/help.js'
import ChatView from '@widget/views/ChatView.vue'
import ConversationsView from '@widget/views/ConversationsView.vue'
import ConnectionBanner from '@widget/components/ConnectionBanner.vue'
import CloseWidgetButton from '@widget/components/CloseWidgetButton.vue'
import { useHeaderTheme } from '@widget/composables/useHeaderTheme.js'
import { useWidgetStore } from '@widget/store/widget.js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const widgetStore = useWidgetStore()
const help = useHelpStore()
const { textColorClass } = useHeaderTheme()
const { t } = useI18n()

// The spaces shown in the bottom bar; the bar is hidden when only one space is left.
const visibleTabs = computed(() => {
  const tabs = []
  if (widgetStore.homeEnabled) {
    tabs.push({ value: 'home', label: t('globals.terms.home'), icon: IconHome, activeIcon: IconHomeFilled })
  }
  tabs.push({ value: 'messages', label: t('globals.terms.message', 2), icon: IconChat, activeIcon: IconChatFilled })
  if (help.available && help.data.audience.tab) {
    tabs.push({ value: 'help', label: t('globals.terms.help'), icon: IconHelp, activeIcon: IconHelpFilled })
  }
  return tabs
})

const handleTabChange = (value) => {
  if (value === 'home') {
    widgetStore.navigateToHome()
  } else if (value === 'messages') {
    widgetStore.navigateToMessages()
  } else if (value === 'help') {
    widgetStore.navigateToHelp()
  }
}
</script>

<style scoped>
.ld-tab-bar {
  box-shadow: var(--ld-bar-shadow);
}
.nav-tab {
  @apply flex flex-col items-center justify-center gap-1 w-full px-0 pt-3.5 pb-3
         rounded-none shadow-none cursor-pointer transition-colors font-normal
         text-muted-foreground hover:text-foreground;
}
.nav-tab[data-state='active'] {
  @apply bg-transparent shadow-none text-foreground font-semibold;
}
</style>
