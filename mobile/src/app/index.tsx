import { View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { Text } from '@/ui/Text'
import { caseState } from '@web/viajud/cases'
import { officeClock } from '@web/viajud/dates'
import { titleCase } from '@web/viajud/text'

export default function Index() {
  return (
    <View>
      <Icon name="gavel-rounded" />
      <Text>
        {t('viajud.nav.home')} {titleCase('EXECUÇÃO DE TÍTULO')} {officeClock().day}{' '}
        {caseState({ status: 'nova' })}
      </Text>
    </View>
  )
}
