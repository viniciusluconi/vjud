import type { ReactNode, RefObject } from 'react'
import { Pressable } from 'react-native'

import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Input, type InputHandle, type InputProps } from '@/ui/Input'
import { Text } from '@/ui/Text'

/** FieldRow is a line of a group that is filled in: what it is, the field, and what is wrong with it. */
export function FieldRow({
  label,
  error,
  field,
  children
}: {
  label: string
  error?: string
  /** Where a touch anywhere in the row begins to write. */
  field?: RefObject<InputHandle | null>
  children: ReactNode
}) {
  const styles = useStyles()
  useAnnounce(error)
  return (
    <Pressable accessible={false} onPress={() => field?.current?.focus()} style={styles.row}>
      <Text color={error ? 'destructive' : 'mutedForeground'}>{label}</Text>
      {children}
      {error ? (
        <Text size="xs" weight="medium" color="destructive" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </Pressable>
  )
}

/** RowInput is a field without a fill of its own. */
export function RowInput(props: InputProps) {
  const styles = useStyles()
  return <Input {...props} style={[styles.input, props.style]} />
}

const useStyles = createStyles(() => ({
  row: { paddingHorizontal: space(4), paddingTop: space(2) },
  // As close to its label as a value that is only read.
  input: {
    minHeight: 38,
    marginTop: -7,
    paddingLeft: 0,
    paddingRight: 0,
    borderWidth: 0,
    backgroundColor: 'transparent'
  },
  error: { paddingBottom: space(2.5) }
}))
