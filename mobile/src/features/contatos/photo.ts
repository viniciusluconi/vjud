import * as ImagePicker from 'expo-image-picker'
import { Linking } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { confirm } from '@/ui/menus'

// The iPhone's own editor cuts the square, and gives back a JPEG of the size of the screen even for a photo the
// server would refuse: HEIC, or with too many pixels.
const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 0.9
}

/** The server goes by the extension of the name. */
function asUpload({ uri, mimeType, fileSize }: ImagePicker.ImagePickerAsset): UploadFile {
  const type = mimeType ?? 'image/jpeg'
  return { uri, type, size: fileSize, name: `foto.${type.split('/')[1]}` }
}

/** choosePhoto opens the camera or the library. Undefined when the person gives up. */
export async function choosePhoto(from: 'camera' | 'library'): Promise<UploadFile | undefined> {
  if (from === 'camera' && !(await cameraAllowed())) return undefined
  const { assets } = await (from === 'camera'
    ? ImagePicker.launchCameraAsync(OPTIONS)
    : ImagePicker.launchImageLibraryAsync(OPTIONS))
  return assets?.[0] && asUpload(assets[0])
}

async function cameraAllowed() {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync()
  if (granted) return true
  // The iPhone only asks once; after that it is changed in its own settings.
  const open = await confirm({
    title: t('app.contact.cameraDenied'),
    description: t('app.contact.cameraDeniedHint'),
    action: t('app.contact.openSettings')
  })
  if (open) await Linking.openSettings()
  return false
}
