import { useState, type ReactElement, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue
} from 'react-native-reanimated'

import type { Availability } from '@/api/types/account'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Avatar, StatusDot } from '@/ui/Avatar'
import { Badge } from '@/ui/Badge'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ScrollView } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'

/** The size of the photo at the top of the page. */
export const PHOTO = 118

const BEFORE_PHOTO = space(8)
const BEFORE_NAME = space(3)
const NAME_LINE = 34
/** How far the page goes up until the name gets to the bar. */
const NAME_AT = BEFORE_PHOTO + PHOTO + BEFORE_NAME
/** The name reaches what is written in the bar after this much. */
const TO_TITLE = 20

interface Props {
  /** What the page is, in the bar until the name goes behind it. */
  title: string
  /** Opens the form of the contact. */
  onEdit?: () => void
  /** Icon buttons of the bar, after the one that edits. */
  actions?: (ReactElement | false | null | undefined)[]
  /** What is already known of the contact. */
  contact:
    | { first_name: string; last_name: string; avatar_url: string | null; enabled?: boolean }
    | undefined
  /** Under the name: the number or, without one, the e-mail. */
  address?: string | null
  /** Beside the name, such as the badge of who is not a person. */
  mark?: ReactNode
  /** In the place of the photo, when it is more than a photo. */
  photo?: ReactElement
  presence?: Availability
  /** The blocks under the name: see `CardAction`. */
  buttons?: ReactNode
  query: { error: unknown; isError: boolean; refetch: () => Promise<unknown> }
  /** What is read again when the page is pulled down. */
  refresh: () => Promise<unknown>
  /** Groups of rows. */
  children: ReactNode
}

