import { AccessibilityInfo } from 'react-native'
import { create } from 'zustand'

import { errorMessage } from '@/api/errors'
import { haptics } from '@/lib/haptics'

export type ToastTone = 'success' | 'error' | 'warning' | 'info'

export interface ToastAction {
  label: string
  onPress: () => void
  /** How long the notice stays, in milliseconds. */
  duration?: number
}

export interface ToastItem {
  id: number
  tone: ToastTone
  text: string
  action?: ToastAction
}

interface ToastState {
  items: ToastItem[]
}

const LIFETIME = 4000
// A long text stays until it can be read, at some twenty letters a second.
const LETTER_MS = 50
const MAX_ITEMS = 3

export const useToasts = create<ToastState>(() => ({ items: [] }))

let nextId = 1

export const dismissToast = (id: number) =>
  useToasts.setState(({ items }) => ({ items: items.filter((item) => item.id !== id) }))

function show(tone: ToastTone, text: string, action?: ToastAction) {
  if (!text) return
  const id = nextId++
  useToasts.setState(({ items }) => ({
    // The same notice twice in a row only renews the first.
    items: [...items.filter((item) => item.text !== text), { id, tone, text, action }].slice(
      -MAX_ITEMS
    )
  }))
  AccessibilityInfo.announceForAccessibility(text)
  const lifetime = Math.max(LIFETIME, text.length * LETTER_MS)
  setTimeout(() => dismissToast(id), action ? (action.duration ?? lifetime * 2) : lifetime)
}

/** toast tells how something ended, over any screen. */
export const toast = {
  success: (text: string, action?: ToastAction) => {
    haptics.success()
    show('success', text, action)
  },
  info: (text: string, action?: ToastAction) => show('info', text, action),
  warning: (text: string, action?: ToastAction) => {
    haptics.warning()
    show('warning', text, action)
  },
  /** Takes the error itself; what the person cancelled says nothing. */
  error: (error: unknown) => {
    const text = typeof error === 'string' ? error : errorMessage(error)
    if (text) haptics.error()
    show('error', text)
  }
}
