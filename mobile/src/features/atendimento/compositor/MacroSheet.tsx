import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import type { MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useDebounced } from '@/lib/useDebounced'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { RichText } from '@/ui/RichText'
import { Group, Row } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { describeAction, macrosQuery, macroTextQuery, type MacroView } from './macros'
import { SheetPage, useGrouped } from './SheetPage'

const WAIT = 300

/** chooseMacro lists the macros for what is being written, and shows one before it is used. */
export const chooseMacro = (view: MacroView) =>
  present<MacroCompact>((overlay) => <MacroSheet {...overlay} view={view} />)

function MacroSheet({
  visible,
  close,
  onClosed,
  view
}: OverlayProps<MacroCompact> & { view: MacroView }) {
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState<MacroCompact>()
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={shown ? shown.name : t('actions.applyMacro')}
      leading={
        shown ? (
          <IconButton
            header
            variant="secondary"
            icon="chevron-left-rounded"
            label={t('globals.messages.back')}
            onPress={() => setShown(undefined)}
          />
        ) : undefined
      }
      tall
      style={useGrouped()}
    >
      {shown ? (
        <Details macro={shown} onUse={() => close(shown)} />
      ) : (
        <List view={view} search={search} onSearch={setSearch} onChoose={setShown} />
      )}
    </Sheet>
  )
}

function List({
  view,
  search,
  onSearch,
  onChoose
}: {
  view: MacroView
  search: string
  onSearch: (text: string) => void
  onChoose: (macro: MacroCompact) => void
}) {
  const styles = useStyles()
  const term = useDebounced(search.trim(), WAIT)
  const { data, error, isFetching, refetch } = useQuery({
    ...macrosQuery(view, term),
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
        <SheetPage>
          {data.macros.length ? (
            <Group style={styles.page}>
              {data.macros.map((macro) => (
                <Row chevron key={macro.id} title={macro.name} onPress={() => onChoose(macro)} />
              ))}
            </Group>
          ) : (
            <Text color="mutedForeground" align="center" style={styles.empty}>
              {t('globals.messages.noResultsFound')}
            </Text>
          )}
        </SheetPage>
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
function Details({ macro, onUse }: { macro: MacroCompact; onUse: () => void }) {
  const styles = useStyles()
  const { data, error, refetch } = useQuery({
    ...macroTextQuery(macro.id),
    enabled: macro.has_message_content
  })
  return (
    <SheetPage
      bar={
        <Button
          block
          size="lg"
          label={t('actions.applyMacro')}
          disabled={macro.has_message_content && data === undefined}
          onPress={onUse}
        />
      }
    >
      <View style={styles.page}>
        {macro.has_message_content ? (
          <Group title={t('command.replyPreview')}>
            {data !== undefined ? (
              <View style={styles.message}>
                <RichText html={data} />
              </View>
            ) : error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : (
              <Loading />
            )}
          </Group>
        ) : null}
        {macro.actions.length ? (
          <Group icons title={t('globals.terms.action', 2)}>
            {macro.actions.map((action) => {
              const { icon, text } = describeAction(action)
              return <Row key={action.type} icon={icon} title={text} />
            })}
          </Group>
        ) : null}
      </View>
    </SheetPage>
  )
}

const useStyles = createStyles(() => ({
  search: { marginHorizontal: space(4), marginBottom: space(2) },
  page: { gap: space(6), paddingHorizontal: space(4), paddingVertical: space(2) },
  empty: { paddingVertical: space(6) },
  message: { padding: space(4) }
}))
