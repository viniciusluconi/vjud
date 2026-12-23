import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Pressable, ScrollView, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { MenuRow, showMenu } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { SectionLabel } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { askToDeleteView } from '../visualizacoes/deleteView'
import { ownViewsQuery, sharedViewsQuery } from '../visualizacoes/views'
import {
  chooseList,
  inboxLists,
  isSameList,
  openList,
  teamLists,
  useListChoice,
  type ListOption,
  type ListRef
} from './lists'

/** ListTitle says which list is on the screen and opens the choice of another. */
export function ListTitle({ list }: { list: ListRef }) {
  const styles = useStyles()
  const name = useListName(list)
  return (
    <Pressable
      onPress={() => void openChoice()}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={t('app.list.choose')}
      style={({ pressed }) => [styles.title, pressed && styles.pressed]}
    >
      <Text size="xl" weight="bold" numberOfLines={1} style={styles.name}>
        {name}
      </Text>
      <Icon name="expand-more-rounded" size={24} color="mutedForeground" />
    </Pressable>
  )
}

/** useViews gives the saved views the person may open. */
function useViews() {
  const canRead = useCan('conversations:read')
  const canManage = useCan('view:manage')
  const own = useQuery({ ...ownViewsQuery, enabled: canRead && canManage })
  const shared = useQuery({ ...sharedViewsQuery, enabled: canRead })
  return { canManage: canRead && canManage, own, shared }
}

function useListName(list: ListRef): string {
  const agent = useAgent()
  const { own, shared } = useViews()
  // The list with everything has the name the web gives to its only list.
  if (list.kind === 'all') return t('globals.terms.conversation', 2)
  if (list.kind === 'view') {
    const view = [...(own.data ?? []), ...(shared.data ?? [])].find(({ id }) => id === list.id)
    return view?.name ?? t('globals.terms.view')
  }
  const options = [...inboxLists(agent), ...teamLists(agent)]
  return options.find((option) => isSameList(option.list, list))?.name ?? ''
}

type Choice = { open: ListRef } | { edit: number | undefined }

async function openChoice() {
  const choice = await present<Choice>((overlay) => <ListSheet {...overlay} />)
  if (!choice) return
  if ('open' in choice) chooseList(choice.open)
  else router.navigate(routes.view(choice.edit))
}

function ListSheet({ visible, close, onClosed }: OverlayProps<Choice>) {
  const styles = useStyles()
  const agent = useAgent()
  const { canManage, own, shared } = useViews()
  const teams = teamLists(agent)
  const open = openList(agent, useListChoice())

  const row = ({ list, name, icon, emoji }: ListOption) => (
    <MenuRow
      key={`${list.kind}${list.id ?? ''}`}
      label={name}
      icon={emoji ? undefined : icon}
      leading={emoji ? <Text style={styles.emoji}>{emoji}</Text> : undefined}
      checked={open ? isSameList(list, open.list) : false}
      onPress={() => close({ open: list })}
    />
  )
  const viewRow = ({ id, name }: { id: number; name: string }) =>
    row({ list: { kind: 'view', id }, name, icon: 'visibility-outline-rounded' })

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('globals.terms.conversation', 2)}
    >
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.lists}>
        {inboxLists(agent).map(row)}

        {teams.length ? (
          <SectionLabel style={styles.section}>{t('globals.terms.team', 2)}</SectionLabel>
        ) : null}
        {teams.map(row)}

        {canManage ? (
          <>
            <SectionLabel style={styles.section}>{t('globals.terms.view', 2)}</SectionLabel>
            {own.data?.map((view) => (
              <View key={view.id} style={styles.own}>
                <View style={styles.fill}>{viewRow(view)}</View>
                <IconButton
                  icon="more-vert-outline-rounded"
                  label={`${t('globals.messages.moreActions')}: ${view.name}`}
                  color="mutedForeground"
                  onPress={() =>
                    void showMenu({
                      title: view.name,
                      items: [
                        {
                          label: t('globals.messages.edit'),
                          icon: 'edit-outline-rounded',
                          onPress: () => close({ edit: view.id })
                        },
                        {
                          label: t('globals.messages.delete'),
                          icon: 'delete-outline-rounded',
                          destructive: true,
                          onPress: () => void askToDeleteView(view.id)
                        }
                      ]
                    })
                  }
                />
              </View>
            ))}
            {failed(own) ? <ViewsError query={own} /> : null}
            <MenuRow
              label={t('command.newView')}
              icon="add-rounded"
              onPress={() => close({ edit: undefined })}
            />
          </>
        ) : null}

        {shared.data?.length || failed(shared) ? (
          <SectionLabel style={styles.section}>{t('globals.terms.sharedView', 2)}</SectionLabel>
        ) : null}
        {shared.data?.map(viewRow)}
        {failed(shared) ? <ViewsError query={shared} /> : null}
      </ScrollView>
    </Sheet>
  )
}

/** failed tells that a list was never read. One that was is still shown when an update fails. */
const failed = ({ isError, data }: UseQueryResult) => isError && !data

function ViewsError({ query: { error, refetch } }: { query: UseQueryResult }) {
  const styles = useStyles()
  return (
    <View style={styles.note}>
      <ErrorNote error={error} onRetry={() => void refetch()} />
    </View>
  )
}

const useStyles = createStyles(() => ({
  title: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  name: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  lists: { paddingHorizontal: space(2), paddingTop: space(2) },
  section: { paddingHorizontal: space(3) },
  emoji: { width: 20, textAlign: 'center' },
  own: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  note: { padding: space(3) }
}))
