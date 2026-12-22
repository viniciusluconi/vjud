import { queryOptions } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { errorMessage, isOffline } from '@/api/errors'
import type { CaseDetail, CaseState, ExcludedCase } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { viajudApi } from '@/api/viajud'
import { t, tAny } from '@/i18n'
import { routes } from '@/navigation/routes'
import { caseState, cleanProgress, rowMessage } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox, Skeleton } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { ACTION_ICONS } from '../actions'
import { CaseStateBadge } from '../components/badges'
import { viajudKeys } from '../courts'
import { when } from '../format'
import { useAnnounce } from './CourtScreen'
import {
  checkFirst,
  forgetOrder,
  isWaiver,
  type Failure,
  type OrderCase,
  type OrderKind
} from './order'
import { Box, ExcludedCases, StartOver, Subheading } from './parts'

/** Outcome tells how an order that did not end well went. Neither form of it can send the order again. */
export function Outcome({
  kind,
  failure,
  startOver
}: {
  kind: OrderKind
  failure: Failure
  startOver: () => void
}) {
  return 'refused' in failure ? (
    <Refused text={failure.refused} startOver={startOver} />
  ) : (
    <Unanswered kind={kind} cases={failure.unanswered} />
  )
}

function Refused({ text, startOver }: { text: string; startOver: () => void }) {
  const styles = useStyles()
  useAnnounce(text)
  return (
    <NoteBox tone="error">
      <Text style={styles.text}>{text}</Text>
      <StartOver onPress={startOver} />
    </NoteBox>
  )
}

export interface Results {
  summary: string
  refused: ExcludedCase[]
  unanswered?: OrderCase[]
}

/** CaseResults tells what became of each case of an order, when not all of them went. */
export function CaseResults({
  kind,
  results: { summary, refused, unanswered = [] },
  excluded,
  startOver
}: {
  kind: OrderKind
  results: Results
  /** The cases that were already out of the order. */
  excluded: ExcludedCase[]
  startOver: (ids: number[]) => void
}) {
  useAnnounce(summary)
  return (
    <>
      {summary ? <Text>{summary}</Text> : null}
      {unanswered.length ? <Unanswered kind={kind} cases={unanswered} /> : null}
      <ExcludedCases cases={[...excluded, ...refused]} />
      {refused.length && !unanswered.length ? (
        <StartOver onPress={() => startOver(refused.map(({ id }) => id))} />
      ) : null}
    </>
  )
}

/**
 * Unanswered says that the result of an order is not known, shows how each case is now and leads to where the
 * person checks it.
 */
export function Unanswered({
  kind,
  cases,
  closed = false
}: {
  kind: OrderKind
  cases: OrderCase[]
  /** The app was closed before the answer. */
  closed?: boolean
}) {
  const styles = useStyles()
  const reason = t(closed ? 'app.court.unknownClosed' : 'app.court.unknownReason')
  const text = `${reason} ${checkFirst(kind)}`
  useAnnounce(`${t('app.court.unknown')} ${text}`)
  // Seen and left: it is not told again when the app opens.
  useEffect(() => () => void forgetOrder(), [])
  return (
    <>
      <NoteBox tone="warning">
        <Text weight="semibold" style={styles.text}>
          {t('app.court.unknown')}
        </Text>
        <Text style={styles.text}>{text}</Text>
      </NoteBox>
      <View style={styles.cases}>
        <Subheading>{t('app.court.situation')}</Subheading>
        {cases.map((item) => (
          <Situation key={item.id} kind={kind} item={item} />
        ))}
      </View>
    </>
  )
}

// The states that come from an order to the court. In any other, the order is not on the case.
const OF_ORDER: ReadonlySet<CaseState> = new Set<CaseState>([
  'protocolando',
  'cumprido',
  'protocolado',
  'incerto',
  'falhou',
  'renunciando',
  'renunciado',
  'renuncia_incerta',
  'renuncia_falhou',
  'renuncia_parcial'
])

const caseQuery = (id: number) =>
  queryOptions({
    queryKey: viajudKeys.case(id),
    queryFn: ({ signal }) => viajudApi.getCase(id, { signal })
  })

/** Situation is how the server says a case is now. It follows the case while the screen is open. */
function Situation({ kind, item: { id, numero, chave } }: { kind: OrderKind; item: OrderCase }) {
  const styles = useStyles()
  // What was read before the order says nothing about it.
  const [since] = useState(() => Date.now())
  const query = useScreenQuery({ ...caseQuery(id), refetchOnMount: 'always' })
  const known = query.dataUpdatedAt >= since ? query.data : undefined
  return (
    <Box style={styles.situation}>
      <Text weight="semibold" tabular>
        {numero ?? query.data?.numero ?? `#${id}`}
      </Text>
      {query.isError ? (
        // In words of its own: "try again" and "nothing was sent" would be read here as about the order.
        <NoteBox tone="error">
          <Text style={styles.text}>
            {isOffline(query.error)
              ? t('globals.messages.noInternetConnection')
              : errorMessage(query.error)}
          </Text>
          <Button
            size="sm"
            variant="outline"
            label={t('app.court.readAgain')}
            onPress={() => void query.refetch()}
          />
        </NoteBox>
      ) : null}
      {known ? (
        <State item={known} chave={chave} />
      ) : query.isError ? null : (
        <Skeleton style={styles.skeleton} />
      )}
      <Button
        size="sm"
        variant="outline"
        icon={ACTION_ICONS.conferir}
        label={t(isWaiver(kind) ? 'viajud.action.checkWaiver' : 'viajud.action.checkFiling')}
        onPress={() => router.dismissTo(routes.case(id, 'intimacoes'))}
        style={styles.start}
      />
    </Box>
  )
}

function State({ item, chave }: { item: CaseDetail; chave?: string }) {
  const act = chave ? item.renuncia_atos.find((other) => other.chave === chave) : undefined
  const state = caseState(item, act)
  const message = rowMessage(item, act)
  const [last] = [...item.protocolos, ...item.renuncias].sort((a, b) =>
    b.atualizado_em.localeCompare(a.atualizado_em)
  )
  if (!OF_ORDER.has(state)) return <Text color="mutedForeground">{t('app.court.notSeen')}</Text>
  return (
    <>
      <CaseStateBadge state={state} />
      <Text>{message.key ? tAny(message.key, message.params) : cleanProgress(message.text)}</Text>
      {last ? (
        <Text size="xs" color="mutedForeground">
          {[when(last.atualizado_em), last.usuario].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
    </>
  )
}

const useStyles = createStyles(() => ({
  text: { lineHeight: 22 },
  cases: { gap: space(3) },
  situation: { gap: space(2) },
  skeleton: { height: 44 },
  start: { alignSelf: 'flex-start' }
}))
