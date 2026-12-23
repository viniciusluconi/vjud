import { File } from 'expo-file-system'

import { downloadFile } from '@/features/arquivos/files'
import { filePath, type FileLike } from './attachments'
import { readOggOpus, writeCaf, type OpusRecording } from './opus'

/** A voice message on the phone, ready to be played. */
export interface VoiceFile {
  uri: string
  recording: OpusRecording | null
}

/** bringVoice brings a voice message to the phone, in a container every iPhone opens. */
export async function bringVoice(file: FileLike): Promise<VoiceFile> {
  const uri = file.uuid ? await downloadFile({ name: file.name, path: filePath(file) }) : file.url
  const original = new File(uri)
  const recording = readOggOpus(await original.bytes())
  if (!recording) return { uri, recording }
  const copy = new File(original.parentDirectory, 'voz.caf')
  await copy.write(writeCaf(recording))
  return { uri: copy.uri, recording }
}
