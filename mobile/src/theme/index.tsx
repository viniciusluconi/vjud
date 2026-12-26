import AsyncStorage from '@react-native-async-storage/async-storage'
import type { ThemeProvider as NavigationThemeProvider } from 'expo-router'
import { createContext, useContext, useMemo, type ComponentProps, type ReactNode } from 'react'
import {
  Appearance,
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle
} from 'react-native'
import { create } from 'zustand'

import { fonts } from './typography'
import { bubbles, colors, easing, radius } from './values.generated'

export type Scheme = 'light' | 'dark'
export type ColorName = keyof (typeof colors)['light']
export type Colors = Record<ColorName, string>

/** What may be written in. The colours of the fills are too light to be read, and each has a shade for that. */
export type TextColor = Exclude<ColorName, 'primary' | 'success' | 'warning'>

export interface Theme {
  scheme: Scheme
  colors: Colors
  /** In a bubble that was sent, where a person's name is white too. */
  sent?: boolean
}

/** space is Tailwind's 4-point step: space(4) is the web's `p-4`. */
export const space = (steps: number) => steps * 4

/** The margin of what goes from side to side, as in WhatsApp: the rows of a list, its title and the buttons over it. */
export const MARGIN = 18

export { easing, radius }

// ---------------------------------------------------------------- appearance

export type AppearanceChoice = 'auto' | Scheme

const STORAGE_KEY = 'vjud.tema'

interface AppearanceState {
  appearance: AppearanceChoice
  setAppearance: (value: AppearanceChoice) => void
}

/** The person's choice between light, dark and the iPhone's own setting. */
export const useAppearance = create<AppearanceState>((set) => ({
  appearance: 'auto',
  setAppearance: (appearance) => {
    set({ appearance })
    applyAppearance(appearance)
    void AsyncStorage.setItem(STORAGE_KEY, appearance)
  }
}))

// The keyboard, alerts, the tab bar and the share sheet follow it too.
const applyAppearance = (value: AppearanceChoice) =>
  Appearance.setColorScheme(value === 'auto' ? 'unspecified' : value)

/** loadAppearance restores the choice before the first screen is drawn. */
export async function loadAppearance() {
  const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null)
  if (saved !== 'light' && saved !== 'dark') return
  useAppearance.setState({ appearance: saved })
  applyAppearance(saved)
}

// ---------------------------------------------------------------- provider

const themes: Record<Scheme, Theme> = {
  light: { scheme: 'light', colors: colors.light },
  dark: { scheme: 'dark', colors: colors.dark }
}

const inBubble = (side: keyof typeof bubbles): Record<Scheme, Theme> => ({
  light: {
    scheme: 'light',
    colors: { ...colors.light, ...bubbles[side].light },
    sent: side === 'out'
  },
  dark: { scheme: 'dark', colors: { ...colors.dark, ...bubbles[side].dark }, sent: side === 'out' }
})
const bubbleThemes = { in: inBubble('in'), out: inBubble('out') }

const ThemeContext = createContext<Theme>(themes.light)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const appearance = useAppearance((state) => state.appearance)
  const scheme: Scheme = appearance === 'auto' ? (system === 'dark' ? 'dark' : 'light') : appearance
  return <ThemeContext.Provider value={themes[scheme]}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)

/** FixedTheme draws what is inside with one theme, such as an e-mail over white paper. */
export function FixedTheme({ scheme, children }: { scheme: Scheme; children: ReactNode }) {
  return <ThemeContext.Provider value={themes[scheme]}>{children}</ThemeContext.Provider>
}

/** BubbleTheme gives what is inside the colours of a received or a sent bubble, where the text and all else is white. */
export function BubbleTheme({
  side,
  children
}: {
  side: keyof typeof bubbleThemes
  children: ReactNode
}) {
  const { scheme } = useTheme()
  return (
    <ThemeContext.Provider value={bubbleThemes[side][scheme]}>{children}</ThemeContext.Provider>
  )
}

type AnyStyle = ViewStyle | TextStyle | ImageStyle

/**
 * createStyles makes a hook that gives a component's styles for the current theme. Each version is built
 * once: the ones of the two themes when the file loads, and a bubble's when it is first drawn.
 */
export function createStyles<T extends { [P in keyof T]: AnyStyle }>(
  factory: (colors: Colors, theme: Theme) => T & { [name: string]: AnyStyle }
): () => T {
  const build = (theme: Theme) => StyleSheet.create(factory(theme.colors, theme)) as T
  const styles = new Map([themes.light, themes.dark].map((theme) => [theme, build(theme)]))
  return () => {
    const theme = useTheme()
    let own = styles.get(theme)
    if (!own) styles.set(theme, (own = build(theme)))
    return own
  }
}

/** withAlpha is Tailwind's `bg-primary/10`: a theme colour with an opacity. */
export function withAlpha(color: string, alpha: number) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (!hex) return color
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex[1]!.slice(at, at + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** greyFill is WhatsApp's warm grey behind a field or a plain button: it is seen over any page. */
export const greyFill = (colors: Colors) => colors.chatHoverStrong

type NavigationTheme = NonNullable<ComponentProps<typeof NavigationThemeProvider>['value']>

const navigationFonts = {
  regular: fonts.normal,
  medium: fonts.medium,
  bold: fonts.semibold,
  heavy: fonts.bold
} as NavigationTheme['fonts']

/** useNavigationTheme colours what the navigator itself draws, between screens. */
export function useNavigationTheme() {
  const { scheme, colors } = useTheme()
  return useMemo(
    () => ({
      dark: scheme === 'dark',
      colors: {
        primary: colors.primary,
        background: colors.background,
        card: colors.card,
        text: colors.foreground,
        border: colors.border,
        notification: colors.primary
      },
      fonts: navigationFonts
    }),
    [scheme, colors]
  )
}
