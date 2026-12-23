import { useEffect, useRef, useState } from 'react'
import { View, type FlatList as List } from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps
} from 'react-native-keyboard-controller'

import type { Rule } from '@/api/types/calculo'
import { useScreenQuery } from '@/api/useScreenQuery'
import { RULES_EXPORT_PATH } from '@/api/viajud'
import { shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button, IconButton } from '@/ui/Button'
import { Card, NoteBox, SkeletonList } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Input } from '@/ui/Input'
import { SectionLabel, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList, Followed } from '@/ui/scroll'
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
  const { canWrite } = useViajudAgent()
  const query = useScreenQuery(rulesQuery)
  const created = useWriting((state) => state.created)
  const summary = useWriting((state) => state.summary)
  const refreshControl = usePullToRefresh(query.refetch)
  const list = useRef<List<Rule>>(null)
  const rules = query.data ?? []

  // The new rules are the last ones, so the list goes to the end. What is far below is only drawn on the way,
  // and the end is then a little further.
  const arrived = created.length > 0 && rules.some(({ id }) => id === created[0])
  useEffect(() => {
    if (!arrived) return
    const timers = [0, SCROLL_MS, 2 * SCROLL_MS].map((wait) =>
      // The list's own way to its end does not count the room it leaves after its last row.
      setTimeout(() => list.current?.getNativeScrollRef()?.scrollToEnd(), wait)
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
          <KeyboardAwareScrollView
            {...props}
            ScrollViewComponent={Followed as KeyboardAwareScrollViewProps['ScrollViewComponent']}
            // With the buttons under what is being written.
            bottomOffset={space(16)}
          />
        )}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={refreshControl}
        contentContainerStyle={styles.page}
        ListHeaderComponent={
          <View style={styles.top}>
            <Text color="mutedForeground" style={styles.about}>
              {t('viajud.rules.description')}
            </Text>
            {canWrite ? <NewRule /> : null}
            <ListTitle rules={rules} />
            {query.isError && query.data ? (
              <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList rows={3} height={132} />
          ) : (
            <Card>
              {query.isError ? (
                <ErrorState error={query.error} onRetry={() => void query.refetch()} />
              ) : (
                <EmptyState
                  icon="school-outline-rounded"
                  title={t('viajud.rules.empty')}
                  description={canWrite ? t('viajud.rules.emptyDescription') : undefined}
                />
              )}
            </Card>
          )
        }
        renderItem={({ item }) => (
          <RuleItem rule={item} canWrite={canWrite} isNew={created.includes(item.id)} />
        )}
        ListFooterComponent={summary ? <NoteBox>{summary}</NoteBox> : undefined}
      />
    </Screen>
  )
}

function ExportButton() {
  const [busy, setBusy] = useState(false)
  return (
    <IconButton
      header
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

/** ListTitle names the list, with how many of the rules are in use. */
function ListTitle({ rules }: { rules: Rule[] }) {
  const styles = useStyles()
  const active = rules.filter(({ ativo }) => ativo).length
  return (
    <View style={styles.title}>
      <SectionLabel style={styles.name}>{t('viajud.rules.registered')}</SectionLabel>
      {rules.length ? (
        <Text size="xs" color="mutedForeground" style={styles.count}>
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
    <Card title={t('viajud.rules.new')}>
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
            <Text relaxed>
              {t('viajud.rules.writing')} <Elapsed since={since} />
            </Text>
          </NoteBox>
        )}
        <Button
          block
          icon="bookmark-add-outline-rounded"
          label={t('viajud.rules.generate')}
          loading={since !== null}
          disabled={text.trim().length < MIN_LENGTH}
          onPress={() => void writeRule()}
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

const useStyles = createStyles(() => ({
  page: {
    gap: space(3),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  top: { gap: space(3) },
  about: { paddingHorizontal: space(4), paddingBottom: space(1) },
  form: { gap: space(3) },
  // The two are in one line while they fit in it.
  title: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space(3),
    marginBottom: -space(1)
  },
  name: { paddingRight: 0, paddingBottom: 0 },
  count: { paddingHorizontal: space(4) }
}))
