import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, View, type HostInstance } from 'react-native'
import { useKeyboardState, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import type { CalculationOptions, IndexStatus } from '@/api/types/calculo'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { newCalculation } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Footer, Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { ErrorNote, QueryView } from '@/ui/states'
import { toast } from '@/ui/toast'
import { useViajudAgent } from '../agent'
import {
  calculate,
  calculationQuery,
  clearCalculation,
  createStatement,
  updateIndexes,
  useCalculation
} from './calculation'
import { CalculationForm } from './CalculationForm'
import { CalculationResult } from './CalculationResult'
import { IndexesCard } from './IndexesCard'
import { KeyboardBar } from './KeyboardBar'

/** CalculationScreen updates a debt with the official indexes and makes its statement. */
export function CalculationScreen() {
  const query = useScreenQuery(calculationQuery)
  const refresh = () => query.refetch()
  const [results, setResults] = useState(0)
  const onResult = () => setResults((count) => count + 1)
  // Over the keyboard there is a bar of its own.
  const typing = useKeyboardState(({ isVisible }) => isVisible)
  return (
    <Screen
      header={<Header title={t('viajud.nav.calculation')} leave="back" />}
      footer={
        query.data && !typing ? (
          <Footer>
            <CalculateButton options={query.data} onResult={onResult} />
          </Footer>
        ) : null
      }
    >
      <QueryView query={query}>
        {(options) => (
          <Calculation
            options={options}
            error={query.isRefetchError ? query.error : null}
            refresh={refresh}
            results={results}
            onResult={onResult}
          />
        )}
      </QueryView>
      <KeyboardBar />
    </Screen>
  )
}

/** useForm is what was filled in, or the office's defaults. */
function useForm(options: CalculationOptions) {
  const form = useCalculation((state) => state.form)
  return form ?? newCalculation(options)
}

interface ActionProps {
  options: CalculationOptions
  onResult: () => void
}

function CalculateButton({ options, onResult }: ActionProps) {
  const form = useForm(options)
  const running = useCalculation((state) => state.running)
  return (
    <Button
      block
      size="lg"
      icon="calculate-outline-rounded"
      label={t('viajud.calc.calculate')}
      loading={running === 'calculate'}
      disabled={running !== null}
      onPress={async () => {
        if (await calculate(form, options)) onResult()
      }}
    />
  )
}

interface Props extends ActionProps {
  /** Why the last update of the options failed. */
  error: Error | null
  refresh: () => Promise<unknown>
  /** How many came since the screen opened. */
  results: number
}

function Calculation({ options, error, refresh, results, onResult }: Props) {
  const styles = useStyles()
  const { canWrite } = useViajudAgent()
  const { result, files, running } = useCalculation()
  const form = useForm(options)
  const indexes = useIndexUpdate(options.status_indices)
  const { scroll, content, card, title } = useResultInView(results)
  const refreshControl = usePullToRefresh(refresh)

  return (
    <KeyboardAwareScrollView
      ref={scroll}
      // What is being written stays over the bar of the keyboard.
      bottomOffset={space(18)}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={refreshControl}
      contentContainerStyle={styles.page}
    >
      <View ref={content} style={styles.content}>
        {error ? <ErrorNote error={error} onRetry={() => void refresh()} /> : null}
        <CalculationForm
          options={options}
          form={form}
          onEdit={(edit) =>
            useCalculation.setState(({ form }) => ({
              form: edit(form ?? newCalculation(options))
            }))
          }
        />
        <View style={styles.buttons}>
          <Button
            block
            size="lg"
            variant="outline"
            icon="download-outline-rounded"
            label={t('viajud.calc.generate')}
            loading={running === 'statement'}
            disabled={running !== null}
            onPress={async () => {
              if (await createStatement(form, options)) onResult()
            }}
          />
          <Button
            block
            variant="ghost"
            label={t('globals.terms.clear')}
            disabled={running !== null}
            onPress={clear}
          />
        </View>
        {result ? (
          <View ref={card}>
            <CalculationResult result={result} files={files} titleRef={title} />
          </View>
        ) : null}
        <IndexesCard status={options.status_indices} canUpdate={canWrite} {...indexes} />
      </View>
    </KeyboardAwareScrollView>
  )
}

/** clear starts over at once, as in the web, and offers the way back from a touch by mistake. */
function clear() {
  const before = useCalculation.getState()
  if (!before.form && !before.result) return
  clearCalculation()
  toast.info(t('app.calc.cleared'), {
    label: t('app.action.undo'),
    onPress: () => useCalculation.setState(before)
  })
}

/** useResultInView brings each new result to the top of the screen, and VoiceOver to its title. */
function useResultInView(results: number) {
  const scroll = useRef<KeyboardAwareScrollViewRef>(null)
  const content = useRef<HostInstance>(null)
  const card = useRef<HostInstance>(null)
  const title = useRef<HostInstance>(null)
  const show = useEffectEvent(() => {
    if (!content.current || !card.current) return
    card.current.measureLayout(content.current, (_x, y) =>
      scroll.current?.scrollTo({ y, animated: true })
    )
    if (Platform.OS === 'ios' && title.current) {
      AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus')
    }
  })
  useEffect(() => {
    if (results) show()
  }, [results])
  return { scroll, content, card, title }
}

/** useIndexUpdate asks for the update of the official indexes, and tells when one ends without all of them. */
function useIndexUpdate({ atualizando: running, series }: IndexStatus) {
  const [asking, setAsking] = useState(false)
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running && series.some(({ falhou }) => falhou)) {
      toast.error(t('viajud.indexes.updateFailed'))
    }
    wasRunning.current = running
  }, [running, series])

  const onUpdate = async () => {
    setAsking(true)
    try {
      await updateIndexes()
      toast.info(t('viajud.indexes.updating'))
    } catch (error) {
      toast.error(error)
    } finally {
      setAsking(false)
    }
  }
  return { updating: asking || running, onUpdate }
}

const useStyles = createStyles(() => ({
  page: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(6) },
  content: { gap: space(6) },
  buttons: { gap: space(2) }
}))
