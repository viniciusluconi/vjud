import { File } from 'expo-file-system'

/** readBytes reads a file of the phone. */
export const readBytes = async (uri: string): Promise<Uint8Array> => new File(uri).bytes()

/** deleteFile removes a file of the phone, such as the copy the file picker makes. */
export function deleteFile(uri: string) {
  const file = new File(uri)
  if (file.exists) file.delete()
}
