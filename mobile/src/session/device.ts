import * as Application from 'expo-application'
import * as Device from 'expo-device'
import { Platform } from 'react-native'

/** deviceDescription names this phone in the list of sessions the person can end. */
export const deviceDescription = () => ({
  device_name: Device.deviceName || Device.modelName || 'iPhone',
  device_model: Device.modelName ?? '',
  platform: Platform.OS,
  app_version: Application.nativeApplicationVersion ?? ''
})
