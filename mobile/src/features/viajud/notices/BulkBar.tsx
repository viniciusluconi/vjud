import { useState } from 'react'
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated'

import type { ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useTabsPlace } from '@/navigation/tabs'
import { canFilePetition, isEproc, isSelectable } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Button, IconButton } from '@/ui/Button'
import { Glass, OnGlass } from '@/ui/Glass'
import { showMenu } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { ACTION_ICONS } from '../actions'
import { useViajudAgent } from '../agent'
import { runBulk, type BulkAction } from './bulk'
import { clearSelection, select } from './desk'

/** Its height while everything fits in one line. */
const HEIGHT = 52
/** Between it and the end of the list. */
const GAP = space(2)

/** BulkBar takes the place of the tabs, over the end of the list, with what can be done with the selected cases. */
export function BulkBar({
  items,
  shown,
  onRoom
}: {
  /** The selected cases, also the ones a filter hides. */
  items: ViajudCase[]
  /** The cases on the list now. */
  shown: ViajudCase[]
  /** Tells how much of the end of the list is under it. */
  onRoom: (room: number) => void
}) {
  const styles = useStyles()
  const { bottom } = useArea()
  useTabsPlace(true)
  const { canWrite, canFile, userId } = useViajudAgent()
  const [busy, setBusy] = useState<BulkAction | null>(null)

  const run = async (action: BulkAction) => {
    if (busy) return
    setBusy(action)
    try {
      await runBulk(action, items, userId)
    } finally {
      setBusy(null)
    }
  }
  const option = (action: BulkAction, label: string) => ({
    label,
    icon: ACTION_ICONS[action],
    onPress: () => void run(action)
  })

  const withFiles = items.filter((item) => item.arquivos?.length).length
  const free = shown.filter((item) => isSelectable(item, userId)).map(({ id }) => id)
  const selected = new Set(items.map(({ id }) => id))
  const options = [
    canFile &&
      items.some((item) => canFilePetition(item, userId)) &&
      option(
        'protocolar',
        t(isEproc(items[0]!.sistema) ? 'viajud.bulk.fileEproc' : 'viajud.bulk.fileProjudi')
      ),
    canWrite && option('coletar', t('viajud.action.fetchOnly')),
    canWrite &&
      items.some((item) => item.tem_coleta) &&
      option('analisar', t('viajud.bulk.analyse')),
    withFiles > 0 && option('zip', t('viajud.bulk.zip', { count: withFiles })),
    canWrite &&
      items.some((item) => !item.bloqueado_por) &&
      option('reservar', t('viajud.action.reserve')),
    canWrite &&
      items.some((item) => item.bloqueado_por === userId) &&
      option('liberar', t('viajud.bulk.release')),
    free.some((id) => !selected.has(id)) && {
      label: t('app.viajud.bulk.selectAll', { count: free.length }),
      icon: 'check-rounded' as const,
      onPress: () => select(free)
    }
  ].filter((item) => item !== false)

  return (
    // Glass may not fade: it comes from the end of the screen.
    <Animated.View
      entering={SlideInDown.duration(300)}
      exiting={SlideOutDown.duration(200)}
      onLayout={({ nativeEvent }) => onRoom(nativeEvent.layout.height + GAP)}
      style={[styles.place, { bottom: Math.max(bottom, space(4)) }]}
      pointerEvents="box-none"
    >
      <Glass style={styles.bar}>
        <OnGlass value>
          <IconButton
            icon="close-rounded"
            size="icon-sm"
            label={t('viajud.bulk.clear')}
            onPress={clearSelection}
          />
          <Text weight="medium" tabular style={styles.count}>
            {t('viajud.bulk.selected', { count: items.length }, items.length)}
          </Text>
          {options.length ? (
            <IconButton
              icon="more-vert-outline-rounded"
              size="icon-sm"
              label={t('globals.messages.moreActions')}
              loading={busy !== null && busy !== 'gerar'}
              disabled={busy !== null}
              onPress={() => void showMenu({ title: t('viajud.bulk.title'), items: options })}
            />
          ) : null}
          {canWrite ? (
            <Button
              size="sm"
              label={t('viajud.bulk.generate')}
              loading={busy === 'gerar'}
              disabled={busy !== null}
              onPress={() => void run('gerar')}
              style={styles.main}
            />
          ) : null}
        </OnGlass>
      </Glass>
    </Animated.View>
  )
}

const useStyles = createStyles(() => ({
  place: { position: 'absolute', left: space(4), right: space(4) },
  // With large text the main button goes under the number, as wide as the bar.
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space(2),
    minHeight: HEIGHT,
    padding: (HEIGHT - 34) / 2,
    borderRadius: HEIGHT / 2
  },
  count: { flexGrow: 100, flexShrink: 1 },
  main: { flexGrow: 1 }
}))
