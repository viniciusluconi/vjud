import { queryOptions } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { errorMessage, isOffline } from '@/api/errors'
import type { CaseDetail, CaseState, ExcludedCase } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { routes } from '@/navigation/routes'
import { useSession } from '@/session/store'
import { caseState, isEproc } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button } from '@/ui/Button'
import { NoteBox, Skeleton } from '@/ui/Card'
import { SectionLabel } from '@/ui/rows'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { ACTION_ICONS } from '../actions'
import { titleOf } from '../case/FilingHistory'
import { CaseStateBadge } from '../components/badges'
import { viajudKeys } from '../courts'
import { when } from '../format'
import {
  checkFirst,
  forgetOrder,
  isWaiver,
  type Failure,
  type OrderCase,
  type OrderKind
} from './order'
import { Box, ExcludedCases, StartOver } from './parts'
import type { ReviewProps } from './Review'

/**
 * Outcome takes the place of a review that could not be read or whose order did not end well. No form of it can send
 * the order again.
 */
export function Outcome({
  kind,
  error,
  failure,
  results,
  excluded = [],
  startOver
}: {
  kind: OrderKind
  /** Why the review could not be read. */
  error: unknown
  failure: Failure | null
  /** When not all the cases of the order went. */
  results?: Results | null
  /** The cases that were already out of the order. */
  excluded?: ExcludedCase[]
  startOver: ReviewProps['startOver']
}) {
  const styles = useStyles()
  if (error) {
    return (
      <View style={styles.centred}>
        <ErrorState error={error} onRetry={() => startOver()} />
      </View>
    )
  }
  if (failure) {
    return 'refused' in failure ? (
      <Refused text={failure.refused} startOver={() => startOver()} />
    ) : (
      <Unanswered kind={kind} cases={failure.unanswered} since={failure.since} />
    )
  }
  return results ? (
    <CaseResults kind={kind} results={results} excluded={excluded} startOver={startOver} />
  ) : null
}

function Refused({ text, startOver }: { text: string; startOver: () => void }) {
  useAnnounce(text)
  return (
    <>
      <NoteBox tone="error">
        <Text relaxed>{text}</Text>
      </NoteBox>
      <StartOver onPress={startOver} />
    </>
  )
}

export interface Results {
  summary: string
  refused: ExcludedCase[]
  /** The cases without an answer, and when their order left, by the server's clock. */
  doubt?: { cases: OrderCase[]; since: number }
}

/** CaseResults tells what became of each case of an order. */
function CaseResults({
  kind,
  results: { summary, refused, doubt },
  excluded,
  startOver
}: {
  kind: OrderKind
  results: Results
  excluded: ExcludedCase[]
  startOver: ReviewProps['startOver']
}) {
  useAnnounce(summary)
  return (
    <>
      {summary ? <NoteBox>{summary}</NoteBox> : null}
      {doubt ? <Unanswered kind={kind} {...doubt} /> : null}
      <ExcludedCases cases={[...excluded, ...refused]} />
      {refused.length && !doubt ? (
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
  since,
  closed = false
}: {
  kind: OrderKind
  cases: OrderCase[]
  /** When the order left, by the server's clock. */
  since: number
  /** The app was closed before the answer. */
  closed?: boolean
}) {
  const styles = useStyles()
  const reason = t(closed ? 'app.court.unknownClosed' : 'app.court.unknownReason')
  const text = `${reason} ${checkFirst(kind)}`
  useAnnounce(`${t('app.court.unknown')} ${text}`)
  // Seen and left: it is not told again when the app opens. The end of the session takes the screen before it is read.
  useEffect(
    () => () => {
      if (useSession.getState().status === 'signedIn') void forgetOrder()
    },
    []
  )
  return (
    <>
      <NoteBox tone="warning">
        <Text weight="semibold" relaxed>
          {t('app.court.unknown')}
        </Text>
        <Text relaxed>{text}</Text>
      </NoteBox>
      <View style={styles.cases}>
        <SectionLabel style={styles.title}>{t('app.court.situation')}</SectionLabel>
        {cases.map((item) => (
          <Situation
            key={item.id}
            kind={kind}
            item={item}
            since={since}
            // With others still to check, the case opens over this list.
            onCheck={() =>
              cases.length > 1
                ? router.navigate(routes.checkCase(item.id))
                : router.dismissTo(routes.case(item.id, 'intimacoes'))
            }
          />
        ))}
      </View>
    </>
  )
}

// The states that come from an order to the court.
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
function Situation({
  kind,
  item: { id, numero, chave },
  since,
  onCheck
}: {
  kind: OrderKind
  item: OrderCase
  since: number
  onCheck: () => void
}) {
  const styles = useStyles()
  // What was read before the order says nothing about it.
  const [drawn] = useState(() => Date.now())
  const query = useScreenQuery({ ...caseQuery(id), refetchOnMount: 'always' })
  const known = query.dataUpdatedAt >= drawn ? query.data : undefined
  return (
    <Box style={styles.situation}>
      <Text size="base" weight="semibold" tabular>
        {numero ?? query.data?.numero ?? `#${id}`}
      </Text>
      {query.isError ? (
        // In words of its own: "try again" and "nothing was sent" would be read here as about the order.
        <NoteBox tone="error">
          <Text relaxed>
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
        <State kind={kind} item={known} chave={chave} since={since} />
      ) : query.isError ? null : (
        <Skeleton style={styles.skeleton} />
      )}
      <Button
        block
        variant="outline"
        icon={ACTION_ICONS.conferir}
        label={t(isWaiver(kind) ? 'viajud.action.checkWaiver' : 'viajud.action.checkFiling')}
        onPress={onCheck}
        style={styles.check}
      />
    </Box>
  )
}

/** recordOf is what the court's robot wrote about the last order of this kind. */
function recordOf(kind: OrderKind, item: CaseDetail, chave: string | undefined) {
  const records =
    kind === 'projudiWaiver'
      ? item.renuncias.filter((record) => record.chave === chave)
      : item.protocolos.filter((record) => Boolean(record.renuncia) === isWaiver(kind))
  return records.sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))[0]
}

// Two machines at the office may not agree on the second.
const CLOCKS_MS = 2000

function State({
  kind,
  item,
  chave,
  since
}: {
  kind: OrderKind
  item: CaseDetail
  chave?: string
  since: number
}) {
  const today = useToday()
  const record = recordOf(kind, item, chave)
  // An older record is how another order ended.
  if (!record || Date.parse(record.atualizado_em) < since - CLOCKS_MS)
    return <Text color="mutedForeground">{t('app.court.notSeen')}</Text>
  const state = caseState(
    item,
    item.renuncia_atos.find((act) => act.chave === chave)
  )
  return (
    <>
      {OF_ORDER.has(state) ? <CaseStateBadge state={state} /> : null}
      <Text>{titleOf(record, isEproc(item.sistema))}</Text>
      <Text size="xs" color="mutedForeground">
        {[when(record.atualizado_em, today), record.usuario].filter(Boolean).join(' · ')}
      </Text>
    </>
  )
}

const useStyles = createStyles(() => ({
  centred: { flexGrow: 1, justifyContent: 'center' },
  cases: { gap: space(3) },
  // Next to the first of them.
  title: { marginBottom: -space(3) },
  situation: { gap: space(2) },
  skeleton: { height: 44 },
  check: { marginTop: space(2) }
}))
