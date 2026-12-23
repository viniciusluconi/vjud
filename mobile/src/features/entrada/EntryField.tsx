import { createStyles, space, withAlpha } from '@/theme'
import { Input, PasswordInput, type InputProps } from '@/ui/Input'

/** EntryField is a row of a group that is written in, with what goes there in the place of the text. */
export function EntryField({
  label,
  password,
  wrong,
  ...props
}: Omit<InputProps, 'invalid' | 'style'> & {
  label: string
  /** Hides what is written. */
  password?: boolean
  /** What is written is refused. */
  wrong?: boolean
}) {
  const styles = useStyles()
  const Field = password ? PasswordInput : Input
  return (
    <Field
      placeholder={label}
      accessibilityLabel={label}
      {...props}
      style={[styles.field, wrong && styles.wrong]}
    />
  )
}

const useStyles = createStyles((colors) => ({
  // The row is the field.
  field: {
    minHeight: 52,
    paddingLeft: space(4),
    paddingRight: space(2),
    borderRadius: 0,
    backgroundColor: 'transparent'
  },
  wrong: { backgroundColor: withAlpha(colors.destructive, 0.12) }
}))
