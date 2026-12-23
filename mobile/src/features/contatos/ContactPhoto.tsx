import { useState } from 'react'

import { tellFailure } from '@/api/failure'
import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { Avatar } from '@/ui/Avatar'
import { confirm, showMenu } from '@/ui/menus'
import { choosePhoto } from '@/ui/photo'
import { toast } from '@/ui/toast'
import { changePhoto } from './contact'
import { PHOTO } from './ContactPage'
import { PhotoButton } from './PhotoButton'
import { contactKeys } from './queries'

interface Props {
  id: number
  name: string
  uri: string | null
}

/** ContactPhoto is a contact's photo. Who may change contacts touches it to change it or take it off. */
export function ContactPhoto({ id, name, uri }: Props) {
  const editable = useCan('contacts:write')
  const [busy, setBusy] = useState(false)

  const save = async (file: UploadFile | null) => {
    setBusy(true)
    try {
      await changePhoto(id, file)
      toast.success(t(file ? 'app.photo.updated' : 'app.photo.removed'))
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
      title: t('app.photo.remove'),
      description: t('app.contact.removePhotoHint'),
      action: t('globals.terms.remove'),
      variant: 'destructive'
    })
    if (sure) await save(null)
  }

  if (!editable) return <Avatar name={name} uri={uri} size={PHOTO} />
  return (
    <PhotoButton
      name={name}
      uri={uri}
      label={t('app.contact.changePhoto')}
      busy={busy}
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
              label: t('app.photo.remove'),
              icon: 'delete-outline-rounded',
              destructive: true,
              onPress: remove
            }
          ]
        })
      }
    />
  )
}
