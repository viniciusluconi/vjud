import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FlatList } from 'react-native'

import type { MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useDebounced } from '@/lib/useDebounced'
import { createStyles, space } from '@/theme'
import { SearchField } from '@/ui/Input'
import { MenuRow } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { EmptyState, QueryView } from '@/ui/states'
import { describeAction } from '../compositor/macros'
import { startingMacrosQuery } from './macros'

/** chooseStartingMacro lists the macros for a new conversation. Undefined when the person closes the list. */
export const chooseStartingMacro = () =>
  present<MacroCompact>((overlay) => <MacroSheet {...overlay} />)

function MacroSheet({ visible, close, onClosed }: OverlayProps<MacroCompact>) {
  const styles = useStyles()
  const [text, setText] = useState('')
  const query = useQuery({
    ...startingMacrosQuery(useDebounced(text.trim())),
    placeholderData: keepPreviousData
  })
  return (
    <Sheet
      tall
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('actions.applyMacro')}
    >
      <SearchField
        value={text}
        onChangeText={setText}
        placeholder={t('app.newConversation.searchMacros')}
        loading={query.isFetching}
        style={styles.search}
      />
      <QueryView query={query}>
        {(macros) => (
          <FlatList
            data={macros}
            keyExtractor={(macro) => String(macro.id)}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            renderItem={({ item }) => (
              <MenuRow
                label={item.name}
                hint={item.actions.map((action) => describeAction(action).text).join(' · ')}
                onPress={() => close(item)}
              />
            )}
            ListEmptyComponent={
              <EmptyState
                icon="bolt-outline-rounded"
                title={t('globals.messages.noResultsFound')}
              />
            }
          />
        )}
      </QueryView>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  search: { marginHorizontal: space(4), marginTop: space(2) },
  list: { flexGrow: 1, paddingHorizontal: space(2), paddingVertical: space(2) }
}))
