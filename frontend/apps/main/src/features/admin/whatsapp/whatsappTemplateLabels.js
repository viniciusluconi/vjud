// What Meta's codes for a template are called on screen. A code without a name here shows as it came.
const CATEGORIES = {
  MARKETING: 'admin.whatsappTemplates.category.marketing',
  UTILITY: 'admin.whatsappTemplates.category.utility',
  AUTHENTICATION: 'admin.whatsappTemplates.category.authentication'
}
const STATUSES = {
  APPROVED: 'admin.whatsappTemplates.status.approved',
  PENDING: 'globals.terms.pending',
  REJECTED: 'admin.whatsappTemplates.status.rejected',
  PAUSED: 'globals.terms.paused',
  DISABLED: 'globals.terms.disabled',
  PENDING_DELETION: 'admin.whatsappTemplates.status.pendingDeletion',
  IN_APPEAL: 'admin.whatsappTemplates.status.inAppeal',
  PENDING_QUALITY_REVIEW: 'admin.whatsappTemplates.status.pendingQualityReview'
}
const HEADERS = {
  NONE: 'globals.terms.none',
  TEXT: 'admin.customAttributes.type.text',
  DOCUMENT: 'conversation.attach.document'
}
const BUTTONS = {
  URL: 'admin.whatsappTemplates.button.url',
  PHONE_NUMBER: 'admin.whatsappTemplates.button.phoneNumber',
  QUICK_REPLY: 'globals.terms.quickReply'
}

const REASONS = {
  ABUSIVE_CONTENT: 'admin.whatsappTemplates.reason.abusiveContent',
  INCORRECT_CATEGORY: 'admin.whatsappTemplates.reason.incorrectCategory',
  INVALID_FORMAT: 'admin.whatsappTemplates.reason.invalidFormat',
  PROMOTIONAL: 'admin.whatsappTemplates.reason.promotional',
  SCAM: 'admin.whatsappTemplates.reason.scam',
  TAG_CONTENT_MISMATCH: 'admin.whatsappTemplates.reason.tagContentMismatch'
}

const label = (names) => (t, code) => (names[code] ? t(names[code]) : code)

export const templateCategoryLabel = label(CATEGORIES)
export const templateStatusLabel = label(STATUSES)
export const templateHeaderLabel = label(HEADERS)
export const templateButtonLabel = label(BUTTONS)
// Why Meta refused a template: a code, a sentence of its own, or "NONE" when it was not refused.
export const templateReasonLabel = (t, reason) => (!reason || reason === 'NONE' ? '' : label(REASONS)(t, reason))
