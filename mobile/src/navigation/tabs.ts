import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import type { SFSymbol } from 'sf-symbols-typescript'
import { create } from 'zustand'

import { t } from '@/i18n'
import { useAgent } from '@/session/store'
import { mayOpen, tabNeeds } from './screens'

interface TabSpec {
  /** The route's file in `src/app/(app)/(abas)`. */
  name: keyof typeof tabNeeds
  label: string
  /** The iPhone's own symbol for it, as it is and while the tab is open. */
  icon: { default: SFSymbol; selected: SFSymbol }
}

/** The tabs, in order. */
const tabs: TabSpec[] = [
  {
    name: 'inicio',
    label: t('viajud.nav.home'),
    icon: { default: 'house', selected: 'house.fill' }
  },
  {
    name: 'intimacoes',
    label: t('viajud.nav.notices'),
    icon: { default: 'envelope', selected: 'envelope.fill' }
  },
  {
    name: 'processos',
    label: t('viajud.nav.cases'),
    icon: { default: 'folder', selected: 'folder.fill' }
  },
  {
    name: 'conversas',
    label: t('globals.terms.conversation', 2),
    icon: { default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }
  },
  {
    name: 'mais',
    label: t('globals.terms.more'),
    icon: { default: 'ellipsis', selected: 'ellipsis' }
  }
]

/** useTabs tells which of them the person sees. */
export function useTabs() {
  const permissions = useAgent()?.permissions
  return tabs.map((tab) => ({ ...tab, hidden: !mayOpen(tabNeeds[tab.name], permissions) }))
}

/** How many screens have something in the place of the tabs. */
const useTaken = create(() => ({ by: 0 }))

/** useTabsPlace takes the tabs away while the screen of one of them has something of its own there. */
export function useTabsPlace(taken: boolean) {
  const active = useIsFocused() && taken
  useEffect(() => {
    if (!active) return
    useTaken.setState(({ by }) => ({ by: by + 1 }))
    return () => useTaken.setState(({ by }) => ({ by: by - 1 }))
  }, [active])
}

/** useTabsHidden tells the bar that something is in its place. */
export const useTabsHidden = () => useTaken(({ by }) => by > 0)
