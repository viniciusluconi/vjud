import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { useViajudAgent } from '../agent'
import { TextList } from '../components/case'
import { StatusLine } from '../components/StatusLine'
import { useCourts } from '../courts'
import { listStatus } from '../status'

/** ListStatus is how current the list of a court is. It says nothing until that is known. */
export function ListStatus({ system }: { system: string }) {
  const agent = useViajudAgent()
  const { lists, nameOf, systemById } = useCourts()
  const list = lists[system]
  if (!list || !systemById(system)) return null
  const { access, warnings, ...status } = listStatus(list, nameOf(system), agent)
  return (
    <StatusLine {...status}>
      {access && agent.canManage ? (
        <Text color="mutedForeground">{t('app.viajud.courtAccess')}</Text>
      ) : null}
      {warnings.length ? <Warnings texts={warnings} /> : null}
    </StatusLine>
  )
}

function Warnings({ texts }: { texts: string[] }) {
  const styles = useStyles()
  const [open, setOpen] = useState(false)
  return (
    <View style={styles.warnings}>
      <Pressable
        onPress={() => setOpen(!open)}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.fold}
      >
        <Icon name="warning-outline-rounded" size={16} color="warning600" />
        <Text color="warning600">
          {t('viajud.count.warnings', { count: texts.length }, texts.length)}
        </Text>
        <Icon
          name={open ? 'expand-more-rounded' : 'chevron-right-rounded'}
          size={16}
          color="warning600"
        />
      </Pressable>
      {open ? <TextList items={texts} /> : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  warnings: { width: '100%', gap: space(1) },
  fold: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space(1) }
}))
