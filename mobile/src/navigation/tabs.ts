import type { ImageSourcePropType } from 'react-native'

import { t } from '@/i18n'
import { useAgent } from '@/session/store'

interface TabSpec {
  /** The route's file in `src/app/(app)/(abas)`. */
  name: 'inicio' | 'intimacoes' | 'processos' | 'conversas' | 'mais'
  label: string
  icon: ImageSourcePropType
  activeIcon: ImageSourcePropType
  /** How the permission that opens it begins; everyone sees the one without it. */
  permission?: string
}

/** The tabs, in order. Their images come from scripts/gerar-imagens.js. */
export const tabs: TabSpec[] = [
  {
    name: 'inicio',
    label: t('viajud.nav.home'),
    icon: require('../../assets/images/abas/inicio.png'),
    activeIcon: require('../../assets/images/abas/inicio-ativa.png'),
    permission: 'viajud:read'
  },
  {
    name: 'intimacoes',
    label: t('viajud.nav.notices'),
    icon: require('../../assets/images/abas/intimacoes.png'),
    activeIcon: require('../../assets/images/abas/intimacoes-ativa.png'),
    permission: 'viajud:read'
  },
  {
    name: 'processos',
    label: t('viajud.nav.cases'),
    icon: require('../../assets/images/abas/processos.png'),
    activeIcon: require('../../assets/images/abas/processos-ativa.png'),
    permission: 'viajud:read'
  },
  {
    name: 'conversas',
    label: t('globals.terms.conversation', 2),
    icon: require('../../assets/images/abas/conversas.png'),
    activeIcon: require('../../assets/images/abas/conversas-ativa.png'),
    // Of all of them, of a team, only one's own: any of these has a list to show.
    permission: 'conversations:read'
  },
  {
    name: 'mais',
    label: t('app.nav.more'),
    icon: require('../../assets/images/abas/mais.png'),
    activeIcon: require('../../assets/images/abas/mais-ativa.png')
  }
]

/** useTabs tells which of them the person sees. */
export function useTabs() {
  const permissions = useAgent()?.permissions ?? []
  return tabs.map(({ permission, ...tab }) => ({
    ...tab,
    hidden: permission !== undefined && !permissions.some((own) => own.startsWith(permission))
  }))
}
