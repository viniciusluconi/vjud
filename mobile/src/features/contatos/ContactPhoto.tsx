import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useCan } from '@/session/store'
import { createStyles, withAlpha } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { confirm, showMenu } from '@/ui/menus'
import { Spinner } from '@/ui/Spinner'
import { toast } from '@/ui/toast'
import { changePhoto } from './contact'
import { tellFailure } from './failure'
import { choosePhoto } from './photo'
import { contactKeys } from './queries'

const SIZE = 112

interface Props {
  id: number
  name: string
  uri: string | null
}

/** ContactPhoto is a contact's photo. Who may change contacts touches it to change it or take it off. */
export function ContactPhoto({ id, name, uri }: Props) {
  const styles = useStyles()
  const editable = useCan('contacts:write')
  const [busy, setBusy] = useState(false)

  const save = async (file: UploadFile | null) => {
    setBusy(true)
    try {
      await changePhoto(id, file)
      toast.success(t(file ? 'toast.avatarUpdated' : 'account.avatarRemoved'))
    } catch (error) {
      tellFailure(error, contactKeys.one(id))
    } finally {
      setBusy(false)
    }
  }

  const choose = (from: 'camera' | 'library') => async () => {
    try {
      const file = await choosePhoto(from)
      if (file) await save(file)
    } catch (error) {
      toast.error(error)
    }
  }

  const remove = async () => {
    const sure = await confirm({
      title: t('globals.messages.removeAvatar'),
      description: t('app.contact.removePhotoHint'),
      action: t('globals.terms.remove'),
      variant: 'destructive'
    })
    if (sure) await save(null)
  }

  if (!editable) return <Avatar name={name} uri={uri} size={SIZE} />
  return (
    <Pressable
      onPress={() =>
        void showMenu({
          items: [
            {
              label: t('app.contact.takePhoto'),
              icon: 'photo-camera-outline-rounded',
              onPress: choose('camera')
            },
            {
              label: t('app.contact.choosePhoto'),
              icon: 'photo-library-outline-rounded',
              onPress: choose('library')
            },
            uri !== null && {
              label: t('globals.messages.removeAvatar'),
              icon: 'delete-outline-rounded',
              destructive: true,
              onPress: remove
            }
          ]
        })
      }
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={t('app.contact.changePhoto')}
      accessibilityState={{ busy }}
      style={styles.photo}
    >
      <Avatar name={name} uri={uri} size={SIZE} />
      {busy ? (
        <View style={styles.veil}>
          <Spinner size={24} />
        </View>
      ) : null}
      <View style={styles.badge}>
        <Icon name="photo-camera-outline-rounded" size={18} color="secondaryForeground" />
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  photo: { width: SIZE, height: SIZE },
  veil: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: SIZE / 2,
    backgroundColor: withAlpha(colors.background, 0.7)
  },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 2,
    borderColor: colors.card,
    backgroundColor: colors.secondary
  }
}))
