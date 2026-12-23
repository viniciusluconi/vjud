import type { UploadFile } from '@/api/multipart'
import { joinBytes } from '@/lib/bytes'
import { formatDay } from '@/lib/dates'
import { readBytes } from '@/lib/files'
import { writeFile } from '../upload'
import { readCaf, writeOgg } from './ogg'
import type { Format } from './useRecorder'

/** joinPieces makes one file of what was recorded between the pauses, named by when it was made. */
export async function joinPieces(uris: string[], format: Format): Promise<UploadFile> {
  const pieces = await Promise.all(uris.map(readBytes))
  const name = `voice-${formatDay(new Date(), 'yyyyMMdd-HHmmss')}`
  return format === 'opus'
    ? writeFile(writeOgg(pieces.map(readCaf)), `${name}.ogg`, 'audio/ogg')
    : // Each piece is a run of frames that stand by themselves.
      writeFile(joinBytes(pieces), `${name}.aac`, 'audio/aac')
}
