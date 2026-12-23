import { createContext, use, type ReactNode } from 'react'
import {
  FlatList,
  ScrollView,
  StyleSheet,
  View,
  type FlatListProps,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle
} from 'react-native'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { IconButton } from './Button'
import { OnGlass } from './Glass'
import { Text } from './Text'

const End = createContext(0)

/** useSheetEnd is what a sheet leaves free at its end, for what goes behind it. */
export const useSheetEnd = () => use(End)

/** useUntilEnd takes a list to the end of its sheet, or it would be cut in a straight line before it. */
function useUntilEnd({
  style,
  contentContainerStyle
}: Pick<ScrollViewProps, 'style' | 'contentContainerStyle'>) {
  const end = useSheetEnd()
  const { paddingBottom, paddingVertical, padding } =
    StyleSheet.flatten(contentContainerStyle) ?? {}
  const own = Number(paddingBottom ?? paddingVertical ?? padding ?? 0)
  return {
    style: [style, { marginBottom: -end }],
    contentContainerStyle: [contentContainerStyle, { paddingBottom: own + end }]
  }
}

/** SheetScroll is the ScrollView of a sheet. */
export const SheetScroll = (props: ScrollViewProps) => (
  <ScrollView alwaysBounceVertical={false} {...props} {...useUntilEnd(props)} />
)

/** SheetList is the FlatList of a sheet. */
export const SheetList = <T,>(props: FlatListProps<T>) => (
  <FlatList alwaysBounceVertical={false} {...props} {...useUntilEnd(props)} />
)

export interface SheetProps {
  visible: boolean
  onRequestClose: () => void
  /** Called once it has left the screen. */
  onClosed: () => void
  /** Text, or something drawn in its place, such as a choice. */
  title?: ReactNode
  description?: string
  /** In the place of the button that closes, such as one that goes back. An icon button, with `header`. */
  leading?: ReactNode
  /** Beside the title, at the end: the main thing to do. */
  action?: ReactNode
  children: ReactNode
  /** Always as tall as it can be, for lists with a search field. */
  tall?: boolean
  /** Something is on its way: it does not close, not even pulled down. */
  locked?: boolean
  style?: StyleProp<ViewStyle>
}

/** SheetFrame is what every sheet has: the button that closes it, the title and the content. */
export function SheetFrame({
  onRequestClose,
  title,
  description,
  leading,
  action,
  children,
  tall,
  locked,
  bottom,
  style
}: Omit<SheetProps, 'visible' | 'onClosed'> & { bottom: number }) {
  const styles = useStyles()
  return (
    <OnGlass value>
      <View
        style={[styles.frame, tall && styles.fill, style]}
        accessibilityViewIsModal
        onAccessibilityEscape={() => {
          if (!locked) onRequestClose()
        }}
      >
        <View style={styles.top}>
          <View style={styles.side}>
            {leading ?? (
              <IconButton
                header
                variant="secondary"
                icon="close-rounded"
                label={t('globals.messages.close')}
                disabled={locked}
                onPress={onRequestClose}
              />
            )}
          </View>
          {title && typeof title !== 'string' ? (
            <View style={styles.title}>{title}</View>
          ) : (
            <Text
              size="base"
              weight="semibold"
              align="center"
              accessibilityRole="header"
              style={styles.title}
            >
              {title}
            </Text>
          )}
          <View style={[styles.side, styles.end]}>{action}</View>
        </View>
        {description ? (
          <Text color="mutedForeground" align="center" style={styles.description}>
            {description}
          </Text>
        ) : null}
        <View
          testID="folha"
          style={[styles.content, tall && styles.fill, { paddingBottom: bottom }]}
        >
          <End value={bottom}>{children}</End>
        </View>
      </View>
    </OnGlass>
  )
}

const useStyles = createStyles(() => ({
  frame: { flexShrink: 1 },
  fill: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingTop: space(4),
    paddingHorizontal: space(4),
    paddingBottom: space(2.5)
  },
  side: { flexGrow: 1, flexBasis: 0, minWidth: 44, alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  title: { flexShrink: 1 },
  description: { paddingHorizontal: space(6), paddingBottom: space(2) },
  content: { flexShrink: 1 }
}))
