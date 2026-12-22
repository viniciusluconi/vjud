import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { FlatList, Pressable, ScrollView, View } from 'react-native'

import type { MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useDebounced } from '@/lib/useDebounced'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { RichText } from '@/ui/RichText'
import { Sheet } from '@/ui/Sheet'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import type { Kind } from './drafts'
import { describeAction, macrosQuery, macroTextQuery } from './macros'

const WAIT = 300

/** chooseMacro lists the macros for what is being written, and shows one before it is used. */
export const chooseMacro = (kind: Kind) =>
  present<MacroCompact>((overlay) => <MacroSheet {...overlay} kind={kind} />)

function MacroSheet({
  visible,
  close,
  onClosed,
  kind
}: OverlayProps<MacroCompact> & { kind: Kind }) {
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState<MacroCompact>()
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={shown ? undefined : t('actions.applyMacro')}
      tall
    >
      {shown ? (
        <Details macro={shown} onBack={() => setShown(undefined)} onUse={() => close(shown)} />
      ) : (
        <List kind={kind} search={search} onSearch={setSearch} onChoose={setShown} />
      )}
    </Sheet>
  )
}

function List({
  kind,
  search,
  onSearch,
  onChoose
}: {
  kind: Kind
  search: string
  onSearch: (text: string) => void
  onChoose: (macro: MacroCompact) => void
}) {
  const styles = useStyles()
  const term = useDebounced(search.trim(), WAIT)
  const { data, error, isFetching, refetch } = useQuery({
    ...macrosQuery(kind, term),
    placeholderData: keepPreviousData
  })
  return (
    <>
      <SearchField
        value={search}
        onChangeText={onSearch}
        loading={isFetching && data !== undefined}
        placeholder={t('command.searchMacros')}
        style={styles.search}
      />
      {data ? (
        <FlatList
          data={data.macros}
          keyExtractor={({ id }) => String(id)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text color="mutedForeground" align="center" style={styles.empty}>
              {t('globals.messages.noResultsFound')}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onChoose(item)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text size="base" style={styles.name}>
                {item.name}
              </Text>
              <Icon name="chevron-right-rounded" size={20} color="mutedForeground" />
            </Pressable>
          )}
        />
      ) : error ? (
        <Centered>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Centered>
      ) : (
        <Loading />
      )}
    </>
  )
}

/** Details is what a macro writes and does. */
function Details({
  macro,
  onBack,
  onUse
}: {
  macro: MacroCompact
  onBack: () => void
  onUse: () => void
}) {
  const styles = useStyles()
  const { data, error, refetch } = useQuery({
    ...macroTextQuery(macro.id),
    enabled: macro.has_message_content
  })
  return (
    <>
      <View style={styles.head}>
        <IconButton
          header
          icon="chevron-left-rounded"
          label={t('globals.messages.back')}
          onPress={onBack}
        />
        <Text size="base" weight="semibold" accessibilityRole="header" style={styles.name}>
          {macro.name}
        </Text>
      </View>
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.details}>
        {macro.has_message_content ? (
          <Section title={t('command.replyPreview')}>
            {data !== undefined ? (
              <View style={styles.message}>
                <RichText html={data} />
              </View>
            ) : error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : (
              <Loading />
            )}
          </Section>
        ) : null}
        {macro.actions.length ? (
          <Section title={t('globals.terms.action', 2)}>
            {macro.actions.map((action) => {
              const { icon, text } = describeAction(action)
              return (
                <View key={action.type} style={styles.action}>
                  <View style={styles.actionIcon}>
                    <Icon name={icon} size={16} color="mutedForeground" />
                  </View>
                  <Text style={styles.name}>{text}</Text>
                </View>
              )
            })}
          </Section>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          block
          size="lg"
          label={t('actions.applyMacro')}
          disabled={macro.has_message_content && data === undefined}
          onPress={onUse}
        />
      </View>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.section}>
      <Text
        size="xs"
        weight="medium"
        color="mutedForeground"
        accessibilityRole="header"
        style={styles.sectionTitle}
      >
        {title}
      </Text>
      {children}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  search: { marginHorizontal: space(4), marginTop: space(2) },
  list: { padding: space(2) },
  empty: { paddingVertical: space(6) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 48,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  name: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(1) },
  details: { gap: space(5), paddingHorizontal: space(4), paddingVertical: space(2) },
  section: { gap: space(2) },
  sectionTitle: { textTransform: 'uppercase', letterSpacing: 0.6 },
  message: {
    padding: space(4),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.background
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: withAlpha(colors.muted, 0.3)
  },
  actionIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.background
  },
  footer: { paddingHorizontal: space(4), paddingTop: space(3) }
}))
