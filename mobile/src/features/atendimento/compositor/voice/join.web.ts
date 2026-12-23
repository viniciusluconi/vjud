import type { UploadFile } from '@/api/multipart'
import { readBytes } from '@/lib/files'
import { writeFile } from '../upload'

/** The browser version only serves the preview used while developing: it keeps the first piece as it came. */
export const joinPieces = async ([uri = '']: string[]): Promise<UploadFile> =>
  writeFile(await readBytes(uri), 'voice.webm', 'audio/webm')
