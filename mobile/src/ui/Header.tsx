import { useRouter } from 'expo-router'
import { use, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle
} from 'react-native-reanimated'

import { t } from '@/i18n'
import { MARGIN, createStyles, space } from '@/theme'
import { EdgeEffect } from '../../modules/visualizador'
import { Lists, useArea } from './area'
import { IconButton } from './Button'
import { Glass, hasGlass } from './Glass'
import { InSheet, useSize, useTopInset } from './Screen'
import { Text } from './Text'
import { ThreadFade } from './ThreadFade'

interface HeaderProps {
  /** Text, or something drawn in its place, such as a conversation's name and photo. */
  title: ReactNode
  /**
   * How it leaves: `back` for a pushed screen, `close` for one presented over the others, and nothing for
   * the first screen of a tab, whose title is large and goes up with the content.
   */
  leave?: 'back' | 'close'
  /** In the place of the button that leaves. An icon button, with `header`. */
  leading?: ReactNode
  /** Icon buttons, with `header`. They share one piece of glass. */
  actions?: ReactNode
  /** The main thing to do in the screen, apart from the others: see `HeaderAction`. */
  main?: ReactNode
  /** What stays under the bar while the content scrolls. */
  children?: ReactNode
  /** Over a conversation: only the pieces of the bar are seen, and the messages fade under them. */
  overThread?: boolean
}

const LARGE = 52
/** Where the large title ends of fading, and the small one takes its place. */
const GONE = LARGE - space(3)

/** Header is the iPhone's bar: buttons of glass over the content, which fades as it goes behind them. */
export function Header({
  title,
  leave,
  leading,
  actions,
  main,
  children,
  overThread
}: HeaderProps) {
  const styles = useStyles()
  const { scrollY } = useArea()
  const lists = use(Lists)
  const inSheet = use(InSheet)
  const top = useTopInset()
  const router = useRouter()
  const start = useSize()
  const end = useSize()
  const isText = typeof title === 'string'
  const isLarge = isText && !leave

  // It goes up with the content, and gives its place to the small one when it is behind the buttons. Pulled down to
  // refresh, it stays: the mark that turns is under it.
  const large = useAnimatedStyle(() => {
    const y = Math.max(0, scrollY?.get() ?? 0)
    return {
      opacity: interpolate(y, [LARGE / 2, GONE], [1, 0], 'clamp'),
      transform: [{ translateY: -y }]
    }
  })
  const small = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY?.get() ?? 0, [GONE, LARGE], [0, 1], 'clamp')
  }))
  const below = useAnimatedStyle(() => ({
    transform: [{ translateY: isLarge ? -Math.min(Math.max(0, scrollY?.get() ?? 0), LARGE) : 0 }]
  }))
  // Only the one on the screen is read aloud.
  const [scrolled, setScrolled] = useState(false)
  useAnimatedReaction(
    () => isLarge && (scrollY?.get() ?? 0) >= GONE,
    (now, before) => {
      if (now !== before) runOnJS(setScrolled)(now)
    }
  )
  const behind = [StyleSheet.absoluteFill, isLarge && { bottom: LARGE }]

  return (
    <View style={{ paddingTop: inSheet ? space(4) : top }} pointerEvents="box-none">
      {overThread ? (
        <ThreadFade edge="top" />
      ) : hasGlass ? (
        <EdgeEffect list={lists} style={behind} />
      ) : (
        <Animated.View style={[behind, styles.painted, isLarge && small]} />
      )}
      <View style={[styles.bar, isLarge && styles.first]} pointerEvents="box-none">
        <View style={[isText && styles.side, { minWidth: start.width }]} pointerEvents="box-none">
          <View {...start.view} style={styles.buttons} pointerEvents="box-none">
            {leading || leave ? (
              <Glass interactive style={styles.group}>
                {leading ?? (
                  <IconButton
                    header
                    icon={leave === 'back' ? 'chevron-left-rounded' : 'close-rounded'}
                    label={
                      leave === 'back' ? t('globals.messages.back') : t('globals.messages.close')
                    }
                    onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                  />
                )}
              </Glass>
            ) : null}
          </View>
        </View>
        {isText ? (
          <Animated.View
            style={[styles.title, isLarge && small]}
            pointerEvents="none"
            accessibilityElementsHidden={isLarge && !scrolled}
          >
            <Text
              size="base"
              weight="semibold"
              align="center"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              accessibilityRole="header"
            >
              {title}
            </Text>
          </Animated.View>
        ) : (
          <View style={styles.drawn} pointerEvents="box-none">
            {title}
          </View>
        )}
        <View
          style={[isText && styles.side, styles.end, { minWidth: end.width }]}
          pointerEvents="box-none"
        >
          <View {...end.view} style={styles.buttons} pointerEvents="box-none">
            {actions ? (
              <Glass interactive style={styles.group}>
                {actions}
              </Glass>
            ) : null}
            {main}
          </View>
        </View>
      </View>
      {isLarge ? (
        <Animated.View
          style={[styles.large, large]}
          pointerEvents="none"
          accessibilityElementsHidden={scrolled}
        >
          <Text
            size="3xl"
            weight="bold"
            numberOfLines={1}
            // Its row has only this much room.
            maxFontSizeMultiplier={1.2}
            accessibilityRole="header"
          >
            {title}
          </Text>
        </Animated.View>
      ) : null}
      {children ? <Animated.View style={below}>{children}</Animated.View> : null}
    </View>
  )
}

/** HeaderAction is the main thing to do in a screen, as WhatsApp's "+": the glass is the darkest of the bar. */
export function HeaderAction(props: Pick<Parameters<typeof IconButton>[0], ActionProps>) {
  const styles = useStyles()
  const inactive = props.disabled || props.loading
  return (
    <Glass interactive={!inactive} tint={inactive ? undefined : 'inverse'} style={styles.group}>
      <IconButton header color={inactive ? 'mutedForeground' : 'inverseForeground'} {...props} />
    </Glass>
  )
}

type ActionProps = 'icon' | 'label' | 'disabled' | 'loading' | 'onPress' | 'testID'

const useStyles = createStyles((colors) => ({
  painted: {
    backgroundColor: colors.card,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border
  },
  bar: {
    flexDirection: 'row',
    minHeight: 44,
    marginBottom: space(2.5),
    paddingHorizontal: space(4),
    gap: space(2)
  },
  first: { paddingHorizontal: MARGIN },
  // The same room at both ends, so the title is in the middle; one too long takes what is left between them.
  side: { flexGrow: 1, flexShrink: 0, flexBasis: 0, alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  buttons: { flexDirection: 'row', gap: space(3) },
  group: { flexDirection: 'row', gap: space(1.5), minHeight: 44 },
  title: { flexShrink: 1, minWidth: 0, justifyContent: 'center' },
  drawn: { flex: 1, minWidth: 0 },
  large: { height: LARGE, justifyContent: 'center', paddingHorizontal: MARGIN }
}))
