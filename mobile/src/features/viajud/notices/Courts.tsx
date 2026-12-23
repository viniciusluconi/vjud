import { useNavigation } from 'expo-router'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Tabs } from '@/ui/controls'
import { ChipRow } from '../components/ChipRow'
import { useCourts } from '../courts'

/** How many names of courts fit in the iPhone's segmented control. */
const SEGMENTS = 2

/** Courts is every court with an access, with how many cases each has. It stays under the title of the list. */
export function Courts({ system }: { system: string }) {
  const styles = useStyles()
  const navigation = useNavigation()
  const { activeDesks, labelOf, totalOf, lists } = useCourts()
  const choice = {
    items: activeDesks.map(({ id }) => ({
      value: id,
      label: labelOf(id),
      // Before the first answer there is no number to show, not even zero.
      count: lists[id] && totalOf(id)
    })),
    value: system,
    onChange: (tribunal: string) => navigation.setParams({ tribunal } as never)
  }
  return (
    <View style={styles.courts}>
      {activeDesks.length > SEGMENTS ? (
        <ChipRow quiet {...choice} />
      ) : (
        <Tabs fill {...choice} style={styles.segments} />
      )}
    </View>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  courts: { paddingHorizontal: space(4), paddingTop: space(1), paddingBottom: space(2.5) },
  // The list goes under it.
  segments: {
    borderRadius: 999,
    backgroundColor: scheme === 'dark' ? colors.background : colors.muted
  }
}))
