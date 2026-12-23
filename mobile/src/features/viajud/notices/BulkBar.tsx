import { useState } from 'react'
import { View } from 'react-native'
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import { canFilePetition, isEproc, isSelectable } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { Button, IconButton } from '@/ui/Button'
import { showMenu } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { ACTION_ICONS } from '../actions'
import { useViajudAgent } from '../agent'
import { runBulk, type BulkAction } from './bulk'
import { clearSelection, select } from './desk'

export const BULK_BAR_HEIGHT = 46

/** BulkBar floats over the end of the list with what can be done with the selected cases. */
export function BulkBar({
  items,
  shown
}: {
  /** The selected cases, also the ones a filter hides. */
  items: ViajudCase[]
  /** The cases on the list now. */
  shown: ViajudCase[]
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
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
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(150)}
      style={[styles.place, { bottom: insets.bottom + space(3) }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
        <Text weight="medium" tabular style={styles.count}>
          {t('viajud.bulk.selected', { count: items.length }, items.length)}
        </Text>
        {canWrite ? (
          <Button
            size="sm"
            icon={ACTION_ICONS.gerar}
            label={t('viajud.bulk.generate')}
            loading={busy === 'gerar'}
            disabled={busy !== null}
            onPress={() => void run('gerar')}
          />
        ) : null}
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
        <IconButton
          icon="close-rounded"
          size="icon-sm"
          label={t('viajud.bulk.clear')}
          onPress={clearSelection}
        />
      </View>
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  place: { position: 'absolute', left: space(4), right: space(4), alignItems: 'center' },
  // With large text the buttons go under the number.
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    minHeight: BULK_BAR_HEIGHT,
    padding: space(1.5),
    paddingLeft: space(4),
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.popover,
    boxShadow: shadows.large
  },
  count: { flexShrink: 1, marginRight: space(1) }
}))
