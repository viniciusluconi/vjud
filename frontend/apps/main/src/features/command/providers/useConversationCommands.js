import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAutoAwesome from '~icons/material-symbols/auto-awesome-outline-rounded'
import IconBolt from '~icons/material-symbols/bolt-outline-rounded'
import IconChatBubble from '~icons/material-symbols/chat-bubble-outline-rounded'
import IconContactPage from '~icons/material-symbols/contact-page-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconDrafts from '~icons/material-symbols/drafts-outline-rounded'
import IconEditNote from '~icons/material-symbols/edit-note-outline-rounded'
import IconFlag from '~icons/material-symbols/flag-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconHowToReg from '~icons/material-symbols/how-to-reg-outline-rounded'
import IconLink from '~icons/material-symbols/link-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconPersonRemove from '~icons/material-symbols/person-remove-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import IconStickyNote2 from '~icons/material-symbols/sticky-note-2-outline-rounded'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import { useUsersStore } from '@main/stores/users'
import { useTeamStore } from '@main/stores/team'
import { useTagStore } from '@main/stores/tag'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS, CONVERSATION_ACTIONS } from '@main/constants/emitterEvents'
import { permissions as perms } from '@main/constants/permissions'
import { TAG_ACTION } from '@main/constants/conversation'
import { MACROS_COMMAND } from '@main/features/command/useCommandPalette'
import { SECTIONS } from '@main/features/command/sections'

