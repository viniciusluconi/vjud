import {
  createContext,
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref
} from 'react'
import { TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, useTheme } from '@/theme'
import { type } from '@/theme/typography'
import { IconButton } from './Button'
import { Spinner } from './Spinner'
import { MAX_FONT_SCALE, Text } from './Text'

/** The label over the control, which is also its name for who does not see the screen. */
const FieldLabel = createContext<string | undefined>(undefined)

const AREA_LINE = 24

export interface InputHandle {
  focus: () => void
  blur: () => void
}

export interface InputProps extends Omit<TextInputProps, 'style'> {
  ref?: Ref<InputHandle>
  invalid?: boolean
  disabled?: boolean
  /** Something at the end of the field, inside it. */
  trailing?: ReactNode
  /** How many lines a text area has before it grows. */
  lines?: number
  style?: StyleProp<ViewStyle>
}

/** Input is a one-line field; with `multiline`, a text area that grows up to a third of the screen. */
export function Input({
  ref,
  invalid,
  disabled,
  trailing,
  lines,
  style,
  multiline,
  ...props
}: InputProps) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const label = useContext(FieldLabel)
  const [focused, setFocused] = useState(false)
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    blur: () => field.current?.blur()
  }))
  return (
    <View
      style={[
        styles.field,
        multiline && styles.area,
        focused && styles.focused,
        invalid && styles.invalid,
        invalid && focused && styles.invalidFocused,
        disabled && styles.disabled,
        style
      ]}
    >
      <TextInput
        ref={field}
        accessibilityLabel={label}
        {...props}
        multiline={multiline}
        editable={!disabled}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        placeholderTextColor={colors.mutedForeground}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        keyboardAppearance={scheme}
        style={[
          styles.text,
          multiline && styles.areaText,
          lines !== undefined && { minHeight: lines * AREA_LINE + space(5) }
        ]}
        onFocus={(event) => {
          setFocused(true)
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          props.onBlur?.(event)
        }}
      />
      {trailing}
    </View>
  )
}

/** PasswordInput hides what is typed, with a button to show it. */
export function PasswordInput(props: InputProps) {
  const [visible, setVisible] = useState(false)
  return (
    <Input
      autoCapitalize="none"
      autoCorrect={false}
      textContentType="password"
      autoComplete="current-password"
      {...props}
      secureTextEntry={!visible}
      trailing={
        <IconButton
          icon={visible ? 'visibility-off-outline-rounded' : 'visibility-outline-rounded'}
          label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
          size="icon-sm"
          color="mutedForeground"
          onPress={() => setVisible(!visible)}
        />
      }
    />
  )
}

interface SearchProps extends Omit<TextInputProps, 'style' | 'onChangeText' | 'value'> {
  value: string
  onChangeText: (text: string) => void
  loading?: boolean
  /** The conversation list's: a taller pill. */
  pill?: boolean
  style?: StyleProp<ViewStyle>
}

/** SearchField is a filled field with a magnifying glass and a button to clear it. */
export function SearchField({ value, onChangeText, loading, pill, style, ...props }: SearchProps) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const [focused, setFocused] = useState(false)
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  return (
    <View
      style={[styles.search, pill && styles.searchPill, focused && styles.searchFocused, style]}
    >
      {loading ? (
        <Spinner size={20} color="mutedForeground" />
      ) : (
        <Icon name="search-rounded" size={20} color="mutedForeground" />
      )}
      <TextInput
        ref={field}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        {...props}
        value={value}
        onChangeText={onChangeText}
        onFocus={(event) => {
          setFocused(true)
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          props.onBlur?.(event)
        }}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        placeholderTextColor={colors.mutedForeground}
        selectionColor={colors.primary}
        keyboardAppearance={scheme}
        style={styles.text}
        accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
      />
      {value ? (
        <IconButton
          icon="close-rounded"
          label={t('globals.messages.clearSearch')}
          size="icon-xs"
          color="mutedForeground"
          onPress={() => {
            onChangeText('')
            field.current?.focus()
          }}
        />
      ) : null}
    </View>
  )
}

interface FieldProps {
  label?: string
  /** The label in grey, as in the web's forms outside Viajud. */
  muted?: boolean
  required?: boolean
  /** Said under the field while there is no error. */
  hint?: string
  error?: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Field puts a label over a control, and a hint or an error under it. */
export function Field({ label, muted, required, hint, error, children, style }: FieldProps) {
  const styles = useStyles()
  return (
    <View style={[styles.wrap, style]}>
      {label ? (
        <Text
          weight="medium"
          color={error ? 'destructive' : muted ? 'mutedForeground' : 'foreground'}
        >
          {label}
          {required ? <Text color="destructive"> *</Text> : null}
        </Text>
      ) : null}
      <FieldLabel value={label}>{children}</FieldLabel>
      {error ? (
        <Text size="xs" weight="medium" color="destructive" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text size="xs" color="mutedForeground">
          {hint}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  wrap: { gap: space(2) },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input,
    paddingLeft: space(3.5),
    paddingRight: space(1)
  },
  area: { alignItems: 'flex-start', minHeight: 60 },
  focused: { borderColor: colors.ring, boxShadow: `0 0 0 1px ${colors.ring}` },
  invalid: { borderColor: colors.destructive },
  invalidFocused: { boxShadow: `0 0 0 1px ${colors.destructive}` },
  disabled: { opacity: 0.5 },
  // Without a line height iOS centres the text of a one-line field by itself.
  text: {
    ...type('base'),
    lineHeight: undefined,
    flex: 1,
    minWidth: 0,
    color: colors.foreground,
    paddingVertical: space(2),
    paddingRight: space(2.5)
  },
  areaText: {
    lineHeight: AREA_LINE,
    maxHeight: 240,
    paddingVertical: space(2.5),
    textAlignVertical: 'top'
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    gap: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingLeft: space(3),
    paddingRight: space(1),
    backgroundColor: colors.chatHover
  },
  searchPill: { minHeight: 44, borderRadius: 999 },
  searchFocused: { backgroundColor: colors.chatHoverStrong }
}))
