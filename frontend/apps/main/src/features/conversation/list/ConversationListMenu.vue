<template>
  <!-- WhatsApp's last chip: the other lists, and what makes a new one. -->
  <DropdownMenu>
    <Tooltip>
      <TooltipTrigger as-child>
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="chip"
            size="sm"
            class="w-9 shrink-0 px-0 max-lg:h-9"
            :aria-label="t('conversation.moreLists')"
          >
            <IconExpandMore class="!size-5" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </TooltipTrigger>
      <TooltipContent>{{ t('conversation.moreLists') }}</TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="end" class="min-w-56 max-w-80">
      <template v-for="(group, index) in groups" :key="index">
        <DropdownMenuSeparator v-if="index > 0" />
        <DropdownMenuItem v-for="list in group" :key="list.key" @click="openList(list)">
          <component :is="list.icon" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ list.name }}</span>
          <IconCheck v-if="list.key === shown?.key" role="img" :aria-label="t('conversation.listShown')" />
        </DropdownMenuItem>
      </template>
      <template v-if="canSaveViews">
        <DropdownMenuSeparator v-if="lists.length" />
        <DropdownMenuItem @click="emitter.emit(EMITTER_EVENTS.OPEN_VIEW_FORM)">
          <IconAdd aria-hidden="true" />
          {{ t('command.newView') }}
        </DropdownMenuItem>
        <template v-if="shown?.view">
          <DropdownMenuItem @click="emitter.emit(EMITTER_EVENTS.OPEN_VIEW_FORM, shown.view)">
            <IconEdit aria-hidden="true" />
            {{ t('view.editNamed', { name: shown.name }) }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="askToDelete(shown.view)">
            <IconDelete aria-hidden="true" />
            {{ t('view.deleteNamed', { name: shown.name }) }}
          </DropdownMenuItem>
        </template>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>

  <AlertDialog v-model:open="confirmingDelete">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('view.deleteNamed', { name: viewToDelete?.name }) }}</AlertDialogTitle>
        <AlertDialogDescription>{{ t('confirm.deleteView') }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" @click="deleteView(viewToDelete)">
          {{ t('globals.messages.delete') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/add-rounded'
import IconCheck from '~icons/material-symbols/check-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useConversationLists } from '@main/composables/useConversationLists'
import { useEmitter } from '@main/composables/useEmitter'
import { useErrorToast } from '@main/composables/useErrorToast'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { permissions } from '@main/constants/permissions'
import { useUserStore } from '@main/stores/user'
import api from '@main/api'

const { t } = useI18n()
const emitter = useEmitter()
const showError = useErrorToast()
const userStore = useUserStore()
const { lists, shown, openList } = useConversationLists()

const groups = computed(() =>
  [['standard'], ['team'], ['view', 'sharedView']]
    .map((kinds) => lists.value.filter(({ kind }) => kinds.includes(kind)))
    .filter((group) => group.length)
)
const canSaveViews = computed(() => userStore.can(permissions.VIEW_MANAGE))

const confirmingDelete = ref(false)
// Kept after the question closes, which still shows its name while it fades out.
const viewToDelete = ref(null)
const askToDelete = (view) => {
  viewToDelete.value = view
  confirmingDelete.value = true
}
const deleteView = async ({ id }) => {
  try {
    await api.deleteView(id)
    emitter.emit(EMITTER_EVENTS.REFRESH_LIST, { model: 'view' })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.deletedSuccessfully') })
  } catch (error) {
    showError(error)
  }
}
</script>
