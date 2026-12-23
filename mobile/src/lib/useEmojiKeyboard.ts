import { useEffect, useState } from 'react'

import { t } from '@/i18n'
import { toast } from '@/ui/toast'
import { hideEmoji, onLetters, showEmoji } from '../../modules/visualizador'

/**
 * useEmojiKeyboard opens the iPhone's own keyboard on its emoji, in the field that has the focus or gets it next.
 * `onBlur` goes to that field, whose next keyboard has letters again.
 */
export function useEmojiKeyboard() {
  const [isOpen, setIsOpen] = useState(false)
  useEffect(() => {
    if (!isOpen) return
    const stop = onLetters(() => setIsOpen(false))
    return () => {
      stop()
      void hideEmoji()
    }
  }, [isOpen])
  return {
    isOpen,
    open: async () => {
      const shown = await showEmoji()
      setIsOpen(shown)
      if (!shown) toast.info(t('app.composer.noEmojiKeyboard'))
      return shown
    },
    close: () => setIsOpen(false)
  }
}
