import {
  cloneElement,
  useEffect,
  useImperativeHandle,
  type ComponentRef,
  type ReactElement,
  type Ref
} from 'react'
import {
  FlatList as NativeFlatList,
  SectionList as NativeSectionList,
  StyleSheet,
  type FlatListProps,
  type RefreshControlProps,
  type ScrollView as NativeScrollView,
  type ScrollViewProps,
  type SectionListProps,
  type StyleProp,
  type ViewStyle
} from 'react-native'
import {
  KeyboardAwareScrollView as NativeKeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps,
  type KeyboardAwareScrollViewRef
} from 'react-native-keyboard-controller'
import Animated, { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { space } from '@/theme'
import { Area, NOTHING, useArea } from './area'

// The main list of a screen: its content begins after the header and goes behind it, and behind the tabs. A list
// inside something else, such as a sheet, is React Native's own.

/** useRoom gives a list the room of the bars, beside its own. */
export function useRoom({
  contentContainerStyle,
  refreshControl
}: {
  contentContainerStyle?: StyleProp<ViewStyle>
  refreshControl?: ReactElement<RefreshControlProps>
}) {
  const { top, bottom } = useArea()
  const own = StyleSheet.flatten(contentContainerStyle) ?? {}
  const room = (side: 'paddingTop' | 'paddingBottom') =>
    Number(own[side] ?? own.paddingVertical ?? own.padding ?? 0)
  return {
    contentInsetAdjustmentBehavior: 'never',
    automaticallyAdjustsScrollIndicatorInsets: false,
    scrollIndicatorInsets: { top, bottom },
    contentContainerStyle: [
      contentContainerStyle,
      { paddingTop: top + room('paddingTop'), paddingBottom: bottom + room('paddingBottom') }
    ],
    refreshControl: refreshControl && cloneElement(refreshControl, { progressViewOffset: top })
  } satisfies ScrollViewProps
}

/** What drives a `ScrollView`: `useRef<ScrollHandle>(null)`. */
export type ScrollHandle = ComponentRef<typeof NativeScrollView>

type ScrollProps = ScrollViewProps & { ref?: Ref<ScrollHandle> }

/** Followed lets the header know how far its content went. */
export function Followed({ ref, ...props }: ScrollProps) {
  const { scrollY, onList } = useArea()
  const followed = useAnimatedRef<ComponentRef<typeof Animated.ScrollView>>()
  useScrollOffset(scrollY ? followed : null, scrollY)
  useEffect(() => onList?.(), [onList])
  // The next one begins at its top, and does not tell.
  useEffect(() => () => scrollY?.set(0), [scrollY])
  // Whoever drives the list has it as if it were React Native's own.
  useImperativeHandle(ref, () => followed.current as unknown as ScrollHandle)
  return (
    <Area value={NOTHING}>
      <Animated.ScrollView {...props} ref={followed} />
    </Area>
  )
}

export const ScrollView = (props: ScrollProps) => <Followed {...props} {...useRoom(props)} />

export const FlatList = <T,>(props: FlatListProps<T> & { ref?: Ref<NativeFlatList<T>> }) => (
  <NativeFlatList
    renderScrollComponent={(scroll) => <Followed {...scroll} />}
    {...props}
    {...useRoom(props)}
  />
)

export const SectionList = <T, S>(
  props: SectionListProps<T, S> & { ref?: Ref<NativeSectionList<T, S>> }
) => (
  <NativeSectionList
    renderScrollComponent={(scroll) => <Followed {...scroll} />}
    // They would stop at the top of the phone, behind the bar.
    stickySectionHeadersEnabled={false}
    {...props}
    {...useRoom(props)}
  />
)

/** KeyboardAwareScrollView is for forms: what is being written stays over the keyboard. */
export function KeyboardAwareScrollView(
  props: KeyboardAwareScrollViewProps & { ref?: Ref<KeyboardAwareScrollViewRef> }
) {
  const { footer, onList } = useArea()
  const { bottom } = useSafeAreaInsets()
  const room = useRoom(props)
  useEffect(() => onList?.(), [onList])
  return (
    <Area value={NOTHING}>
      <NativeKeyboardAwareScrollView
        {...props}
        {...room}
        // The bar at the end of the screen goes up with the keyboard.
        bottomOffset={(footer ? footer - bottom : 0) + (props.bottomOffset ?? space(4))}
      />
    </Area>
  )
}
