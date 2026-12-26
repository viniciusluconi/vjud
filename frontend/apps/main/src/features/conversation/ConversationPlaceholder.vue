<template>
  <div class="placeholder-container">
    <Spinner v-if="isLoading" />
    <template v-else>
      <div v-if="showGettingStarted" class="getting-started-wrapper">
        <div class="text-center">
          <h2 class="ui-display-heading mb-6">
            {{ $t('setup.completeYourSetup') }}
          </h2>

          <div class="space-y-4 mb-6">
            <div class="checklist-item" :class="{ completed: hasInboxes }">
              <IconCheckCircle v-if="hasInboxes" class="check-icon completed" />
              <IconRadioButtonUnchecked v-else class="w-5 h-5 text-muted-foreground" />
              <span class="flex-1 text-left ml-3 text-foreground">
                {{ $t('setup.createFirstInbox') }}
              </span>
              <Button
                v-if="!hasInboxes"
                variant="ghost"
                size="sm"
                @click="router.push({ name: 'inbox-list' })"
                class="ml-auto"
              >
                {{ $t('globals.messages.setUp') }}
              </Button>
            </div>

            <div class="checklist-item" :class="{ completed: hasAgents, disabled: !hasInboxes }">
              <IconCheckCircle v-if="hasAgents" class="check-icon completed" />
              <IconRadioButtonUnchecked v-else class="w-5 h-5 text-muted-foreground" />
              <span class="flex-1 text-left ml-3 text-foreground">
                {{ $t('setup.inviteTeammates') }}
              </span>
              <Button
                v-if="!hasAgents && hasInboxes"
                variant="ghost"
                size="sm"
                @click="router.push({ name: 'agent-list' })"
                class="ml-auto"
              >
                {{ $t('globals.messages.invite') }}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <!-- WhatsApp Web's home: a card with a drawing and one action, over a row of shortcuts. -->
      <div v-else class="m-auto flex w-full flex-col items-center gap-8 px-4 py-6">
        <section class="flex w-full max-w-[352px] flex-col items-center rounded-[28px] bg-popover p-6 text-center">
          <HomeIllustration class="h-[120px] w-[180px]" />
          <h2 class="mt-6 text-[22px] font-normal leading-7">{{ $t('conversation.home.title') }}</h2>
          <p class="mt-2 text-sm leading-5 text-muted-foreground">
            {{ $t('conversation.home.description') }}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            class="mt-6 max-lg:h-11"
            @click="openNewConversation"
          >
            {{ $t('conversation.newConversation') }}
          </Button>
        </section>
        <nav :aria-label="$t('conversation.home.shortcuts')" class="flex flex-wrap justify-center gap-4">
          <button
            v-for="shortcut in shortcuts"
            :key="shortcut.key"
            type="button"
            class="group flex min-w-20 flex-col items-center gap-2 rounded-lg px-2 text-xs leading-4 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="router.push(shortcut.to)"
          >
            <span
              class="flex h-12 w-[60px] items-center justify-center rounded-full bg-[var(--chat-hover)] text-foreground transition-[background-color,transform] ease-press can-hover:group-hover:bg-[var(--chat-hover-strong)] motion-safe:group-active:scale-[0.92]"
            >
              <component :is="shortcut.icon" class="size-6" aria-hidden="true" />
            </span>
            {{ shortcut.label }}
          </button>
        </nav>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconRadioButtonUnchecked from '~icons/material-symbols/radio-button-unchecked-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconMail from '~icons/material-symbols/mail-outline-rounded'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconCalculate from '~icons/material-symbols/calculate-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { useInboxStore } from '@/stores/inbox'
import { useUsersStore } from '@/stores/users'
import { useUserStore } from '@/stores/user'
import { useEmitter } from '@/composables/useEmitter'
import { EMITTER_EVENTS } from '@/constants/emitterEvents.js'
import HomeIllustration from './HomeIllustration.vue'
import JunoIcon from './sidebar/JunoIcon.vue'

const router = useRouter()
const emitter = useEmitter()
const { t } = useI18n()
const userStore = useUserStore()
const inboxStore = useInboxStore()
const usersStore = useUsersStore()
const isLoading = ref(true)

onMounted(async () => {
  try {
    await Promise.all([inboxStore.fetchInboxes(), usersStore.fetchUsers()])
  } finally {
    isLoading.value = false
  }
})

const hasInboxes = computed(() => inboxStore.inboxes.length > 0)
const hasAgents = computed(() => usersStore.users.length > 0)
const showGettingStarted = computed(() => !hasInboxes.value || !hasAgents.value)

const openNewConversation = () => emitter.emit(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, {})
const shortcuts = computed(() => {
  const canReadCases = userStore.can('viajud:read')
  return [
    { key: 'search', icon: IconSearch, label: t('globals.terms.search'), to: { name: 'search' }, show: true },
    {
      key: 'juno',
      icon: JunoIcon,
      label: t('juno.ask'),
      to: { name: 'inbox-juno-conversation', params: { type: 'all' } },
      show: true
    },
    {
      key: 'contacts',
      icon: IconGroup,
      label: t('globals.terms.contact', 2),
      to: { name: 'contacts' },
      show: userStore.can('contacts:read_all')
    },
    { key: 'notices', icon: IconMail, label: t('viajud.nav.notices'), to: { name: 'viajud-notices' }, show: canReadCases },
    { key: 'cases', icon: IconDescription, label: t('viajud.nav.cases'), to: { name: 'viajud-cases' }, show: canReadCases },
    {
      key: 'calculation',
      icon: IconCalculate,
      label: t('viajud.nav.calculation'),
      to: { name: 'viajud-calculation' },
      show: canReadCases
    }
  ].filter((shortcut) => shortcut.show)
})
</script>

<style scoped>
.placeholder-container {
  @apply relative flex h-full min-h-0 w-full min-w-0 items-center justify-center overflow-y-auto bg-rail;
}

.getting-started-wrapper {
  @apply w-full max-w-md mx-auto px-4;
}

.checklist-item {
  @apply flex items-center justify-between rounded-lg bg-popover px-4 py-3;
}

.checklist-item.completed {
  @apply bg-popover;
}

.checklist-item.disabled {
  @apply opacity-50;
}

.check-icon.completed {
  @apply w-5 h-5 text-primary;
}
</style>
