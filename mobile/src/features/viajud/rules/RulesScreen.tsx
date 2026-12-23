import { useEffect, useRef, useState } from 'react'
import { FlatList, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { Rule } from '@/api/types/calculo'
import { useScreenQuery } from '@/api/useScreenQuery'
import { RULES_EXPORT_PATH } from '@/api/viajud'
import { shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { createStyles, radius, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button } from '@/ui/Button'
import { Card, NoteBox, SkeletonList } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Input } from '@/ui/Input'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { useViajudAgent } from '../agent'
import { RuleItem } from './RuleItem'
import { forgetCreated, MIN_LENGTH, rulesQuery, useWriting, writeRule } from './writing'

/** How long the list takes to move to its end. */
const SCROLL_MS = 400

/** RulesScreen is what the office taught: the rules the AI follows in the next petitions. */
export function RulesScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { canWrite } = useViajudAgent()
  const query = useScreenQuery(rulesQuery)
  const created = useWriting((state) => state.created)
  const summary = useWriting((state) => state.summary)
  const refreshControl = usePullToRefresh(query.refetch)
  const list = useRef<FlatList<Rule>>(null)
  const rules = query.data ?? []

  // The new rules are the last ones, so the list goes to the end. What is far below is only drawn on the way,
  // and the end is then a little further.
  const arrived = created.length > 0 && rules.some(({ id }) => id === created[0])
  useEffect(() => {
    if (!arrived) return
    const timers = [0, SCROLL_MS, 2 * SCROLL_MS].map((wait) =>
      setTimeout(() => list.current?.scrollToEnd(), wait)
    )
    return () => timers.forEach(clearTimeout)
  }, [arrived])

  // Once seen, they are like the others.
  useEffect(
    () => () => {
      if (!useWriting.getState().since) forgetCreated()
    },
    []
  )

  return (
    <Screen
      header={<Header title={t('viajud.nav.rules')} leave="back" actions={<ExportButton />} />}
    >
      <FlatList
        ref={list}
        data={rules}
        keyExtractor={({ id }) => String(id)}
        renderScrollComponent={(props) => (
          <KeyboardAwareScrollView {...props} bottomOffset={space(16)} />
        )}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.page,
          { paddingBottom: Math.max(insets.bottom, space(6)) + space(2) }
        ]}
        ListHeaderComponent={
          <>
            <Text color="mutedForeground">{t('viajud.rules.description')}</Text>
            {canWrite ? <NewRule /> : null}
            <ListTop rules={rules} />
            {query.isError && query.data ? (
              <View style={styles.slice}>
                <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View style={styles.slice}>
            {query.isPending ? (
              <View style={styles.loading}>
                <SkeletonList rows={3} height={64} />
              </View>
            ) : query.isError ? (
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            ) : (
              <EmptyState
                icon="school-outline-rounded"
                title={t('viajud.rules.empty')}
                description={canWrite ? t('viajud.rules.emptyDescription') : undefined}
              />
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={styles.slice}>
            <RuleItem
              rule={item}
              canWrite={canWrite}
              isNew={created.includes(item.id)}
              first={index === 0}
            />
          </View>
        )}
        ListFooterComponent={
          <View style={styles.end}>{summary ? <NoteBox>{summary}</NoteBox> : null}</View>
        }
      />
    </Screen>
  )
}

function ExportButton() {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      size="sm"
      variant="outline"
      icon="download-outline-rounded"
      label={t('viajud.rules.export')}
      loading={busy}
      onPress={async () => {
        setBusy(true)
        try {
          await shareFile({ name: 'regras-viajud.md', path: RULES_EXPORT_PATH })
        } catch (error) {
          toast.error(error)
        } finally {
          setBusy(false)
        }
      }}
    />
  )
}

/** ListTop is the title of the card that the list of rules draws, piece by piece. */
function ListTop({ rules }: { rules: Rule[] }) {
  const styles = useStyles()
  const active = rules.filter(({ ativo }) => ativo).length
  return (
    <View style={styles.top}>
      <Text size="base" weight="semibold" accessibilityRole="header" style={styles.name}>
        {t('viajud.rules.registered')}
      </Text>
      {rules.length ? (
        <Text size="xs" color="mutedForeground">
          {t('viajud.rules.activeOf', { active, total: rules.length }, active)}
        </Text>
      ) : null}
    </View>
  )
}

function NewRule() {
  const styles = useStyles()
  const { text, since } = useWriting()
  useAnnounce(since !== null && t('viajud.rules.writing'))
  return (
    <Card title={t('viajud.rules.new')} style={styles.new}>
      <View style={styles.form}>
        <Input
          multiline
          lines={4}
          value={text}
          onChangeText={(value) => useWriting.setState({ text: value })}
          readOnly={since !== null}
          placeholder={t('viajud.rules.placeholder')}
          accessibilityLabel={t('viajud.rules.newText')}
        />
        <Text size="xs" color="mutedForeground">
          {t('viajud.rules.hint')}
        </Text>
        {since === null ? null : (
          <NoteBox tone="progress">
            <Text style={styles.relaxed}>
              {t('viajud.rules.writing')} <Elapsed since={since} />
            </Text>
          </NoteBox>
        )}
        <Button
          icon="bookmark-add-outline-rounded"
          label={t('viajud.rules.generate')}
          loading={since !== null}
          disabled={text.trim().length < MIN_LENGTH}
          onPress={() => void writeRule()}
          style={styles.generate}
        />
      </View>
    </Card>
  )
}

const TICK_MS = 1000

/** Elapsed is how long something has been running: "1:07". */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <Text color="mutedForeground" tabular>
      {`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}
    </Text>
  )
}

const useStyles = createStyles((colors) => ({
  page: { padding: space(4) },
  new: { marginTop: space(4) },
  form: { gap: space(3) },
  relaxed: { lineHeight: 22 },
  generate: { alignSelf: 'flex-start' },
  // The card around the rules, in the pieces that the list can draw as they come into view.
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: space(3),
    minHeight: 48,
    marginTop: space(4),
    paddingTop: space(3),
    paddingHorizontal: space(4),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderCurve: 'continuous'
  },
  name: { flexGrow: 1 },
  slice: {
    paddingHorizontal: space(4),
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border
  },
  loading: { paddingTop: space(2), paddingBottom: space(1) },
  end: {
    minHeight: space(3),
    padding: space(2),
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.border,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
    borderCurve: 'continuous'
  }
}))
