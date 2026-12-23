import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type Dispatch,
  type SetStateAction
} from 'react'
import { View } from 'react-native'
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import { errorMessage, isApiError } from '@/api/errors'
import type { FormField } from '@/api/multipart'
import type { ExcludedCase } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import {
  applyEprocOptions,
  eprocItem,
  eprocPayload,
  eprocProblem,
  eprocReady,
  resetEprocOptions,
  type EprocDraft
} from '@/shared/viajud'
import { NoteBox } from '@/ui/Card'
import { toast } from '@/ui/toast'
import { CourtScreen } from './CourtScreen'
import { EprocFilingItem, type EprocQuery } from './EprocFilingItem'
import { useOrder, wasRefused, type OrderCase } from './order'
import { Outcome, type Results } from './Outcome'
import { ExcludedCases, isExcluded, StartOver } from './parts'
import { Review, type ReviewProps } from './Review'

const TITLE = 'viajud.action.fileEproc'

/** EprocFilingScreen reviews and files petitions on eproc: one order for each case, one after another. */
export const EprocFilingScreen = () => (
  <Review kind="eprocFiling" title={t(TITLE)}>
    {(props) => <EprocFiling {...props} />}
  </Review>
)

/** eprocForm is the order of a case, in `pedido`, and the PDFs of the phone, in the same order, in `anexos`. */
const eprocForm = (item: EprocDraft): FormField[] => [
  ['pedido', JSON.stringify(eprocPayload(item))],
  ...item.documentos.flatMap(({ arquivo }): FormField[] => (arquivo ? [['anexos', arquivo]] : []))
]

type Drafts = Dispatch<SetStateAction<EprocDraft[]>>
type Queries = Dispatch<SetStateAction<Record<number, EprocQuery>>>

const changeCase = (id: number, change: (item: EprocDraft) => EprocDraft) => (all: EprocDraft[]) =>
  all.map((item) => (item.id === id ? change(item) : item))

/**
 * eprocQuestions asks eproc what the event of each case takes. Only the last question of a case counts: an
 * answer about an event changed meanwhile is dropped.
 */
function eprocQuestions(setItems: Drafts, setQueries: Queries) {
  const turns = new Map<number, number>()
  return {
    asked: (id: number) => turns.has(id),
    ask: async ({ id, versao, assinatura }: EprocDraft, evento: string, signal?: AbortSignal) => {
      const turn = (turns.get(id) ?? 0) + 1
      turns.set(id, turn)
      const tell = (query: EprocQuery) => setQueries((all) => ({ ...all, [id]: query }))
      tell({ running: true })
      setItems(changeCase(id, resetEprocOptions))
      try {
        const body = { versao, assinatura, evento }
        const options = await viajudApi.getEprocOptions(id, body, { signal })
        if (turns.get(id) !== turn) return
        setItems(changeCase(id, (item) => applyEprocOptions(item, options)))
        tell({ answered: true })
      } catch (failure) {
        if (turns.get(id) === turn) tell({ error: errorMessage(failure) })
      }
    }
  }
}

