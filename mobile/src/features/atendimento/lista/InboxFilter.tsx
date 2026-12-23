import { useEffect } from 'react'

import { useScreenQuery } from '@/api/useScreenQuery'
import type { Channel, Inbox } from '@/api/types/atendimento'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { showMenu } from '@/ui/menus'
import { inboxesQuery } from '../queries'
import { FilterButton } from './FilterButton'
import { chooseInbox } from './lists'

const ICONS: Record<Channel, IconName> = {
  whatsapp: 'chat-bubble-outline-rounded',
  email: 'mail-outline-rounded',
  livechat: 'language-rounded'
}

/** useInboxes gives the inboxes a list can be filtered by. */
export function useInboxes(selected: number | null) {
  const query = useScreenQuery(inboxesQuery)
  // The inbox of the last time may have been deleted since.
  const gone = selected !== null && query.data?.every((inbox) => inbox.id !== selected)
  useEffect(() => {
    if (gone) chooseInbox(null)
  }, [gone])
  const choices = (query.data ?? [])
    .filter((inbox) => inbox.enabled || inbox.id === selected)
    .sort((a, b) => a.id - b.id)
  return { query, choices }
}

/** InboxFilter shows only what came by one inbox. */
export function InboxFilter({ inboxes, selected }: { inboxes: Inbox[]; selected: number | null }) {
  const chosen = inboxes.find(({ id }) => id === selected)
  const all = t('globals.messages.all')
  return (
    <FilterButton
      label={`${t('globals.terms.inbox')}: ${chosen?.name ?? all}`}
      isOn={Boolean(chosen)}
      onPress={() =>
        void showMenu({
          title: t('globals.terms.inbox', 2),
          items: [
            {
              label: all,
              icon: 'inbox-outline-rounded',
              checked: !chosen,
              onPress: () => chooseInbox(null)
            },
            ...inboxes.map(({ id, name, channel }) => ({
              label: name,
              icon: ICONS[channel],
              checked: id === selected,
              onPress: () => chooseInbox(id)
            }))
          ]
        })
      }
    />
  )
}
