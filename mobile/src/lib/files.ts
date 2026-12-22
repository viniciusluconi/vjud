import { File } from 'expo-file-system'

/** readBytes reads a file of the phone. */
export const readBytes = async (uri: string): Promise<Uint8Array> => new File(uri).bytes()
