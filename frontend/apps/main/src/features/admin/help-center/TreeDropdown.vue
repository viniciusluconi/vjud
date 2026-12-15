<template>
  <DropdownMenu :modal="false">
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" class="h-6 w-6 p-0" @click.stop>
        <span class="sr-only">{{ t('globals.terms.openMenu') }}</span>
        <IconMoreHoriz />
      </Button>
    </DropdownMenuTrigger>

    <DropdownMenuContent align="end" class="w-48">
      <DropdownMenuItem @click="emit('edit', item)">
        <IconEdit class="mr-2 h-4 w-4" />
        {{ t('globals.messages.edit') }}
      </DropdownMenuItem>

      <template v-if="item.type === 'collection'">
        <DropdownMenuSeparator />
        <DropdownMenuItem v-if="canCreateCollection" @click="emit('create-collection', item.id)">
          <IconCreateNewFolder class="mr-2 h-4 w-4" />
          {{ t('helpCenter.newCollection') }}
        </DropdownMenuItem>
        <DropdownMenuItem @click="emit('create-article', item)">
          <IconNoteAdd class="mr-2 h-4 w-4" />
          {{ t('helpCenter.newArticle') }}
        </DropdownMenuItem>
      </template>

      <template v-if="!(isFirst && isLast)">
        <DropdownMenuSeparator />

        <DropdownMenuItem v-if="!isFirst" @click="emit('move', { item, direction: -1 })">
          <IconArrowUpward class="mr-2 h-4 w-4" />
          {{ t('globals.messages.moveUp') }}
        </DropdownMenuItem>
        <DropdownMenuItem v-if="!isLast" @click="emit('move', { item, direction: 1 })">
          <IconArrowDownward class="mr-2 h-4 w-4" />
          {{ t('globals.messages.moveDown') }}
        </DropdownMenuItem>
      </template>

      <DropdownMenuSeparator />

      <DropdownMenuItem @click="emit('toggle-status', item)">
        <template v-if="item.type === 'collection'">
          <IconVisibility v-if="!item.is_published" class="mr-2 h-4 w-4" />
          <IconVisibilityOff v-else class="mr-2 h-4 w-4" />
          {{ item.is_published ? t('globals.messages.unpublish') : t('globals.messages.publish') }}
        </template>
        <template v-else>
          <IconVisibility v-if="item.status === 'draft'" class="mr-2 h-4 w-4" />
          <IconVisibilityOff v-else class="mr-2 h-4 w-4" />
          {{
            item.status === 'published'
              ? t('globals.messages.unpublish')
              : t('globals.messages.publish')
          }}
        </template>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem
        @click="emit('delete', item)"
        class="text-destructive focus:text-destructive"
      >
        <IconDelete class="mr-2 h-4 w-4" />
        {{ t('globals.messages.delete') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import IconArrowDownward from '~icons/material-symbols/arrow-downward-outline-rounded'
import IconArrowUpward from '~icons/material-symbols/arrow-upward-outline-rounded'
import IconCreateNewFolder from '~icons/material-symbols/create-new-folder-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-outline-rounded'
import IconMoreHoriz from '~icons/material-symbols/more-horiz-outline-rounded'
import IconNoteAdd from '~icons/material-symbols/note-add-outline-rounded'
import IconVisibility from '~icons/material-symbols/visibility-outline-rounded'
import IconVisibilityOff from '~icons/material-symbols/visibility-off-outline-rounded'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

defineProps({
  item: {
    type: Object,
    required: true
  },
  canCreateCollection: {
    type: Boolean,
    default: true
  },
  isFirst: {
    type: Boolean,
    default: false
  },
  isLast: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'create-collection',
  'create-article',
  'edit',
  'delete',
  'toggle-status',
  'move'
])
</script>
