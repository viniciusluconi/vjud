import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, View, type HostInstance } from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef
} from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { CalculationOptions } from '@/api/types/calculo'
import { useScreenQuery } from '@/api/useScreenQuery'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { newCalculation } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ErrorNote, QueryView } from '@/ui/states'
import { toast } from '@/ui/toast'
import { useViajudAgent } from '../agent'
import {
  calculate,
  calculationQuery,
  clearCalculation,
  createStatement,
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
  return (
    <Screen header={<Header title={t('viajud.nav.calculation')} leave="back" />}>
      <QueryView query={query}>
        {(options) => (
          <Calculation
            options={options}
            error={query.isRefetchError ? query.error : null}
            refresh={refresh}
          />
        )}
      </QueryView>
    </Screen>
  )
}

interface Props {
  options: CalculationOptions
  /** Why the last update of the options failed. */
  error: Error | null
  refresh: () => Promise<unknown>
}

function Calculation({ options, error, refresh }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { canWrite } = useViajudAgent()
  const { form: filled, result, files, running } = useCalculation()
  const form = filled ?? newCalculation(options)
  const indexes = useIndexUpdate(refresh)
  const { scroll, content, card, title, show } = useResultInView()
  const refreshControl = usePullToRefresh(refresh)

  return (
    <>
      <KeyboardAwareScrollView
        ref={scroll}
        bottomOffset={space(18)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.page,
          { paddingBottom: Math.max(insets.bottom, space(6)) + space(2) }
        ]}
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
              icon="calculate-outline-rounded"
              label={t('viajud.calc.calculate')}
              loading={running === 'calculate'}
              disabled={running !== null}
              onPress={async () => {
                if (await calculate(form, options)) show()
              }}
            />
            <Button
              block
              variant="outline"
              icon="download-outline-rounded"
              label={t('viajud.calc.generate')}
              loading={running === 'statement'}
              disabled={running !== null}
              onPress={async () => {
                if (await createStatement(form, options)) show()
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
      <KeyboardBar />
    </>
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

/** useResultInView brings the result to the top of the screen, and VoiceOver to its title. */
function useResultInView() {
  const scroll = useRef<KeyboardAwareScrollViewRef>(null)
  const content = useRef<HostInstance>(null)
  const card = useRef<HostInstance>(null)
  const title = useRef<HostInstance>(null)
  const show = () =>
    requestAnimationFrame(() => {
      if (!content.current || !card.current) return
      card.current.measureLayout(content.current, (_x, y) =>
        scroll.current?.scrollTo({ y, animated: true })
      )
      if (Platform.OS === 'ios' && title.current) {
        AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus')
      }
    })
  return { scroll, content, card, title, show }
}

// The update runs on the server and gives no notice of its end, so the indexes are read again after it.
const INDEX_UPDATE_MS = 30_000

function useIndexUpdate(refresh: () => Promise<unknown>) {
  const [updating, setUpdating] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const onUpdate = async () => {
    setUpdating(true)
    try {
      await viajudApi.updateIndexes()
      toast.info(t('viajud.indexes.updating'))
      timer.current = setTimeout(async () => {
        await refresh()
        setUpdating(false)
      }, INDEX_UPDATE_MS)
    } catch (error) {
      setUpdating(false)
      toast.error(error)
    }
  }
  return { updating, onUpdate }
}

const useStyles = createStyles(() => ({
  page: { padding: space(4) },
  content: { gap: space(4) },
  buttons: { gap: space(2) }
}))
