import type { Stack } from 'expo-router'
import type { ComponentProps } from 'react'

import { useTheme } from '@/theme'

type ScreenOptions = Exclude<ComponentProps<typeof Stack.Screen>['options'], Function>

/** A form, over the screen that opened it. */
const sheet: ScreenOptions = { presentation: 'modal' }
/** The review of an order to a court: no gesture closes it by accident, and none sends it. */
const order: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }
/** A file over the whole screen. */
const viewer: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }

/** Something on it is pulled aside, such as a message to answer it: only the edge of the screen goes back. */
const pulled: ScreenOptions = { fullScreenGestureEnabled: false }

export interface ScreenSpec {
  /** The permission the server asks for what the screen reads or changes. With a `*`, any that begins like it. */
  needs?: string
  options?: ScreenOptions
}

// Of everyone, of a team or only one's own: any of these has conversations to read.
const CONVERSATIONS = 'conversations:read*'

/** Every screen over the tabs, by the name of its file in `src/app/(app)`. */
export const screens: Record<string, ScreenSpec> = {
  // No tab nor menu leads to the list of cases, by the office's choice: only links do.
  processos: { needs: 'viajud:read' },
  'processo/[id]': { needs: 'viajud:read' },
  calculo: { needs: 'viajud:read' },
  aprendizado: { needs: 'viajud:read' },
  'cadastrar-processo': { needs: 'viajud:write', options: sheet },
  'protocolo/projudi': { needs: 'viajud:file', options: order },
  'protocolo/eproc': { needs: 'viajud:file', options: order },
  'renuncia/projudi': { needs: 'viajud:file', options: order },
  'renuncia/eproc': { needs: 'viajud:file', options: order },
  'conferencia/[id]': { needs: 'viajud:read', options: viewer },

  'conversa/[uuid]': { needs: CONVERSATIONS, options: pulled },
  'conversa/detalhes': { needs: CONVERSATIONS },
  'conversa/midia': { needs: CONVERSATIONS },
  'conversa/busca': { needs: 'messages:read' },
  'conversa/nova': { needs: 'conversations:write' },
  'conversa/juno': { needs: CONVERSATIONS },
  'assistente/[id]': { needs: 'conversations:read_all', options: pulled },
  // Juno only sees and does what the person may: it is there for everyone.
  'juno/index': { options: pulled },
  'juno/dados': {},
  'juno/arquivos': {},
  'juno/busca': {},
  'juno/favoritas': {},
  midias: { needs: 'messages:read' },
  // It only offers the kinds of result the person may read.
  busca: {},
  'nova-conversa': { needs: 'conversations:write', options: sheet },
  visualizacao: { needs: 'view:manage', options: sheet },

  'contatos/index': { needs: 'contacts:read_all' },
  'contatos/[id]': { needs: 'contacts:read' },
  'contatos/novo': { needs: 'contacts:write', options: sheet },
  'contatos/editar': { needs: 'contacts:write', options: sheet },

  arquivo: { options: viewer },
  midia: { options: { ...viewer, animation: 'fade' } },

  notificacoes: { options: pulled },
  'conta/avisos': {},
  'conta/perfil': {},
  'conta/aparelhos': {},
  'conta/licencas': {},
  'conta/licenca': {}
}

/** The tabs, in the same way. */
export const tabNeeds = {
  inicio: 'viajud:read',
  intimacoes: 'viajud:read',
  conversas: CONVERSATIONS,
  mais: undefined
} satisfies Record<string, string | undefined>

/** mayOpen tells whether who has these permissions sees what needs one. */
export function mayOpen(needs: string | undefined, permissions: string[] = []) {
  if (!needs) return true
  return needs.endsWith('*')
    ? permissions.some((own) => own.startsWith(needs.slice(0, -1)))
    : permissions.includes(needs)
}

/** useScreenOptions is what every stack of screens has in common. */
export function useScreenOptions() {
  const { scheme, colors } = useTheme()
  return {
    headerShown: false,
    contentStyle: { backgroundColor: colors.background },
    // Inside a navigator each screen answers for the iPhone's status bar.
    statusBarStyle: scheme === 'dark' ? 'light' : 'dark'
  } as const
}
