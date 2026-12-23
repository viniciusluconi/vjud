import { useState } from 'react'

import { tellFailure } from '@/api/failure'
import { t } from '@/i18n'
import { Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { blockIcon, confirmBlock, toggleBlock, type Blockable } from './actions'

/**
 * BlockRow blocks a contact, or takes the block off, asking first. It is for who has `contacts:block`. `onDoubt` reads
 * again what shows the contact, when nobody knows whether it was done.
 */
export function BlockRow({
  contact,
  onDoubt
}: {
  contact: Blockable
  onDoubt: () => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  const change = async () => {
    if (!(await confirmBlock(contact))) return
    setBusy(true)
    await toggleBlock(contact).catch((error) => tellFailure(error, onDoubt))
    setBusy(false)
  }
  return (
    <Row
      icon={blockIcon(contact)}
      title={t(contact.enabled ? 'contact.blockContact' : 'contact.unblockContact')}
      destructive={contact.enabled}
      disabled={busy}
      trailing={busy ? <Spinner /> : undefined}
      onPress={() => void change()}
    />
  )
}
