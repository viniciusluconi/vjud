import { useEffect, useState, type ReactNode } from 'react'

import type { EprocWaiverItem, ExcludedCase, ProjudiWaiverItem } from '@/api/types/viajud'
import { t } from '@/i18n'
import { waiverReady } from '@/shared/viajud'
import { createStyles } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { CourtScreen } from './CourtScreen'
import { useOrder, type OrderKind } from './order'
import { Outcome } from './Outcome'
import { isExcluded } from './parts'
import type { ReviewProps } from './Review'

// What the waivers of Projudi and eproc have in common.

type Preview = ProjudiWaiverItem | EprocWaiverItem

interface Requests<Item> {
  read: () => Promise<Item | ExcludedCase>
  waive: (preview: Item, clientChecked: boolean) => Promise<unknown>
  /** The notice being waived, on Projudi. */
  chave?: string
}

/** useWaiver reads the preview of a waiver, keeps the check about the client and sends the order. */
export function useWaiver<Item extends Preview>(kind: OrderKind, requests: Requests<Item>) {
  const order = useOrder(kind)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [preview, setPreview] = useState<Item | null>(null)
  // Not possible now: the reason takes the place of the review.
  const [excluded, setExcluded] = useState<ExcludedCase | null>(null)
  const [clientChecked, setClientChecked] = useState(false)
  // Read once: the review stays as it was opened, and the server refuses it if something changed.
  const [read] = useState(() => requests.read)

  useEffect(() => {
    read()
      .then((answer) => (isExcluded(answer) ? setExcluded(answer) : setPreview(answer)))
      .catch(setError)
      .finally(() => setLoading(false))
  }, [read])

  const ready = waiverReady(preview, clientChecked)
  return {
    kind,
    order,
    loading,
    error,
    excluded,
    /** Null when there is nothing to review: not read yet, not possible, or an order that did not end well. */
    preview: order.failure ? null : preview,
    ready,
    clientChecked,
    checkClient: (checked: boolean) => {
      order.touch()
      setClientChecked(checked)
    },
    confirm: () => {
      if (!preview || !ready) return
      const { id, numero } = preview
      void order.send([{ id, numero, chave: requests.chave }], async () => {
        await requests.waive(preview, clientChecked)
        return { tone: 'success', notice: t('viajud.waiver.queued') }
      })
    }
  }
}

/** WaiverScreen is the frame of a waiver: everything but what its review shows. */
export function WaiverScreen<Item extends Preview>({
  title,
  checking,
  waiver: { kind, order, loading, error, excluded, preview, ready, confirm },
  confirmLabel,
  startOver,
  children
}: {
  title: string
  /** What is being read before the review. */
  checking: string
  waiver: ReturnType<typeof useWaiver<Item>>
  confirmLabel: string
  startOver: ReviewProps['startOver']
  children: ReactNode
}) {
  return (
    <CourtScreen
      title={title}
      onClose={order.close}
      loading={loading ? checking : ''}
      sending={order.sending}
      changes={order.changes}
      final={
        preview !== null && {
          label: confirmLabel,
          variant: 'destructive',
          ready,
          missing: t('app.court.fillWaiver'),
          onPress: confirm
        }
      }
    >
      {error ? <ErrorState error={error} onRetry={() => startOver()} /> : null}
      {excluded ? (
        <>
          <NoteBox tone="error">{excluded.motivo}</NoteBox>
          <Text weight="medium" tabular>
            {excluded.numero}
          </Text>
        </>
      ) : null}
      {order.failure ? (
        <Outcome kind={kind} failure={order.failure} startOver={() => startOver()} />
      ) : null}
      {children}
    </CourtScreen>
  )
}

/** ClientPending is the check a waiver needs while the client may still have something to say. */
export function ClientPending({
  waiver: { order, preview, clientChecked, checkClient },
  several = false
}: {
  waiver: Pick<ReturnType<typeof useWaiver>, 'order' | 'preview' | 'clientChecked' | 'checkClient'>
  several?: boolean
}) {
  const styles = useStyles()
  if (!preview?.conferir_cliente) return null
  return (
    <NoteBox tone="warning">
      <Text style={styles.text}>
        {t(
          preview.depende_do_cliente ? 'viajud.waiver.clientPending' : 'viajud.waiver.clientUnknown'
        )}
      </Text>
      <CheckLine
        checked={clientChecked}
        disabled={order.sending}
        label={t(several ? 'viajud.waiver.checkedMany' : 'viajud.waiver.checked')}
        onChange={checkClient}
      />
    </NoteBox>
  )
}

const useStyles = createStyles(() => ({ text: { lineHeight: 22 } }))
