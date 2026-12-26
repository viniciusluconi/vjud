import { router } from 'expo-router'
import { Pressable } from 'react-native'
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { MARGIN, createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Glass } from '@/ui/Glass'
import { JunoIcon } from '../atendimento/detalhes/juno/JunoIcon'

const SIZE = 56

/** What a list leaves free at its end, so that nothing stays under the button. */
export const ASK_ROOM = SIZE + space(6)

/** AskButton floats over the lists, right above the tabs, and opens the conversation with Juno. */
export function AskButton() {
  const styles = useStyles()
  const { bottom } = useArea()
  return (
    <Animated.View
      entering={ZoomIn.duration(200)}
      exiting={ZoomOut.duration(150)}
      style={[styles.place, { bottom: bottom + space(3) }]}
    >
      <Pressable
        onPress={() => {
          haptics.light()
          router.navigate(routes.junoChat())
        }}
        accessibilityRole="button"
        accessibilityLabel={t('juno.ask')}
      >
        <Glass interactive style={styles.button}>
          <JunoIcon size={32} />
        </Glass>
      </Pressable>
    </Animated.View>
  )
}

const useStyles = createStyles(() => ({
  place: { position: 'absolute', right: MARGIN },
  button: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }
}))
