<template>
  <div class="flex flex-wrap">
    <div class="flex flex-wrap gap-2">
      <div
        v-for="action in actions"
        :key="action.type"
        class="flex items-center gap-1 rounded-full bg-[var(--chat-composer)] pl-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
      >
        <div class="flex items-center space-x-2 px-2">
          <component
            :is="getIcon(action.type)"
            class="size-4 text-muted-foreground"
          />
          <Tooltip>
            <TooltipTrigger as-child>
              <div
                class="max-w-[12rem] overflow-hidden text-ellipsis whitespace-nowrap text-sm font-medium text-foreground">
                {{ getDisplayValue(action) }}
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p class="text-sm">{{ getTooltip(action) }}</p>
            </TooltipContent>
          </Tooltip>
        </div>
        <button
          type="button"
          @click.prevent="onRemove(action)"
          class="rounded-full p-2 text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          :title="$t('globals.messages.removeAction')"
        >
          <IconClose class="size-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconFlag from '~icons/material-symbols/flag-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconPerson from '~icons/material-symbols/person-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useI18n } from 'vue-i18n'

defineProps({
  actions: {
    type: Array,
    required: true
  },
  onRemove: {
    type: Function,
    required: true
  }
})

const { t } = useI18n()
const getIcon = (type) =>
  ({
    assign_team: IconGroup,
    assign_user: IconPerson,
    set_status: IconChat,
    set_priority: IconFlag,
    add_tags: IconSell,
    set_tags: IconSell,
    remove_tags: IconSell
  })[type]

const getDisplayValue = (action) => {
  if (action.display_value?.length) {
    return action.display_value.join(', ')
  }
  return action.value.join(', ')
}

const getTooltip = (action) => {
  const prefixes = {
    assign_team: t('actions.assignTeam'),
    assign_user: t('actions.assignAgent'),
    set_status: t('actions.setStatus'),
    set_priority: t('actions.setPriority'),
    add_tags: t('actions.addTags'),
    set_tags: t('actions.setTags'),
    remove_tags: t('actions.removeTags')
  }
  const prefix = prefixes[action.type] || action.type
  return `${prefix}: ${getDisplayValue(action)}`
}
</script>
