<template>
  <section class="flex max-h-[32rem] min-h-[20rem] flex-col" :aria-label="t('globals.terms.notification', 2)">
    <header class="flex h-14 shrink-0 items-center pl-5 pr-2.5">
      <h3 class="min-w-0 flex-1 truncate text-base leading-6">{{ t('globals.terms.notification', 2) }}</h3>
      <Button
        v-if="notificationStore.unreadCount > 0"
        variant="ghost"
        size="icon"
        :title="t('globals.messages.markAllAsRead')"
        :aria-label="t('globals.messages.markAllAsRead')"
        @click="handleMarkAllAsRead"
      >
        <IconDoneAll aria-hidden="true" />
      </Button>
      <Button
        v-if="notificationStore.notifications.length > 0"
        variant="ghost"
        size="icon"
        :title="t('globals.messages.deleteAll')"
        :aria-label="t('globals.messages.deleteAll')"
        @click="handleDeleteAll"
      >
        <IconDelete aria-hidden="true" />
      </Button>
      <Button variant="ghost" size="icon" as-child>
        <router-link
          :to="{ name: 'account-notifications' }"
          :title="t('notification.settings')"
          :aria-label="t('notification.settings')"
          @click="emit('close')"
        >
          <IconSettings aria-hidden="true" />
        </router-link>
      </Button>
    </header>

    <div class="flex flex-1 flex-col overflow-y-auto overscroll-contain px-2.5 pb-2.5">
      <div v-if="notificationStore.isLoading && notificationStore.notifications.length === 0" aria-hidden="true">
        <div v-for="i in 4" :key="i" class="flex items-center gap-[15px] px-2.5 py-3">
          <Skeleton class="size-10 shrink-0 rounded-full" />
          <div class="flex-1 space-y-2">
            <Skeleton class="h-3" :class="i % 2 === 0 ? 'w-3/4' : 'w-4/5'" />
            <Skeleton class="h-3 w-1/2" />
          </div>
        </div>
      </div>

      <div
        v-else-if="notificationStore.notifications.length === 0"
        class="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground"
      >
        <IconNotificationsOff class="size-8" aria-hidden="true" />
        <p class="text-sm">{{ t('toast.noNotificationsFound') }}</p>
      </div>

      <!-- Rows as the conversation list's: the time turns green while a notice is unread. -->
      <ul v-else>
        <li
          v-for="notification in notificationStore.notifications"
          :key="notification.id"
          class="group relative flex gap-[15px] rounded-lg p-2.5 transition-colors can-hover:hover:bg-[var(--chat-hover)]"
        >
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--chat-hover-strong)]"
            :class="isUrgent(notification.notification_type) ? 'text-destructive' : 'text-muted-foreground'"
          >
            <component :is="iconOf(notification.notification_type)" class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <!-- The whole row opens it, except where it has buttons of its own. -->
            <button
              type="button"
              class="block w-full text-left text-sm leading-5 outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              :class="notification.is_read ? 'text-muted-foreground' : 'font-semibold'"
              @click="handleNotificationClick(notification)"
            >
              {{ notification.title }}
            </button>
            <p v-if="notification.body" class="line-clamp-2 text-sm leading-5 text-muted-foreground">
              {{ notification.body }}
            </p>
            <p
              class="mt-0.5 text-xs leading-4"
              :class="notification.is_read ? 'text-muted-foreground' : 'font-semibold text-brand'"
            >
              {{ getRelativeTime(new Date(notification.created_at)) }}
            </p>
          </div>
          <div
            class="relative z-[1] flex shrink-0 items-start transition-opacity can-hover:opacity-0 can-hover:group-focus-within:opacity-100 can-hover:group-hover:opacity-100"
          >
            <Button
              v-if="!notification.is_read"
              variant="ghost"
              size="icon-sm"
              :title="t('globals.messages.markAsRead')"
              :aria-label="t('globals.messages.markAsRead')"
              @click="handleMarkAsRead(notification)"
            >
              <IconCheck aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :title="t('globals.messages.delete')"
              :aria-label="t('globals.messages.delete')"
              @click="handleDelete(notification)"
            >
              <IconClose aria-hidden="true" />
            </Button>
          </div>
        </li>
      </ul>

      <Button
        v-if="notificationStore.hasMore && notificationStore.notifications.length > 0"
        variant="ghost"
        size="sm"
        class="mt-1 w-full shrink-0"
        :is-loading="notificationStore.isLoading"
        @click="notificationStore.loadMore"
      >
        {{ t('globals.terms.loadMore') }}
      </Button>
    </div>
  </section>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAlternateEmail from '~icons/material-symbols/alternate-email-outline-rounded'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconDoneAll from '~icons/material-symbols/done-all-outline-rounded'
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconGavel from '~icons/material-symbols/gavel-outline-rounded'
import IconNotifications from '~icons/material-symbols/notifications-outline-rounded'
import IconNotificationsOff from '~icons/material-symbols/notifications-off-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconReplay from '~icons/material-symbols/replay-outline-rounded'
import IconSettings from '~icons/material-symbols/settings-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Skeleton } from '@shared-ui/components/ui/skeleton'
import { useMessageNavigation } from '@main/composables/useMessageNavigation'
import { useNotificationStore } from '@main/stores/notification'
import { getRelativeTime } from '@shared-ui/utils/datetime.js'

const emit = defineEmits(['close'])

const router = useRouter()
const { goToConversation, goToMessage } = useMessageNavigation()
const { t } = useI18n()
const notificationStore = useNotificationStore()


const NOTIFICATION_ICONS = {
  mention: IconAlternateEmail,
  assignment: IconPersonAdd,
  new_reply: IconChat,
  new_reply_participating: IconChat,
  conversation_reopened: IconReplay,
  court_notice: IconGavel
}

// A deadline of the service level, close to being missed or already missed.
const isUrgent = (type) => !!type?.startsWith('sla_')

const iconOf = (type) => {
  if (isUrgent(type)) return type.endsWith('_breach') ? IconError : IconWarning
  return NOTIFICATION_ICONS[type] || IconNotifications
}

const handleNotificationClick = async (notification) => {
  // Mark as read if unread
  if (!notification.is_read) {
    await notificationStore.markAsRead(notification.id)
  }

  // Court notices have no conversation: they open the court's list.
  if (notification.notification_type === 'court_notice') {
    const url = notification.meta?.url
    if (url?.startsWith('/')) {
      emit('close')
      router.push(url)
    }
    return
  }

  // Navigate to conversation if available
  if (notification.conversation_uuid) {
    emit('close')
    if (notification.message_uuid) goToMessage(notification.conversation_uuid, notification.message_uuid)
    else goToConversation(notification.conversation_uuid)
  }
}

const handleMarkAsRead = async (notification) => {
  await notificationStore.markAsRead(notification.id)
}

const handleMarkAllAsRead = async () => {
  await notificationStore.markAllAsRead()
}

const handleDelete = async (notification) => {
  await notificationStore.deleteNotification(notification.id)
}

const handleDeleteAll = async () => {
  await notificationStore.deleteAll()
}
</script>
