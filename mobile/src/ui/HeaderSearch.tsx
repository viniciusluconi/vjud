import type { ComponentProps } from 'react'
import { View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Glass, useGlass } from './Glass'
import { SearchField } from './Input'

/**
 * HeaderSearch is a search field in the bar, in the place of the title: from iOS 26 on a piece of glass, as what is
 * beside it.
 */
export function HeaderSearch(props: Omit<ComponentProps<typeof SearchField>, 'style'>) {
  const styles = useStyles()
  const isGlass = useGlass()
  const field = (
    <SearchField
      placeholder={t('globals.terms.search')}
      {...props}
      style={isGlass ? styles.onGlass : undefined}
    />
  )
  return <View style={styles.field}>{isGlass ? <Glass>{field}</Glass> : field}</View>
}

const useStyles = createStyles(() => ({
  // The bar leaves room for the buttons at its end, and here there is none.
  field: { flex: 1, marginRight: -space(2) },
  onGlass: { backgroundColor: 'transparent' }
}))
