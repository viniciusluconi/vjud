import { router, type Href } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { JunoMessage, JunoStep } from '@/api/types/juno'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, space, withAlpha } from '@/theme'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { SheetScroll } from '@/ui/SheetFrame'
import { Text } from '@/ui/Text'
import { stepRoute, toolSteps } from './messages'

const ICONS = new Map<string | undefined, IconName>([
  ['find_conversations', 'forum-outline-rounded'],
  ['read_conversation', 'forum-outline-rounded'],
  ['update_conversation', 'forum-outline-rounded'],
  ['search_messages', 'search-rounded'],
  ['find_contacts', 'person-search-outline-rounded'],
  ['list_files', 'folder-open-outline-rounded'],
  ['open_file', 'description-outline-rounded'],
  ['list_templates', 'description-outline-rounded'],
  ['search_articles', 'menu-book-outline-rounded'],
  ['send_message', 'send-outline-rounded'],
  ['send_template', 'send-outline-rounded'],
  ['write_note', 'edit-note-outline-rounded'],
  ['act_on_message', 'add-reaction-outline-rounded']
])

/** showDetails lists what Juno looked up and did for an answer, in order. A touch goes to where that can be seen. */
export async function showDetails(message: JunoMessage) {
  const route = await present<Href>((overlay) => <Details {...overlay} message={message} />)
  if (route) router.navigate(route)
}

function Details({
  visible,
  close,
  onClosed,
  message
}: OverlayProps<Href> & { message: JunoMessage }) {
  const styles = useStyles()
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('juno.details')}
    >
      <SheetScroll contentContainerStyle={styles.steps}>
        {toolSteps(message).map((step) => (
          <Step key={step.id} step={step} onOpen={close} />
        ))}
      </SheetScroll>
    </Sheet>
  )
}

function Step({ step, onOpen }: { step: JunoStep; onOpen: (route: Href) => void }) {
  const styles = useStyles()
  const { tool, label, detail, status } = step
  const route = stepRoute(step)
  const outcome =
    status === 'failed'
      ? t('juno.stepFailed')
      : status === 'declined'
        ? t('juno.stepDeclined')
        : undefined
  return (
    <Pressable
      onPress={() => route && onOpen(route)}
      disabled={!route}
      accessibilityRole={route ? 'button' : 'text'}
      accessibilityLabel={[label, detail, outcome].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
    >
      <View style={styles.circle}>
        <Icon
          name={ICONS.get(tool) ?? 'settings-outline-rounded'}
          size={20}
          color="mutedForeground"
        />
      </View>
      <View style={styles.texts}>
        <Text>{label}</Text>
        {detail ? (
          <Text size="xs" color="mutedForeground" numberOfLines={3}>
            {detail}
          </Text>
        ) : null}
        {outcome ? (
          <Text size="xs" color="destructive">
            {outcome}
          </Text>
        ) : null}
      </View>
      {route ? <Icon name="chevron-right-rounded" size={14} color="mutedForeground" /> : null}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  steps: { gap: space(1), paddingHorizontal: space(2), paddingTop: space(2) },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    minHeight: 64,
    paddingHorizontal: space(3),
    paddingVertical: space(2.5),
    borderRadius: 14,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: greyFill(colors) },
  circle: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: withAlpha(colors.foreground, 0.06)
  },
  texts: { flex: 1, minWidth: 0, gap: 1 }
}))
