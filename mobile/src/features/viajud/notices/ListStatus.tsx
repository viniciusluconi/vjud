import { useState } from 'react'
import { Pressable } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useToday } from '@/lib/clock'
import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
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
  const today = useToday()
  const list = lists[system]
  if (!list || !systemById(system)) return null
  const { access, warnings, ...status } = listStatus(list, nameOf(system), agent, today)
  return (
    <>
      <StatusLine {...status}>
        {access && agent.canManage ? (
          <Text size="xs" color="mutedForeground">
            {t('app.viajud.courtAccess')}
          </Text>
        ) : null}
      </StatusLine>
      {warnings.length ? <Warnings texts={warnings} /> : null}
    </>
  )
}

function Warnings({ texts }: { texts: string[] }) {
  const styles = useStyles()
  const [open, setOpen] = useState(false)
  return (
    <NoteBox tone="warning">
      <Pressable
        onPress={() => setOpen(!open)}
        hitSlop={14}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.fold}
      >
        <Text weight="medium" color="warningText">
          {t('viajud.count.warnings', { count: texts.length }, texts.length)}
        </Text>
        <Icon
          name={open ? 'expand-less-rounded' : 'expand-more-rounded'}
          size={18}
          color="warningText"
        />
      </Pressable>
      {open ? <TextList items={texts} /> : null}
    </NoteBox>
  )
}

const useStyles = createStyles(() => ({
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
    gap: space(2)
  }
}))
