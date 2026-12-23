import type { ReactNode } from 'react'
import { View } from 'react-native'
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller'

import { createStyles, space } from '@/theme'
import { useSheetEnd } from '@/ui/SheetFrame'

/** What the bar takes at the end of the page, with the room around it. */
const BAR = 60

/**
 * SheetPage is a page of a tall sheet, with something that floats over its end. The iPhone does not move a sheet that
 * is already at the top: that goes up with the keyboard, and what is being written stays over both.
 */
export function SheetPage({ bar, children }: { bar?: ReactNode; children: ReactNode }) {
  const styles = useStyles()
  const end = useSheetEnd()
  return (
    // It goes on to the edge of the iPhone, through the room a sheet leaves at its end.
    <View style={[styles.page, { marginBottom: -end }]}>
      <KeyboardAwareScrollView
        style={styles.page}
        contentContainerStyle={[styles.content, { paddingBottom: end + (bar ? BAR : 0) }]}
        bottomOffset={(bar ? BAR : 0) + space(4)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {children}
      </KeyboardAwareScrollView>
      {bar ? (
        <KeyboardStickyView
          offset={{ opened: end - space(2) }}
          style={[styles.bar, { bottom: end }]}
          pointerEvents="box-none"
        >
          {bar}
        </KeyboardStickyView>
      ) : null}
    </View>
  )
}

/** useGrouped is what goes behind a sheet with blocks of rows, as in a screen that has them. */
export const useGrouped = () => useStyles().grouped

const useStyles = createStyles((colors, { scheme }) => ({
  grouped: { backgroundColor: scheme === 'dark' ? colors.background : colors.muted },
  page: { flex: 1 },
  content: { flexGrow: 1 },
  bar: { position: 'absolute', left: space(4), right: space(4) }
}))
