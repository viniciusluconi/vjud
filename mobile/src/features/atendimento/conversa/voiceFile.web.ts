import { filePath, pictureSource, type FileLike } from './attachments'
import { readOggOpus } from './opus'
import type { VoiceFile } from './voiceFile'

/** The browser version only serves the preview used while developing: it plays the original. */
export async function bringVoice(file: FileLike): Promise<VoiceFile> {
  const source = pictureSource(filePath(file))
  const answer = await globalThis['fetch'](source?.uri ?? '', {
    headers: source && 'headers' in source ? source.headers : {}
  })
  const blob = await answer.blob()
  const recording = readOggOpus(new Uint8Array(await blob.arrayBuffer()))
  return { uri: URL.createObjectURL(blob), recording }
}