/** ContactPage is the page of a contact as WhatsApp's: who they are, what can be done with them, and groups of rows. */
export function ContactPage({
  title,
  onEdit,
  actions = [],
  contact,
  address,
  mark,
  photo,
  presence,
  buttons,
  query: { error, isError, refetch },
  refresh,
  children
}: Props) {
  const styles = useStyles()
  const nameHeight = useSharedValue(NAME_LINE)
  /** How far the beginning of the name is past the end of the bar. */
  const past = useSharedValue(-NAME_AT)
  // The name goes away with its last line, and only then the one in the bar appears.
  const large = useAnimatedStyle(() => {
    const end = nameHeight.get()
    return { opacity: interpolate(past.get(), [end - NAME_LINE, end], [1, 0], 'clamp') }
  })
  const refreshControl = usePullToRefresh(refresh)
  const name = fullName(contact)
  const others = actions.filter(Boolean)
  const inBar = onEdit
    ? [
        <Pressable
          key="edit"
          onPress={onEdit}
          accessibilityRole="button"
          accessibilityLabel={t('contact.editContact')}
          style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
        >
          <Text size="base" weight="medium" maxFontSizeMultiplier={1.1}>
            {t('globals.messages.edit')}
          </Text>
        </Pressable>,
        ...others
      ]
    : others
  const retry = () => void refetch()
  return (
    <Screen
      header={
        <Header
          leave="back"
          title={
            <BarTitle
              title={title}
              name={name}
              nameHeight={nameHeight}
              past={past}
              end={(onEdit ? EDIT + (others.length ? BETWEEN : 0) : 0) + widthOf(others.length)}
            />
          }
          actions={inBar.length ? inBar : null}
        />
      }
    >
      {contact ? (
        <ScrollView refreshControl={refreshControl} contentContainerStyle={styles.page}>
          <View style={styles.head}>
            {photo ?? (
              <View>
                <Avatar name={name} uri={contact.avatar_url} size={PHOTO} />
                {presence ? <StatusDot status={presence} style={styles.presence} /> : null}
              </View>
            )}
            <Animated.View
              onLayout={({ nativeEvent }) => nameHeight.set(nativeEvent.layout.height)}
              style={[styles.name, large]}
            >
              <Text
                size="2xl"
                weight="bold"
                align="center"
                accessibilityRole="header"
                style={styles.shrink}
              >
                {name}
              </Text>
              {mark}
            </Animated.View>
            {address ? (
              <Text size="base" color="mutedForeground" align="center" selectable>
                {address}
              </Text>
            ) : null}
            {contact.enabled === false ? (
              <View style={styles.blocked}>
                <Badge
                  variant="destructive"
                  icon="remove-moderator-outline-rounded"
                  label={t('globals.terms.blocked')}
                />
              </View>
            ) : null}
            {buttons ? <View style={styles.buttons}>{buttons}</View> : null}
          </View>
          {isError ? <ErrorNote error={error} onRetry={retry} /> : null}
          {children}
        </ScrollView>
      ) : isError ? (
        <Centered>
          <ErrorState error={error} onRetry={retry} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

const BUTTON = 44
const BETWEEN = space(1.5)
const EDIT = 80
/** What so many icon buttons take of the bar. */
const widthOf = (count: number) => count * BUTTON + Math.max(0, count - 1) * BETWEEN

/** BarTitle says what the page is, and gives its place to the name once that is behind the bar. */
function BarTitle({
  title,
  name,
  nameHeight,
  past,
  end
}: {
  title: string
  name: string
  nameHeight: SharedValue<number>
  past: SharedValue<number>
  /** How wide the end of the bar is. */
  end: number
}) {
  const styles = useStyles()
  // Only the bar knows how far the page went.
  const { scrollY } = useArea()
  useAnimatedReaction(
    () => (scrollY?.get() ?? 0) - NAME_AT,
    (now) => past.set(now)
  )
  const page = useAnimatedStyle(() => ({
    opacity: name ? interpolate(past.get(), [0, TO_TITLE], [1, 0], 'clamp') : 1
  }))
  const small = useAnimatedStyle(() => {
    const shown = interpolate(past.get() - nameHeight.get(), [0, TO_TITLE / 2], [0, 1], 'clamp')
    return { opacity: shown, transform: [{ translateY: 6 * (1 - shown) }] }
  })
  // Only the one that is seen is read aloud.
  const [isNamed, setIsNamed] = useState(false)
  useAnimatedReaction(
    () => past.get() >= nameHeight.get(),
    (now, before) => {
      if (now !== before) runOnJS(setIsNamed)(now)
    }
  )
  // The end of the bar may be wider or narrower than its start, and the title is in the middle of the screen.
  const start = { flexBasis: Math.max(0, end - BUTTON) }
  const line = (text: string) => (
    <>
      <View style={[styles.margin, start]} />
      <Text
        size="base"
        weight="semibold"
        numberOfLines={1}
        accessibilityRole="header"
        style={styles.shrink}
      >
        {text}
      </Text>
      <View style={[styles.margin, { flexBasis: Math.max(0, BUTTON - end) }]} />
    </>
  )
  return (
    <View style={styles.bar} pointerEvents="none">
      <Animated.View style={[styles.line, page]} accessibilityElementsHidden={isNamed}>
        {line(title)}
      </Animated.View>
      <Animated.View style={[styles.line, small]} accessibilityElementsHidden={!isNamed}>
        {line(name)}
      </Animated.View>
    </View>
  )
}

const useStyles = createStyles(() => ({
  page: { gap: space(6), paddingHorizontal: space(4), paddingBottom: space(6) },
  head: { alignItems: 'center', paddingTop: BEFORE_PHOTO },
  // The web's larger dot, a little inside the photo.
  presence: { position: 'absolute', right: 11, bottom: 11, transform: [{ scale: 1.4 }] },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    marginTop: BEFORE_NAME,
    marginBottom: 2
  },
  blocked: { marginTop: space(2) },
  buttons: { flexDirection: 'row', alignSelf: 'stretch', gap: 9, paddingTop: space(6) },
  bar: { flex: 1 },
  edit: { width: EDIT, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
  line: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center' },
  // Gives its room away before the text loses any.
  margin: { flexGrow: 1, flexShrink: 1000 },
  shrink: { flexShrink: 1 }
}))
