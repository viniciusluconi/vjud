import { getDocumentAsync } from 'expo-document-picker'
import { useEffect, useRef } from 'react'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { deleteFile } from '@/lib/files'
import { isPdf } from '@/shared/viajud'
import { toast } from '@/ui/toast'

const PDF = 'application/pdf'

/**
 * courtName is the name a file goes with, which becomes the document's at the court. iOS may write an accent
 * apart from its letter, which the courts' pages cannot; the others are characters a court refuses in a name.
 */
export const courtName = (name: string) =>
  name
    .normalize('NFC')
    .replace(/[\p{Cc}"/\\]/gu, '')
    .trim()

/**
 * usePdfPicker lets the person choose PDFs of the phone. The iPhone makes a copy of each, which is deleted when
 * the screen closes.
 */
export function usePdfPicker() {
  const copies = useRef<string[]>([])
  useEffect(() => {
    const made = copies.current
    return () => made.forEach(deleteFile)
  }, [])

  return async (): Promise<UploadFile[]> => {
    const { assets } = await getDocumentAsync({ type: PDF, multiple: true })
    const files = (assets ?? []).map(({ uri, name, size }) => ({
      uri,
      name: courtName(name),
      type: PDF,
      size
    }))
    copies.current.push(...files.map(({ uri }) => uri))
    if (files.some((file) => !isPdf(file))) toast.error(t('viajud.filing.onlyPdf'))
    return files.filter(isPdf)
  }
}
