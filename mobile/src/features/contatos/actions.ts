import { router } from 'expo-router'

import type { ContactFull } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { can, useSession } from '@/session/store'
import { confirm, showMenu } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { deleteContact, exportContact, setBlocked } from './contact'
import { tellFailure } from '@/api/failure'
import { contactKeys } from './queries'

// What the contact's page offers beyond changing the record. Each entry is only for who may do it.

const MENU_PERMISSIONS = [
  'conversations:write',
  'contacts:block',
  'contacts:export',
  'contacts:delete'
]

export const useHasContactMenu = () =>
  useSession(({ agent }) =>
    MENU_PERMISSIONS.some((permission) => agent?.permissions.includes(permission))
  )

interface Options {
  /** Shows that something is going on until it ends. */
  run: (action: () => Promise<unknown>) => Promise<void>
  /** Leaves the page of a contact that no longer exists. */
  leave: () => void
}

export function openContactMenu(contact: ContactFull, { run, leave }: Options) {
  const attempt = (action: () => Promise<unknown>) =>
    run(() => action().catch((error) => tellFailure(error, contactKeys.one(contact.id))))
  void showMenu({
    items: [
      can('conversations:write') && {
        label: t('command.startConversationWithContact'),
        icon: 'add-comment-outline-rounded',
        onPress: () => router.navigate(routes.newConversation(contact.id))
      },
      can('contacts:block') && {
        label: t(contact.enabled ? 'globals.messages.block' : 'globals.messages.unblock'),
        icon: contact.enabled
          ? 'remove-moderator-outline-rounded'
          : 'verified-user-outline-rounded',
        onPress: async () => {
          if (await confirmBlock(contact)) await attempt(() => toggleBlock(contact))
        }
      },
      can('contacts:export') && {
        label: t('globals.messages.exportData'),
        icon: 'download-outline-rounded',
        onPress: () => attempt(() => exportContact(contact))
      },
      can('contacts:delete') && 'separator',
      can('contacts:delete') && {
        label: t('contact.deleteContact'),
        icon: 'delete-outline-rounded',
        destructive: true,
        onPress: async () => {
          if (!(await confirmDelete())) return
          await attempt(async () => {
            await deleteContact(contact.id)
            toast.success(t('globals.messages.deletedSuccessfully'))
            leave()
          })
        }
      }
    ]
  })
}

const confirmBlock = ({ enabled }: ContactFull) =>
  confirm(
    enabled
      ? {
          title: t('contact.blockContact'),
          description: t('contact.blockConfirm'),
          action: t('globals.messages.block'),
          variant: 'destructive'
        }
      : {
          title: t('contact.unblockContact'),
          description: t('contact.unblockConfirm'),
          action: t('globals.messages.unblock')
        }
  )

async function toggleBlock({ id, enabled }: ContactFull) {
  await setBlocked(id, enabled)
  toast.success(t(enabled ? 'contact.blockedSuccessfully' : 'contact.unblockedSuccessfully'))
}

const confirmDelete = () =>
  confirm({
    title: t('contact.deleteContact'),
    description: t('contact.deleteConfirm'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })
