// The names of the types of a field, of custom attributes and of the form before a site chat.
const TYPE_KEYS = {
  text: 'admin.customAttributes.type.text',
  number: 'admin.customAttributes.type.number',
  checkbox: 'admin.customAttributes.type.checkbox',
  date: 'globals.terms.date',
  email: 'globals.terms.email',
  link: 'globals.terms.link',
  list: 'admin.customAttributes.type.list',
  phone: 'globals.terms.phoneNumber'
}

export const attributeTypeLabel = (t, type) => (TYPE_KEYS[type] ? t(TYPE_KEYS[type]) : type)
