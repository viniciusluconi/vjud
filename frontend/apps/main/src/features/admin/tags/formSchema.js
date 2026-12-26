import * as z from 'zod'

export const createFormSchema = (t) => z.object({
  name: z
    .string({
      required_error: t('globals.messages.required'),
    })
    .min(3, {
      message: t('admin.conversationTags.name.valid'),
    }),
  // Empty for the app's own.
  color: z
    .string()
    .regex(/^(#[0-9a-f]{6})?$/i, { message: t('validation.invalidColor') })
    .default(''),
  icon: z.string().default('')
})
