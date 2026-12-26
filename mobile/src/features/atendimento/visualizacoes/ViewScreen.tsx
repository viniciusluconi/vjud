import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { View as NativeView } from 'react-native'

import { tellFailure } from '@/api/failure'
import { queryClient } from '@/api/queries'
import type { View } from '@/api/types/atendimento'
import { FieldRow, RowInput } from '@/features/contatos/FieldRow'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Header, HeaderAction } from '@/ui/Header'
import type { InputHandle } from '@/ui/Input'
import { Group } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { Centered, EmptyState, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { useUnsaved } from '@/ui/useUnsaved'
import { chooseList } from '../lista/lists'
import { conversationKeys } from '../queries'
import { FilterBuilder } from './FilterBuilder'
import { isComplete, newTree, readFilters, writeFilters } from './filters'
import { ownViewsQuery, saveView } from './views'

/** ViewScreen creates a saved view, or changes one of the person's own when it has an id. */
export function ViewScreen() {
  const id = Number(useLocalSearchParams<{ id?: string }>().id) || undefined
  const query = useQuery({ ...ownViewsQuery, enabled: id !== undefined })
  if (id === undefined) return <ViewForm title={t('command.newView')} />
  const title = t('app.view.edit')
  const view = query.data?.find((item) => item.id === id)
  if (view) return <ViewForm title={title} view={view} />
  return (
    <Screen header={<Header leave="close" title={title} />}>
      <QueryView query={query}>
        {() => (
          <Centered>
            <EmptyState
              icon="visibility-off-outline-rounded"
              title={t('validation.notFoundView')}
            />
          </Centered>
        )}
      </QueryView>
    </Screen>
  )
}

const MIN_NAME = 2
const MAX_NAME = 140

function ViewForm({ title, view }: { title: string; view?: View }) {
  const styles = useStyles()
  const [start] = useState(() => ({
    name: view?.name ?? '',
    tree: view ? readFilters(view.filters) : newTree()
  }))
  const [name, setName] = useState(start.name)
  const [tree, setTree] = useState(start.tree)
  // Checked when it is sent; from then on each field is told right as it is corrected.
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const leave = useUnsaved(name !== start.name || tree !== start.tree)

  const nameField = useRef<InputHandle>(null)
  const conditions = tree.groups.flatMap((group) => group.conditions)
  const trimmed = name.trim()
  const nameError = !trimmed
    ? t('globals.messages.required', { name: t('globals.terms.name') })
    : trimmed.length < MIN_NAME || trimmed.length > MAX_NAME
      ? t('view.form.name.length')
      : undefined
  const filtersError = conditions.every(isComplete)
    ? undefined
    : conditions.every((condition) => !condition.field)
      ? t('view.form.filter.selectAtLeastOne')
      : t('app.filter.incomplete')
  const filtersNote = checked ? filtersError : undefined
  useAnnounce(filtersNote)

  const save = async () => {
    setChecked(true)
    if (nameError || filtersError) {
      haptics.error()
      // It may be out of sight.
      if (nameError) nameField.current?.focus()
      return
    }
    setSaving(true)
    const id = view?.id
    try {
      const saved = await saveView(id, { name: trimmed, filters: writeFilters(tree) })
      // The rows were chosen by the filters it had before.
      void queryClient.resetQueries({ queryKey: [...conversationKeys.lists, 'view', saved.id] })
      if (!id) chooseList({ kind: 'view', id: saved.id })
      toast.success(t('globals.messages.savedSuccessfully'))
      leave()
      router.back()
    } catch (error) {
      setSaving(false)
      tellFailure(error, ownViewsQuery.queryKey)
    }
  }

  return (
    <Screen
      header={
        <Header
          leave="close"
          title={title}
          main={
            <HeaderAction
              icon="check-rounded"
              label={t('globals.messages.save')}
              loading={saving}
              onPress={() => void save()}
            />
          }
        />
      }
    >
      <KeyboardAwareScrollView
        bottomOffset={space(6)}
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Group footer={t('view.form.description')}>
          <FieldRow
            label={t('globals.terms.name')}
            error={checked ? nameError : undefined}
            field={nameField}
          >
            <RowInput
              ref={nameField}
              value={name}
              onChangeText={setName}
              accessibilityLabel={t('globals.terms.name')}
              accessibilityHint={t('view.form.name.description')}
              autoFocus={!view}
              autoCapitalize="sentences"
              returnKeyType="done"
            />
          </FieldRow>
        </Group>
        <NativeView style={styles.filters}>
          <FilterBuilder tree={tree} onChange={setTree} checked={checked} />
          <Text
            size="xs"
            weight={filtersNote ? 'medium' : 'normal'}
            color={filtersNote ? 'destructive' : 'mutedForeground'}
            style={styles.note}
          >
            {filtersNote ?? t('view.form.filters.description')}
          </Text>
        </NativeView>
      </KeyboardAwareScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  page: {
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  filters: { gap: space(2) },
  note: { paddingHorizontal: space(5) }
}))
