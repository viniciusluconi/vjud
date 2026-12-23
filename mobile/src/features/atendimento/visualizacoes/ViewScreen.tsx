import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { tellFailure } from '@/api/failure'
import { queryClient } from '@/api/queries'
import type { View } from '@/api/types/atendimento'
import { useUnsaved } from '@/ui/useUnsaved'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Field, Input, type InputHandle } from '@/ui/Input'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { chooseList } from '../lista/lists'
import { conversationKeys } from '../queries'
import { FilterBuilder } from './FilterBuilder'
import { isComplete, newTree, readFilters, writeFilters } from './filters'
import { ownViewsQuery, saveView } from './views'

/** ViewScreen creates a saved view, or changes one of the person's own when it has an id. */
export function ViewScreen() {
  const id = Number(useLocalSearchParams<{ id?: string }>().id) || undefined
  const query = useQuery({ ...ownViewsQuery, enabled: id !== undefined })
  return (
    <Screen
      header={
        <Header
          leave="close"
          title={`${t(id ? 'globals.messages.edit' : 'globals.messages.create')} ${t('globals.terms.view')}`}
        />
      }
    >
      {id === undefined ? (
        <ViewForm />
      ) : (
        <QueryView query={query}>
          {(views) => {
            const view = views.find((item) => item.id === id)
            return view ? (
              <ViewForm view={view} />
            ) : (
              <Centered>
                <EmptyState
                  icon="visibility-off-outline-rounded"
                  title={t('validation.notFoundView')}
                />
              </Centered>
            )
          }}
        </QueryView>
      )}
    </Screen>
  )
}

const MIN_NAME = 2
const MAX_NAME = 140

function ViewForm({ view }: { view?: View }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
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
    <KeyboardAwareScrollView
      bottomOffset={space(6)}
      contentContainerStyle={[styles.form, { paddingBottom: Math.max(insets.bottom, space(6)) }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <Text color="mutedForeground">{t('view.form.description')}</Text>
      <Field
        label={t('globals.terms.name')}
        hint={t('view.form.name.description')}
        error={checked ? nameError : undefined}
      >
        <Input
          ref={nameField}
          value={name}
          onChangeText={setName}
          invalid={checked && Boolean(nameError)}
          autoFocus={!view}
          autoCapitalize="sentences"
          returnKeyType="done"
        />
      </Field>
      <Field
        label={t('globals.terms.filter', 2)}
        hint={t('view.form.filters.description')}
        error={checked ? filtersError : undefined}
      >
        <FilterBuilder tree={tree} onChange={setTree} checked={checked} />
      </Field>
      <Button
        block
        label={t('globals.messages.save')}
        loading={saving}
        onPress={() => void save()}
      />
    </KeyboardAwareScrollView>
  )
}

const useStyles = createStyles(() => ({ form: { padding: space(4), gap: space(5) } }))
