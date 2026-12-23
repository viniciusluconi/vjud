import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import type { CaseAlert } from './page'
import { Paragraph, Strong } from './text'

/** CaseAlerts are the notices about the whole case, over its tabs. */
export function CaseAlerts({ alerts }: { alerts: CaseAlert[] }) {
  const styles = useStyles()
  if (!alerts.length) return null
  return (
    <View style={styles.alerts}>
      {alerts.map(({ key, tone, title, text }) => (
        <NoteBox key={key} tone={tone}>
          <Paragraph>
            {title ? <Strong>{title} </Strong> : null}
            {text}
          </Paragraph>
        </NoteBox>
      ))}
    </View>
  )
}

const useStyles = createStyles(() => ({ alerts: { gap: space(2) } }))
