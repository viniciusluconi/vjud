<template>
  <LoadingOverlay :loading="isLoading" reserve-height>
    <AdminToolbar v-model:search="searchTerm" searchable class="mb-5">
      <template #actions>
        <router-link :to="{ name: 'new-inbox' }">
          <Button>
            {{ $t('inbox.newInbox') }}
          </Button>
        </router-link>
      </template>
    </AdminToolbar>
    <div>
      <DataTable
        v-model:search="searchTerm"
        :searchable="false"
        :columns="columns"
        :data="data"
        :loading="isLoading"
      />
    </div>
  </LoadingOverlay>
</template>

<script setup>
import AdminToolbar from '@main/layouts/admin/AdminToolbar.vue'

import { onMounted, ref } from 'vue'
import { h } from 'vue'
import { RouterLink } from 'vue-router'
import InboxDataTableDropDown from '@main/features/admin/inbox/InboxDataTableDropDown.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { Badge } from '@shared-ui/components/ui/badge/index.js'
import DataTable from '@main/components/datatable/DataTable.vue'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useErrorToast } from '@main/composables/useErrorToast'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import TableDate from '@main/components/table/TableDate.vue'
import LoadingOverlay from '@main/components/layout/LoadingOverlay.vue'
import { useInboxStore } from '@main/stores/inbox'
import api from '@main/api'

const searchTerm = ref('')
const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const emitter = useEmitter()
const showError = useErrorToast()
const inboxStore = useInboxStore()
const isLoading = ref(false)
const data = ref([])

onMounted(async () => {
  // Handle OAuth callback messages
  const errorCode = route.query.error
  const successCode = route.query.success

  if (errorCode) {
    let msg
    if (errorCode === 'oauth_denied') {
      msg = t('toast.authorizationDenied')
    } else if (errorCode === 'inbox_already_exists') {
      msg = t('inbox.oauthAlreadyExists')
    } else if (errorCode === 'inbox_not_found') {
      msg = t('inbox.oauthNotFound')
    } else if (errorCode === 'email_mismatch') {
      msg = t('inbox.oauthEmailMismatch')
    } else {
      msg = t('toast.errorConnectingInbox')
    }
    setTimeout(() => {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: msg
      })
    }, 500)
  } else if (successCode) {
    const msg =
      successCode === 'oauth_reconnected' ? t('toast.inboxReconnected') : t('toast.inboxConnected')
    setTimeout(() => {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: msg })
    }, 500)
  }

  await getInboxes()
})

const getInboxes = async () => {
  try {
    isLoading.value = true
    await inboxStore.fetchInboxes(true)
    data.value = inboxStore.inboxes
  } catch (error) {
    showError(error)
  } finally {
    isLoading.value = false
  }
}

// Columns for the data table
const CHANNEL_LABEL_KEYS = {
  email: 'globals.terms.email',
  livechat: 'globals.terms.liveChat',
  whatsapp: 'globals.terms.whatsapp'
}

const columns = [
  {
    accessorKey: 'name',
    header: function () {
      return h('div', null, t('globals.terms.name'))
    },
    cell: function ({ row }) {
      const children = [
        h(
          RouterLink,
          {
            to: { name: 'edit-inbox', params: { id: row.original.id } },
            class: 'text-foreground font-medium hover:underline'
          },
          () => row.getValue('name')
        )
      ]
      const { token_invalid: tokenInvalid, app_secret_invalid: secretInvalid } = row.original
      if (tokenInvalid || secretInvalid) {
        children.push(
          h(Tooltip, null, {
            default: () => [
              h(TooltipTrigger, { asChild: true }, () =>
                h(IconWarning, { class: 'size-4 text-destructive shrink-0' })
              ),
              h(TooltipContent, null, () =>
                t(
                  tokenInvalid
                    ? 'admin.inbox.authenticationFailed'
                    : 'admin.inbox.whatsapp.appSecretInvalid'
                )
              )
            ]
          })
        )
      }
      return h('div', { class: 'flex items-center gap-1.5' }, children)
    }
  },
  {
    accessorKey: 'channel',
    meta: { compact: true },
    header: function () {
      return h('div', null, t('globals.terms.channel'))
    },
    cell: function ({ row }) {
      const channel = row.getValue('channel')
      return h(
        'div',
        null,
        CHANNEL_LABEL_KEYS[channel] ? t(CHANNEL_LABEL_KEYS[channel], 1) : channel
      )
    }
  },
  {
    accessorKey: 'enabled',
    meta: { compact: true },
    header: () => h('div', null, t('globals.terms.status')),
    cell: ({ row }) => {
      const enabled = row.getValue('enabled')
      return h(
        'div',
        null,
        h(Badge, { variant: enabled ? 'success' : 'secondary' }, () =>
          enabled ? t('globals.terms.enabled') : t('globals.terms.disabled')
        )
      )
    }
  },
  {
    accessorKey: 'created_at',
    meta: { compact: true },
    header: function () {
      return h('div', null, t('globals.terms.createdAt'))
    },
    cell: function ({ row }) {
      return h(TableDate, { value: row.getValue('created_at') })
    }
  },
  {
    accessorKey: 'updated_at',
    meta: { compact: true },
    header: function () {
      return h('div', null, t('globals.terms.updatedAt'))
    },
    cell: function ({ row }) {
      return h(TableDate, { value: row.getValue('updated_at') })
    }
  },
  {
    id: 'actions',
    enableHiding: false,
    enableSorting: false,
    cell: ({ row }) => {
      const inbox = row.original
      return h(
        'div',
        { class: 'relative' },
        h(InboxDataTableDropDown, {
          inbox,
          onEditInbox: (id) => handleEditInbox(id),
          onDeleteInbox: (id) => handleDeleteInbox(id),
          onToggleInbox: (id) => handleToggleInbox(id)
        })
      )
    }
  }
]

const handleEditInbox = (id) => {
  router.push({ path: `/admin/inboxes/${id}/edit` })
}

const changeInboxes = async (change) => {
  try {
    await change
  } catch (error) {
    showError(error)
  }
  getInboxes()
}
const handleDeleteInbox = (id) => changeInboxes(api.deleteInbox(id))
const handleToggleInbox = (id) => changeInboxes(api.toggleInbox(id))
</script>
