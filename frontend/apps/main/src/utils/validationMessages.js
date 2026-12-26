import { z } from 'zod'

const reasonOf = (issue, t) => {
  switch (issue.code) {
    case 'invalid_type':
      return ['undefined', 'null', 'nan'].includes(issue.received)
        ? t('globals.terms.required')
        : t('validation.invalidValue')
    case 'too_small':
      if (issue.type === 'number') return t('validation.minNumber', { min: issue.minimum })
      if (issue.type === 'string' && issue.minimum > 1) {
        return t('globals.messages.minLength', { min: issue.minimum })
      }
      return t('globals.terms.required')
    case 'too_big':
      if (issue.type === 'number') return t('validation.maxNumber', { max: issue.maximum })
      if (issue.type === 'string') return t('globals.messages.maxLength', { max: issue.maximum })
      return t('validation.invalidValue')
    case 'invalid_string':
      if (issue.validation === 'email') return t('validation.invalidEmail')
      if (issue.validation === 'url') return t('validation.invalidUrl')
      return t('validation.invalidValue')
    default:
      return t('validation.invalidValue')
  }
}

// Puts the forms' own words in place of zod's, which are in English, where a rule brings none.
export const setValidationMessages = (t) => z.setErrorMap((issue) => ({ message: reasonOf(issue, t) }))
