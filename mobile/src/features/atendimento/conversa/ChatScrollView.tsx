import type { ComponentProps } from 'react'
import { KeyboardChatScrollView } from 'react-native-keyboard-controller'

type Props = Omit<ComponentProps<typeof KeyboardChatScrollView>, 'inverted'>

/**
 * ChatScrollView is what scrolls the thread. The keyboard pushes its content up, and it goes down with the
 * finger, without the list being laid out again at each step.
 */
export const ChatScrollView = (props: Props) => (
  <KeyboardChatScrollView
    {...props}
    inverted
    // The top of an inverted list is its end: a touch on the clock would go down to it.
    scrollsToTop={false}
    automaticallyAdjustContentInsets={false}
    automaticallyAdjustsScrollIndicatorInsets={false}
    contentInsetAdjustmentBehavior="never"
  />
)
