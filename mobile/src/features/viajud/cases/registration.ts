import { router } from 'expo-router'
import { create } from 'zustand'

import { errorMessage, isUncertain } from '@/api/errors'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { openFromAnywhere } from '@/navigation/open'
import { routes } from '@/navigation/routes'
import { onSignOut } from '@/session'
import { useSession } from '@/session/store'
import { toast } from '@/ui/toast'
import { refreshViajud } from '../live'

// The court takes minutes to answer, and the search goes on when the sheet is closed: what it is about lives here,
// so the sheet finds it when it opens again.

interface Registration {
  number: string
  searching: boolean
  error: string
}

const BLANK: Registration = { number: '', searching: false, error: '' }

export const useRegistration = create<Registration>(() => BLANK)

onSignOut(() => useRegistration.setState(BLANK))

let sheetIsOpen = false

/** openRegistration is for the sheet, while it is on the screen. It starts blank, unless there is a search. */
export function openRegistration() {
  sheetIsOpen = true
  if (!useRegistration.getState().searching) useRegistration.setState(BLANK)
  return () => {
    sheetIsOpen = false
  }
}

const DIGITS = 20
const PUNCTUATION: Record<number, string> = { 7: '-', 9: '.', 13: '.', 14: '.', 16: '.' }

const digitsOf = (number: string) => number.replace(/\D/g, '')

/** A complete number has 20 digits. */
export const isCaseNumber = (number: string) => digitsOf(number).length === DIGITS

/**
 * formatCaseNumber writes the punctuation of a case number, "0001234-56.2024.8.16.0021": the numeric keypad has
 * none. Digits in excess stay, so a wrong number is seen instead of being cut.
 */
export const formatCaseNumber = (text: string) =>
  digitsOf(text).replace(/\d/g, (digit, at: number) => (PUNCTUATION[at] ?? '') + digit)

/** registerCase looks the number up at the court and opens the case, or tells how it ended if the sheet was closed. */
export async function registerCase() {
  const { number, searching } = useRegistration.getState()
  if (searching || !isCaseNumber(number)) return
  const { agent } = useSession.getState()
  useRegistration.setState({ searching: true, error: '' })
  try {
    const { id, numero, novo } = await viajudApi.registerCase({ numero: number })
    if (useSession.getState().agent?.id !== agent?.id) return
    const text = t(novo ? 'viajud.cases.register.done' : 'viajud.cases.register.known', {
      number: numero
    })
    // No event tells of a new case.
    refreshViajud()
    if (sheetIsOpen) {
      toast.success(text)
      router.replace(routes.case(id))
    } else {
      toast.success(text, {
        label: t('viajud.action.see'),
        onPress: () => openFromAnywhere(routes.case(id))
      })
    }
  } catch (failure) {
    const text = isUncertain(failure)
      ? `${errorMessage(failure)} ${t('app.cases.register.uncertain')}`
      : errorMessage(failure)
    if (sheetIsOpen) useRegistration.setState({ error: text })
    else toast.error(text)
    if (isUncertain(failure)) refreshViajud()
  } finally {
    useRegistration.setState({ searching: false })
  }
}
