import { router } from 'expo-router'

import { t } from '@/i18n'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { Header } from '@/ui/Header'
import { Group, Row } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList, ScrollView } from '@/ui/scroll'
import { Text } from '@/ui/Text'
import { appLicence, licences } from './licencas.generated'

/** The code this build was made from, which the AGPL has the app offer. */
const SOURCE = `https://github.com/viniciusluconi/vjud/tree/${process.env.EXPO_PUBLIC_CODIGO || 'main'}`

const APP = 'AGPL-3.0'

/** LicencesScreen says under which terms the app is given, where its code is, and what is in it from others. */
export function LicencesScreen() {
  const styles = useStyles()
  return (
    <Screen header={<Header title={t('app.licences.title')} leave="back" />}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.about}>{t('app.licences.about')}</Text>
        <Group>
          <Row
            title={t('app.licences.own')}
            chevron
            onPress={() => router.navigate(routes.licence(APP))}
          />
          <Row title={t('app.licences.source')} chevron onPress={() => void openLink(SOURCE)} />
        </Group>
        <Group title={t('app.licences.others')}>
          {Object.keys(licences).map((name) => (
            <Row
              key={name}
              title={name}
              chevron
              onPress={() => router.navigate(routes.licence(name))}
            />
          ))}
        </Group>
      </ScrollView>
    </Screen>
  )
}

/** LicenceScreen is the text of one of them, by paragraph: the iPhone does not draw a text as long as the AGPL. */
export function LicenceScreen({ name }: { name: string }) {
  const styles = useStyles()
  const text = name === APP ? appLicence : (licences[name] ?? '')
  return (
    <Screen header={<Header title={name} leave="back" />}>
      <FlatList
        data={text.split(/\n\s*\n/)}
        keyExtractor={(_, index) => String(index)}
        renderItem={({ item }) => (
          <Text size="xs" selectable>
            {/* The files break their lines at the width of a page. */}
            {item.replace(/^ +/gm, '').replace(/\n(?=[a-z("])/g, ' ')}
          </Text>
        )}
        contentContainerStyle={styles.text}
      />
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  page: { gap: space(6), padding: space(4) },
  about: { paddingHorizontal: space(5) },
  text: { gap: space(3), padding: space(4) }
}))
