import { View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'

/** Verified marks who is of the panel itself, and not a person. */
export const Verified = ({ size = 16 }: { size?: number }) => (
  <View accessible accessibilityRole="image" accessibilityLabel={t('juno.badge')}>
    <Icon name="verified-rounded" size={size} color="attachBlue" />
  </View>
)