function EprocFiling({ ids, startOver }: ReviewProps) {
  const order = useOrder('eprocFiling')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [items, setItems] = useState<EprocDraft[]>([])
  const [excluded, setExcluded] = useState<ExcludedCase[]>([])
  const [queries, setQueries] = useState<Record<number, EprocQuery>>({})
  // The cases where something was missing when the person tried to send.
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set())
  const [current, setCurrent] = useState(1)
  const [results, setResults] = useState<Results | null>(null)

  const [questions] = useState(() => eprocQuestions(setItems, setQueries))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const prepare = async () => {
      const preview = await viajudApi.previewEprocFiling(ids)
      const drafts = preview.itens
        .filter((item) => !isExcluded(item))
        .map((item) => eprocItem(item, preview))
      setExcluded(preview.itens.filter(isExcluded))
      setItems(drafts)
      setLoading(false)
      // One at a time: each question takes the server's browser.
      for (const draft of drafts) {
        if (signal.aborted) return
        if (!questions.asked(draft.id)) await questions.ask(draft, draft.evento, signal)
      }
    }
    prepare().catch((failure) => {
      setError(failure)
      setLoading(false)
    })
    return () => controller.abort()
  }, [ids, questions])

  const problemOf = (item: EprocDraft) =>
    checked.has(item.id) && item.incluido ? eprocProblem(item) : null
  const firstProblem = items.find(problemOf)?.id

  // After trying to send, brings into view the first thing that is missing.
  const scroll = useRef<KeyboardAwareScrollViewRef>(null)
  const problem = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => {
    const content = scroll.current?.getInnerViewRef()
    if (!checked.size || !content) return
    problem.current?.measureLayout(content, (_x, y) =>
      scroll.current?.scrollTo({ y: Math.max(0, y - PROBLEM_TOP), animated: true })
    )
  }, [checked])

  const included = items.filter((item) => item.incluido)

  const send = () => {
    if (!eprocReady(items)) return
    const missing = included.filter(eprocProblem)
    setChecked(new Set(missing.map((item) => item.id)))
    if (missing.length) return toast.error(t('viajud.filing.eproc.missing'))

    void order.send(included, async ({ since, isWatched }) => {
      const refused: ExcludedCase[] = []
      const unanswered: OrderCase[] = []
      let queued = 0
      for (const [index, item] of included.entries()) {
        // Without who confirmed it before the screen, the rest waits for a new review.
        if (index && !isWatched()) {
          const motivo = t('app.court.interrupted')
          refused.push(...included.slice(index).map(({ id, numero }) => ({ id, numero, motivo })))
          break
        }
        setCurrent(index + 1)
        try {
          await viajudApi.fileEproc(item.id, eprocForm(item))
          queued++
        } catch (failure) {
          if (!wasRefused(failure)) unanswered.push(item)
          else {
            const motivo = errorMessage(failure)
            refused.push({ id: item.id, numero: item.numero, motivo })
            // The session ended, and the screen goes with it: only a notice is still read over the sign-in.
            if (isApiError(failure) && failure.kind === 'unauthorized')
              toast.error(`${motivo} ${t('viajud.filing.checkBeforeRetry')}`)
          }
        }
      }
      const summary = t('viajud.filing.eproc.queued', queued)
      const left = refused.length + unanswered.length
      return {
        tone: queued ? 'success' : 'error',
        notice: left ? `${summary} ${t('viajud.filing.eproc.checkLeftOut')}` : summary,
        unanswered,
        stay: left
          ? () =>
              setResults({
                // "0 in the queue" would not be true: one without an answer may be there.
                summary: queued || !unanswered.length ? summary : '',
                refused,
                doubt: unanswered.length ? { cases: unanswered, since } : undefined
              })
          : undefined
      }
    })
  }

  const reviewing = !loading && !error && !results && !order.failure
  return (
    <CourtScreen
      title={t(TITLE)}
      onClose={order.close}
      loading={loading ? t('viajud.filing.checking') : ''}
      sending={order.sending}
      asking={items.some((item) => queries[item.id]?.running)}
      changes={order.changes}
      progress={
        included.length > 1
          ? t('app.court.sendingOf', { current, count: included.length })
          : undefined
      }
      scroll={scroll}
      final={
        reviewing &&
        items.length > 0 && {
          label: t('viajud.filing.eproc.send', Math.max(1, included.length)),
          icon: 'draw-outline-rounded',
          ready: eprocReady(items),
          missing: t(
            included.some((item) => queries[item.id]?.running)
              ? 'viajud.filing.eproc.waiting'
              : 'app.court.fillEproc'
          ),
          onPress: send
        }
      }
    >
      <Outcome
        kind="eprocFiling"
        error={error}
        failure={order.failure}
        results={results}
        excluded={excluded}
        startOver={startOver}
      />
      {reviewing ? (
        <>
          {items.map((item) => (
            <EprocFilingItem
              key={item.id}
              item={item}
              batch={items.length > 1}
              disabled={order.sending}
              query={queries[item.id] ?? {}}
              problem={problemOf(item)}
              problemRef={item.id === firstProblem ? problem : undefined}
              onChange={(apply) => {
                order.touch()
                setItems(changeCase(item.id, apply))
              }}
              onQuery={(event) => void questions.ask(item, event)}
            />
          ))}
          <ExcludedCases cases={excluded} />
          {items.length ? (
            <NoteBox tone="warning">
              {t(
                items.some((item) => item.abrir)
                  ? 'viajud.filing.eproc.authorizeOpening'
                  : 'viajud.filing.eproc.authorize'
              )}
            </NoteBox>
          ) : (
            <StartOver onPress={() => startOver()} />
          )}
        </>
      ) : null}
    </CourtScreen>
  )
}

// Where the first problem stops, from the top of the screen: under the bar, with what comes before it.
const PROBLEM_TOP = 320