export function useConversationCommands() {
  const router = useRouter()
  const { t } = useI18n()
  const emitter = useEmitter()
  const conversationStore = useConversationStore()
  const userStore = useUserStore()
  const usersStore = useUsersStore()
  const teamStore = useTeamStore()
  const tagStore = useTagStore()

  const section = SECTIONS.CONVERSATION

  const priorityCommands = (conv) => [
    {
      id: 'conv.priority',
      label: t('actions.setPriority'),
      keywords: [t('globals.terms.priority')],
      section,
      icon: IconFlag,
      permission: perms.CONVERSATIONS_UPDATE_PRIORITY,
      group: true,
      shortcut: ['Alt', 'P']
    },
    ...conversationStore.priorityOptions
      .filter((priority) => priority.name !== conv.priority)
      .map((priority) => ({
        id: `conv.priority.${priority.value}`,
        label: priority.label,
        parent: 'conv.priority',
        icon: IconFlag,
        run: () => {
          conv.priority = priority.name
          conv.priority_id = priority.value
          return conversationStore.updatePriority(priority.name)
        }
      }))
  ]

  const assignAgent = (id) => {
    conversationStore.current.assigned_user_id = id
    return conversationStore.updateAssignee('user', { assignee_id: parseInt(id) })
  }

  const agentCommands = (conv) => {
    const commands = []
    if (conv.assigned_user_id !== userStore.userID) {
      commands.push({
        id: 'conv.assign-me',
        label: t('conversation.assignSelfAction'),
        keywords: ['self', 'me'],
        section,
        icon: IconHowToReg,
        permission: perms.CONVERSATIONS_UPDATE_USER_ASSIGNEE,
        run: () => assignAgent(userStore.userID)
      })
    }
    commands.push({
      id: 'conv.assign-agent',
      label: t('actions.assignAgent'),
      keywords: [t('globals.terms.agent')],
      section,
      icon: IconPersonAdd,
      permission: perms.CONVERSATIONS_UPDATE_USER_ASSIGNEE,
      group: true,
      shortcut: ['Alt', 'A'],
      placeholder: t('command.searchAgents'),
      search: async (term) =>
        (await usersStore.searchEnabledUsers(term))
          .filter((agent) => String(agent.value) !== String(conv.assigned_user_id))
          .map((agent) => ({
            id: `conv.assign-agent.${agent.value}`,
            label: agent.label,
            parent: 'conv.assign-agent',
            icon: IconPersonAdd,
            run: () => assignAgent(agent.value)
          }))
    })
    if (conv.assigned_user_id) {
      commands.push({
        id: 'conv.unassign-agent',
        label: t('command.unassignAgent'),
        keywords: [t('globals.terms.agent'), 'remove'],
        section,
        icon: IconPersonRemove,
        permission: perms.CONVERSATIONS_UPDATE_USER_ASSIGNEE,
        run: () => conversationStore.removeAssignee('user')
      })
    }
    return commands
  }

  const teamCommands = (conv) => {
    const commands = [
      {
        id: 'conv.assign-team',
        label: t('actions.assignTeam'),
        keywords: [t('globals.terms.team')],
        section,
        icon: IconGroup,
        permission: perms.CONVERSATIONS_UPDATE_TEAM_ASSIGNEE,
        group: true,
        placeholder: t('command.searchTeams'),
        search: async (term) =>
          (await teamStore.searchTeams(term))
            .filter((team) => String(team.value) !== String(conv.assigned_team_id))
            .map((team) => ({
              id: `conv.assign-team.${team.value}`,
              label: team.label,
              parent: 'conv.assign-team',
              icon: IconGroup,
              run: () =>
                conversationStore.updateAssignee('team', { assignee_id: parseInt(team.value) })
            }))
      },
      {
        id: 'conv.suggest-tags',
        label: t('conversation.sidebar.suggestTags'),
        keywords: ['ai', t('globals.terms.tag')],
        section,
        icon: IconAutoAwesome,
        permission: perms.CONVERSATIONS_UPDATE_TAGS,
        run: () =>
          emitter.emit(EMITTER_EVENTS.CONVERSATION_ACTION, CONVERSATION_ACTIONS.SUGGEST_TAGS)
      }
    ]
    if (conv.assigned_team_id) {
      commands.push({
        id: 'conv.unassign-team',
        label: t('command.unassignTeam'),
        keywords: [t('globals.terms.team'), 'remove'],
        section,
        icon: IconPersonRemove,
        permission: perms.CONVERSATIONS_UPDATE_TEAM_ASSIGNEE,
        run: () => conversationStore.removeAssignee('team')
      })
    }
    return commands
  }

  const tagCommands = (conv) => {
    const currentTags = conv.tags || []
    const commands = [
      {
        id: 'conv.add-tag',
        label: t('actions.addTags'),
        keywords: [t('globals.terms.tag')],
        section,
        icon: IconSell,
        permission: perms.CONVERSATIONS_UPDATE_TAGS,
        group: true,
        placeholder: t('command.searchTags'),
        search: async (term) =>
          (await tagStore.searchTagNames(term))
            .filter((tag) => !currentTags.includes(tag.value))
            .map((tag) => ({
              id: `conv.add-tag.${tag.value}`,
              label: tag.label,
              parent: 'conv.add-tag',
              icon: IconSell,
              run: () =>
                conversationStore.updateConversationTags(conv.uuid, TAG_ACTION.ADD, [tag.value])
            }))
      }
    ]
    if (currentTags.length) {
      commands.push(
        {
          id: 'conv.remove-tag',
          label: t('actions.removeTags'),
          keywords: [t('globals.terms.tag')],
          section,
          icon: IconSell,
          permission: perms.CONVERSATIONS_UPDATE_TAGS,
          group: true
        },
        ...currentTags.map((tag) => ({
          id: `conv.remove-tag.${tag}`,
          label: tag,
          parent: 'conv.remove-tag',
          icon: IconSell,
          run: () => conversationStore.updateConversationTags(conv.uuid, TAG_ACTION.REMOVE, [tag])
        }))
      )
    }
    return commands
  }

  const composeCommands = () => [
    {
      id: 'conv.reply',
      label: t('command.switchToReply'),
      keywords: [t('globals.terms.reply')],
      section,
      icon: IconChatBubble,
      permission: perms.MESSAGES_WRITE,
      shortcut: ['Alt', 'R'],
      run: () => emitter.emit(EMITTER_EVENTS.REPLY_BOX_SET_TYPE, 'reply')
    },
    {
      id: 'conv.private-note',
      label: t('command.switchToPrivateNote'),
      keywords: [t('globals.terms.privateNote'), t('globals.terms.note')],
      section,
      icon: IconStickyNote2,
      permission: perms.MESSAGES_WRITE_PRIVATE,
      shortcut: ['Alt', 'N'],
      run: () => emitter.emit(EMITTER_EVENTS.REPLY_BOX_SET_TYPE, 'private_note')
    },
    {
      id: 'conv.focus-reply',
      label: t('command.focusReplyBox'),
      keywords: [t('globals.terms.reply'), 'editor', 'compose'],
      section,
      icon: IconEditNote,
      permission: [perms.MESSAGES_WRITE, perms.MESSAGES_WRITE_PRIVATE],
      run: () => emitter.emit(EMITTER_EVENTS.REPLY_BOX_FOCUS)
    }
  ]

  const copyLink = async () => {
    await navigator.clipboard.writeText(window.location.href)
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.copied') })
  }

  const miscCommands = (conv) => [
    {
      id: 'conv.macro',
      label: t('actions.applyMacro'),
      keywords: [t('globals.terms.macro')],
      section,
      icon: IconBolt,
      shortcut: ['Ctrl', 'M'],
      navigateTo: MACROS_COMMAND
    },
    {
      id: 'conv.mark-unread',
      label: t('globals.messages.markAsUnread'),
      keywords: ['unread'],
      section,
      icon: IconDrafts,
      run: () => conversationStore.markAsUnread(conv.uuid)
    },
    {
      id: 'conv.copy-link',
      label: t('globals.messages.copyLink'),
      keywords: [t('globals.terms.copy'), t('globals.terms.link'), 'url'],
      section,
      icon: IconLink,
      run: copyLink
    },
    {
      id: 'conv.transcript',
      label: t('conversation.downloadTranscript'),
      keywords: ['export'],
      section,
      icon: IconDownload,
      group: true
    },
    {
      id: 'conv.transcript.txt',
      label: t('globals.terms.plainText'),
      keywords: ['txt', 'text'],
      parent: 'conv.transcript',
      icon: IconDownload,
      run: () =>
        emitter.emit(EMITTER_EVENTS.CONVERSATION_ACTION, CONVERSATION_ACTIONS.DOWNLOAD_TRANSCRIPT)
    },
    {
      id: 'conv.transcript.pdf',
      label: t('globals.terms.pdf'),
      parent: 'conv.transcript',
      icon: IconDownload,
      run: () =>
        emitter.emit(EMITTER_EVENTS.CONVERSATION_ACTION, CONVERSATION_ACTIONS.DOWNLOAD_TRANSCRIPT_PDF)
    },
    {
      id: 'conv.summarize',
      label: t('conversation.summarize'),
      keywords: ['ai', t('globals.terms.summary')],
      section,
      icon: IconAutoAwesome,
      permission: perms.MESSAGES_WRITE_PRIVATE,
      run: () => emitter.emit(EMITTER_EVENTS.CONVERSATION_ACTION, CONVERSATION_ACTIONS.SUMMARIZE)
    },
    ...(conv.contact_id
      ? [
          {
            id: 'conv.open-contact',
            label: t('command.openContact'),
            keywords: [t('globals.terms.contact')],
            section,
            icon: IconContactPage,
            permission: perms.CONTACTS_READ,
            run: () => router.push({ name: 'contact-detail', params: { id: conv.contact_id } })
          }
        ]
      : [])
  ]

  return computed(() => {
    if (!conversationStore.isConversationOpen) return []
    const conv = conversationStore.current
    if (!conv) return []
    return [
      ...priorityCommands(conv),
      ...agentCommands(conv),
      ...teamCommands(conv),
      ...tagCommands(conv),
      ...miscCommands(conv),
      ...composeCommands()
    ]
  })
}
