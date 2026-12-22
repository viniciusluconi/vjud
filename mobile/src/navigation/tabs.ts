import type { ImageSourcePropType } from 'react-native'

import { t } from '@/i18n'

interface TabSpec {
  /** The route's file in `src/app/(abas)`. */
  name: string
  label: string
  icon: ImageSourcePropType
  activeIcon: ImageSourcePropType
  /** Only for who may see the Viajud module. */
  viajud?: boolean
}

/** The tabs, in order. Their images come from scripts/gerar-imagens.js. */
export const tabs: TabSpec[] = [
  {
    name: 'inicio',
    label: t('viajud.nav.home'),
    icon: require('../../assets/images/abas/inicio.png'),
    activeIcon: require('../../assets/images/abas/inicio-ativa.png'),
    viajud: true
  },
  {
    name: 'intimacoes',
    label: t('viajud.nav.notices'),
    icon: require('../../assets/images/abas/intimacoes.png'),
    activeIcon: require('../../assets/images/abas/intimacoes-ativa.png'),
    viajud: true
  },
  {
    name: 'processos',
    label: t('viajud.nav.cases'),
    icon: require('../../assets/images/abas/processos.png'),
    activeIcon: require('../../assets/images/abas/processos-ativa.png'),
    viajud: true
  },
  {
    name: 'conversas',
    label: t('globals.terms.conversation', 2),
    icon: require('../../assets/images/abas/conversas.png'),
    activeIcon: require('../../assets/images/abas/conversas-ativa.png')
  },
  {
    name: 'mais',
    label: t('app.nav.more'),
    icon: require('../../assets/images/abas/mais.png'),
    activeIcon: require('../../assets/images/abas/mais-ativa.png')
  }
]
