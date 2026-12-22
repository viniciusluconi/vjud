import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { errorMessage } from '@/api/errors'
import type { Certificate, ExcludedCase } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { useCan } from '@/session/store'
import {
  catalogMatches,
  isoDayToBR,
  projudiItem,
  projudiPayload,
  projudiReady
} from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { CourtScreen } from './CourtScreen'
import { useOrder } from './order'
import { CaseResults, Outcome, type Results } from './Outcome'
import { ExcludedCases, isExcluded, StartOver, Subheading } from './parts'
import { ProjudiFilingItem, type Draft } from './ProjudiFilingItem'
import { Review, type ReviewProps } from './Review'

const TITLE = 'viajud.action.fileProjudi'

/** ProjudiFilingScreen reviews and files petitions on Projudi: every case in one order. */
export const ProjudiFilingScreen = () => (
  <Review kind="projudiFiling" title={t(TITLE)}>
    {(props) => <ProjudiFiling {...props} />}
  </Review>
)

function ProjudiFiling({ ids, startOver }: ReviewProps) {
  const styles = useStyles()
  const order = useOrder('projudiFiling')
  const [loading, setLoading] = useState(t('viajud.filing.checking'))
  const [error, setError] = useState<unknown>(null)
  const [certificate, setCertificate] = useState<Certificate | null>(null)
  const [items, setItems] = useState<Draft[]>([])
  const [excluded, setExcluded] = useState<ExcludedCase[]>([])
  const [results, setResults] = useState<Results | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const prepare = async () => {
      const preview = await viajudApi.previewProjudiFiling(ids)
      const ready: Draft[] = []
      const left = preview.itens.filter(isExcluded)
      // The catalogue is read at the court, one case at a time: they share the server's browser.
      for (const item of preview.itens) {
        if (isExcluded(item)) continue
        if (signal.aborted) return
        setLoading(t('viajud.filing.projudi.reading', { number: item.numero }))
        const leave = (motivo: string) => left.push({ id: item.id, numero: item.numero, motivo })
        try {
          const catalog = await viajudApi.getProjudiCatalog(item.id, { signal })
          if (catalogMatches(item, catalog)) ready.push(projudiItem(item, catalog) as Draft)
          else leave(t('viajud.filing.versionChanged'))
        } catch (failure) {
          leave(errorMessage(failure))
        }
      }
      setCertificate(preview.certificado)
      setItems(ready)
      setExcluded(left)
    }
    void prepare()
      .catch(setError)
      .finally(() => setLoading(''))
    return () => controller.abort()
  }, [ids])

  const send = () => {
    if (!certificate || !projudiReady(items)) return
    const body = projudiPayload(items, certificate.digital)
    void order.send(items, async () => {
      const { enfileirados: queued, recusados: refused } = await viajudApi.fileProjudi(body)
      const text = t('viajud.filing.queued', queued.length)
      const numbers = new Map(items.map((item) => [item.id, item.numero]))
      return refused.length
        ? {
            tone: queued.length ? 'success' : 'warning',
            notice: `${text} ${t('viajud.filing.leftOut', { count: refused.length })}`,
            stay: () =>
              setResults({
                summary: `${text} ${t('viajud.filing.follow')}`,
                refused: refused.map((item) => ({ ...item, numero: numbers.get(item.id) ?? null }))
              })
          }
        : { tone: 'success', notice: text }
    })
  }

  const reviewing = !loading && !error && !results && !order.failure
  return (
    <CourtScreen
      title={t(TITLE)}
      onClose={order.close}
      loading={loading}
      sending={order.sending}
      changes={order.changes}
      final={
        reviewing &&
        certificate !== null &&
        items.length > 0 && {
          label: t('viajud.filing.projudi.send', items.length),
          icon: 'draw-outline-rounded',
          ready: projudiReady(items),
          missing: t('app.court.fillProjudi'),
          onPress: send
        }
      }
    >
      {error ? <ErrorState error={error} onRetry={() => startOver()} /> : null}
      {order.failure ? (
        <Outcome kind="projudiFiling" failure={order.failure} startOver={() => startOver()} />
      ) : null}
      {results ? (
        <CaseResults
          kind="projudiFiling"
          results={results}
          excluded={excluded}
          startOver={startOver}
        />
      ) : null}
      {reviewing ? (
        <>
          <CertificateLine certificate={certificate} />
          {items.length ? (
            <View style={styles.items}>
              <Subheading>
                {t('viajud.filing.projudi.petitions', { count: items.length })}
              </Subheading>
              {items.map((item) => (
                <ProjudiFilingItem
                  key={item.id}
                  item={item}
                  disabled={order.sending || !certificate}
                  onChange={(change) => {
                    order.touch()
                    setItems((current) =>
                      current.map((other) => (other.id === item.id ? change(other) : other))
                    )
                  }}
                />
              ))}
            </View>
          ) : null}
          <ExcludedCases cases={excluded} />
          {items.length ? null : <StartOver onPress={() => startOver()} />}
          {certificate && items.length ? (
            <NoteBox tone="warning">
              {`${t('viajud.filing.projudi.authorize')} ${t(
                items.some((item) => item.semCiencia)
                  ? 'viajud.filing.projudi.authorizeUnread'
                  : 'viajud.filing.projudi.authorizeRead'
              )}`}
            </NoteBox>
          ) : null}
        </>
      ) : null}
    </CourtScreen>
  )
}

/** CertificateLine says whose certificate signs the PDFs, or that there is none to sign with. */
function CertificateLine({ certificate }: { certificate: Certificate | null }) {
  const canManage = useCan('viajud:manage')
  if (!certificate) {
    return (
      <NoteBox tone="warning">
        {/* The web has a button to its administration, which the app does not have. */}
        {canManage
          ? `${t('viajud.filing.projudi.noCertificate')} ${t('app.court.certificate')}`
          : t('viajud.filing.projudi.noCertificate')}
      </NoteBox>
    )
  }
  return (
    <Text>
      {t('viajud.filing.projudi.certificate')} <Text weight="semibold">{certificate.titular}</Text>
      {certificate.validade ? (
        <Text color="mutedForeground">
          {' '}
          · {t('viajud.filing.projudi.validUntil', { date: isoDayToBR(certificate.validade) })}
        </Text>
      ) : null}
    </Text>
  )
}

const useStyles = createStyles(() => ({ items: { gap: space(3) } }))
