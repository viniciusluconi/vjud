import { useState } from 'react'

import type { SharedItem } from '@/api/types/atendimento'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { formatFileSize } from '@/shared/atendimento'
import { ActionBar, BarAction } from '@/ui/ActionBar'
import { useAnnounce } from '@/ui/announce'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { copyAll, forwardAll, saveAll, shareAll } from './actions'
import type { SharedKind } from './queries'

/** SelectionHeader says how many files or links are chosen and how large they are, with the way out. */
export function SelectionHeader({ items, onLeave }: { items: SharedItem[]; onLeave: () => void }) {
  const bytes = items.reduce((sum, { attachment }) => sum + (attachment?.size ?? 0), 0)
  const count = t('mediaHub.selected', { count: items.length }, items.length)
  const text = bytes ? `${count} • ${formatFileSize(bytes, 'pt-BR')}` : count
  useAnnounce(text)
  return (
    <Header
      leave="close"
      title={text}
      leading={
        <IconButton
          header
          icon="close-rounded"
          label={t('globals.messages.cancel')}
          onPress={onLeave}
        />
      }
    />
  )
}

/** How each kind leaves the app. */
const TAKE = {
  media: { icon: 'download-rounded', word: 'globals.messages.save', label: 'app.media.save' },
  docs: { icon: 'ios-share-rounded', word: 'app.file.share', label: 'app.file.share' },
  links: {
    icon: 'content-copy-outline-rounded',
    word: 'globals.terms.copy',
    label: 'globals.terms.copy'
  }
} as const satisfies Record<SharedKind, { icon: IconName; word: string; label: string }>
const take = { media: saveAll, docs: shareAll, links: copyAll }

/** SelectionBar has what is done to all the chosen ones. */
export function SelectionBar({
  kind,
  items,
  canWrite,
  onDone
}: {
  kind: SharedKind
  items: SharedItem[]
  canWrite: boolean
  /** It was done: the selection ends. */
  onDone: () => void
}) {
  const [taking, setTaking] = useState(false)
  const disabled = !items.length || taking
  const { icon, word, label } = TAKE[kind]
  return (
    <ActionBar>
      <BarAction
        icon={icon}
        word={t(word)}
        label={t(label)}
        disabled={disabled}
        busy={taking}
        onPress={async () => {
          setTaking(true)
          const taken = await take[kind](items)
          setTaking(false)
          if (taken) onDone()
        }}
      />
      {canWrite ? (
        <BarAction
          icon="forward-rounded"
          word={t('conversation.message.forward')}
          disabled={disabled}
          onPress={() => void forwardAll(items).then((sent) => sent && onDone())}
        />
      ) : null}
    </ActionBar>
  )
}
