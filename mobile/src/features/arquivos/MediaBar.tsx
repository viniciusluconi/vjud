import { differenceInCalendarDays } from 'date-fns'
import { useEffect, useRef, useState } from 'react'
import { Linking, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { clockTime, shortDay } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Glass } from '@/ui/Glass'
import { toast } from '@/ui/toast'
import { saveToPhotos } from '../../../modules/visualizador'
import { downloadFile, shareLocalFile } from './files'
import type { MediaItem } from './media'
import { ViewerTitle } from './ViewerTitle'

/** sentAt writes a date as WhatsApp does over a photo: "hoje às 14:50", "02/12/2026 às 14:50". */
function sentAt(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(date)) return date
  const days = differenceInCalendarDays(new Date(), date)
  const day =
    days <= 0
      ? t('globals.terms.today').toLowerCase()
      : days === 1
        ? t('globals.terms.yesterday').toLowerCase()
        : shortDay(date)
  return t('conversation.document.sentAt', { date: day, time: clockTime(date) })
}

/**
 * MediaBar says whose photo or video it is and when it was sent, and takes it out of the app. It is the bar of the other
 * screens without what fades behind it: here the photo is seen up to the top of the phone.
 */
export function MediaBar({ item, onClose }: { item: MediaItem | undefined; onClose: () => void }) {
  const styles = useStyles()
  const { top } = useSafeAreaInsets()
  const [busy, setBusy] = useState<'save' | 'share'>()
  const download = useRef<AbortController>(null)

  // The share sheet must not open over another screen, after the viewer is closed.
  useEffect(() => () => download.current?.abort(), [])

  const bring = async (what: 'save' | 'share', then: (file: string) => Promise<void>) => {
    if (!item) return
    const controller = new AbortController()
    download.current = controller
    setBusy(what)
    try {
      await then(await downloadFile(item, { signal: controller.signal }))
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(undefined)
    }
  }
  const save = async (file: string) => {
    const isVideo = item?.kind === 'video'
    if (await saveToPhotos(file, isVideo)) {
      toast.success(t(isVideo ? 'app.media.videoSaved' : 'app.media.photoSaved'))
    } else {
      toast.warning(t('app.media.notAllowed'), {
        label: t('app.action.openSettings'),
        onPress: () => void Linking.openSettings()
      })
    }
  }

  return (
    <View style={[styles.bar, { marginTop: top }]} pointerEvents="box-none">
      <Glass interactive style={styles.group}>
        <IconButton
          header
          icon="close-rounded"
          label={t('globals.messages.close')}
          onPress={onClose}
        />
      </Glass>
      {item ? (
        <>
          <ViewerTitle
            title={item.author || item.name}
            detail={item.date && sentAt(item.date)}
            buttons={2}
          />
          <Glass interactive style={styles.group}>
            <IconButton
              header
              icon="download-rounded"
              label={t('app.media.save')}
              loading={busy === 'save'}
              disabled={busy !== undefined}
              onPress={() => void bring('save', save)}
            />
            <IconButton
              header
              icon="ios-share-rounded"
              label={t('app.file.share')}
              loading={busy === 'share'}
              disabled={busy !== undefined}
              onPress={() => void bring('share', shareLocalFile)}
            />
          </Glass>
        </>
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  bar: {
    flexDirection: 'row',
    gap: space(2),
    minHeight: 44,
    marginBottom: space(2.5),
    paddingHorizontal: space(4)
  },
  group: { flexDirection: 'row', gap: space(1.5) }
}))
