import { useLayoutEffect } from 'react'

import { useTheme } from '@/theme'
import { ask, takeQuestionBack } from '../../modules/visualizador'
import type { OverlayProps } from './overlay'

export interface QuestionProps {
  title: string
  description?: string
  /** The button that goes ahead. */
  action: string
  cancel: string
  isDestructive?: boolean
}

/** Question is the iPhone's own alert, for as long as it is drawn. */
export function Question({
  close,
  onClosed,
  title,
  description,
  action,
  cancel,
  isDestructive
}: OverlayProps<true> & QuestionProps) {
  const { colors } = useTheme()
  // In the layout phase, for it to leave before the sheet it may be over: iOS only takes away what is on top.
  useLayoutEffect(() => {
    let open = true
    const text = { title, message: description, action, cancel, isDestructive }
    void ask(text, colors.primary)
      .catch(() => false)
      .then((sure) => {
        if (!open) return
        open = false
        close(sure || undefined)
        onClosed()
      })
    return () => {
      if (open) void takeQuestionBack()
      open = false
    }
    // Asked once. What closes it is the person, or whoever takes it off the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
