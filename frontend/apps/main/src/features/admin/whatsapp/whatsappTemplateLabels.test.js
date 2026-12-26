import { describe, expect, it } from 'vitest'
import texts from '../../../../../../../i18n/pt-BR.json'
import { templateLanguageFor } from './whatsappLanguages.js'
import {
  templateButtonLabel,
  templateCategoryLabel,
  templateHeaderLabel,
  templateReasonLabel,
  templateStatusLabel
} from './whatsappTemplateLabels.js'

const t = (key) => texts[key]?.split(' | ')[0]

describe('the names of a WhatsApp template', () => {
  it('writes what Meta sends as a code in the app language', () => {
    expect(['MARKETING', 'UTILITY', 'AUTHENTICATION'].map((code) => templateCategoryLabel(t, code))).toEqual([
      'Marketing',
      'Utilidade',
      'Autenticação'
    ])
    // Every state of internal/whatsapp/template/models/models.go.
    const states = ['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED', 'PENDING_DELETION', 'IN_APPEAL', 'PENDING_QUALITY_REVIEW']
    for (const code of states) expect(templateStatusLabel(t, code), code).toMatch(/^[A-Z][a-zçãáéíóú ]+$/)
    for (const code of ['NONE', 'TEXT', 'DOCUMENT']) expect(templateHeaderLabel(t, code), code).toMatch(/^[A-Z][a-zçã ]+$/)
    for (const code of ['URL', 'PHONE_NUMBER', 'QUICK_REPLY']) expect(templateButtonLabel(t, code), code).toBeTruthy()
  })

  it('keeps a code it does not know', () => {
    expect(templateStatusLabel(t, 'LIMIT_EXCEEDED')).toBe('LIMIT_EXCEEDED')
  })

  it('says why Meta refused it', () => {
    const codes = ['ABUSIVE_CONTENT', 'INCORRECT_CATEGORY', 'INVALID_FORMAT', 'PROMOTIONAL', 'SCAM', 'TAG_CONTENT_MISMATCH']
    for (const code of codes) expect(templateReasonLabel(t, code), code).toMatch(/^[A-Z][^_]+\.$/)
    expect(templateReasonLabel(t, 'O corpo tem um link encurtado.')).toBe('O corpo tem um link encurtado.')
    for (const nothing of ['NONE', '', null, undefined]) expect(templateReasonLabel(t, nothing)).toBe('')
  })

  it('starts a new template in the app language', () => {
    expect(templateLanguageFor('pt-BR')).toBe('pt_BR')
    expect(templateLanguageFor('en-US')).toBe('en_US')
    expect(templateLanguageFor('af-ZA')).toBe('af')
    expect(templateLanguageFor('xx')).toBe('en_US')
    expect(templateLanguageFor(undefined)).toBe('en_US')
  })
})
