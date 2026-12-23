import * as ImagePicker from 'expo-image-picker'
import { Linking } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { confirm } from './menus'
import { leaving } from './overlay'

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

/** choosePhoto opens the camera or the library, for the photo of someone. Undefined when the person gives up. */
export async function choosePhoto(from: 'camera' | 'library'): Promise<UploadFile | undefined> {
  // Chosen in a menu, which is still going away.
  await leaving()
  if (from === 'camera' && !(await cameraAllowed())) return undefined
  const { assets } = await (from === 'camera'
    ? ImagePicker.launchCameraAsync(OPTIONS)
    : ImagePicker.launchImageLibraryAsync(OPTIONS))
  return assets?.[0] && asUpload(assets[0])
}

/** cameraAllowed asks for the camera the first time, and leads to the iPhone's settings when it was refused. */
export async function cameraAllowed() {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync()
  if (!granted) await offerSettings(t('app.camera.denied'), t('app.camera.deniedHint'))
  return granted
}

/** offerSettings opens the iPhone's settings: it only asks once, and a refusal is changed there. */
export async function offerSettings(title: string, description: string) {
  const open = await confirm({ title, description, action: t('app.action.openSettings') })
  if (open) await Linking.openSettings()
}
