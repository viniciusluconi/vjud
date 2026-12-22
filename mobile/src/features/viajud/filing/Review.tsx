import { useLocalSearchParams } from 'expo-router'
import { Fragment, useState, type ReactNode } from 'react'

import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { EmptyState } from '@/ui/states'
import { CourtScreen } from './CourtScreen'
import { useClose, type OrderKind } from './order'
import { Unanswered } from './Outcome'

export interface ReviewProps {
  ids: number[]
  /** Throws this review away and opens another, from what the server says now, of all its cases or only some. */
  startOver: (ids?: number[]) => void
}

// The court's robot only takes numbers, and an address only has texts.
const readIds = (text = '') =>
  text
    .split(',')
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0)

/**
 * Review opens the review of an order for who may send one. Each is used once: what was sent from it, refused or
 * not, is never sent from it again.
 */
export function Review({
  kind,
  title,
  children
}: {
  kind: OrderKind
  title: string
  children: (props: ReviewProps) => ReactNode
}) {
  const params = useLocalSearchParams<{
    ids?: string
    id?: string
    chave?: string
    /** Opened by the app itself, about an order whose answer it did not see. */
    semResposta?: string
  }>()
  const close = useClose()
  const canFile = useCan('viajud:file')
  const [{ ids, attempt }, setReview] = useState(() => ({
    ids: readIds(params.ids ?? params.id),
    attempt: 1
  }))

  if (!canFile || !ids.length) {
    return (
      <CourtScreen title={title} onClose={close}>
        <EmptyState
          icon={canFile ? 'folder-open-outline-rounded' : 'lock-outline-rounded'}
          title={t(canFile ? 'viajud.cases.noneFound' : 'status.deniedPermission')}
        />
      </CourtScreen>
    )
  }
  if (params.semResposta) {
    return (
      <CourtScreen title={title} onClose={close}>
        <Unanswered closed kind={kind} cases={ids.map((id) => ({ id, chave: params.chave }))} />
      </CourtScreen>
    )
  }
  return (
    <Fragment key={attempt}>
      {children({
        ids,
        startOver: (next = ids) => setReview({ ids: next, attempt: attempt + 1 })
      })}
    </Fragment>
  )
}
