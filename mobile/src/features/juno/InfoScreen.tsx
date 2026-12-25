import { router } from 'expo-router'

import { useScreenQuery } from '@/api/useScreenQuery'
import { ContactPage, PHOTO } from '@/features/contatos/ContactPage'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { CardAction } from '@/ui/CardAction'
import { Group, Row } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { JunoFace } from '../atendimento/detalhes/juno/JunoFace'
import { askToClear, askToDeleteChat, exportChat } from './actions'
import { Verified } from './Verified'
import { chatQuery } from './chat'

const JUNO = { first_name: t('juno.name'), last_name: '', avatar_url: null }

/** InfoScreen is Juno's page: who it is, what the conversation has and what can be done to all of it. */
export function InfoScreen() {
  const styles = useStyles()
  const query = useScreenQuery(chatQuery)
  const empty = !query.data?.messages.length
  return (
    <ContactPage
      title={t('juno.info')}
      contact={JUNO}
      mark={<Verified size={21} />}
      photo={<JunoFace size={PHOTO} />}
      buttons={
        <CardAction
          icon="search-rounded"
          label={t('globals.terms.search')}
          disabled={empty}
          onPress={() => router.navigate(routes.junoSearch())}
        />
      }
      query={query}
      refresh={query.refetch}
    >
      <Group>
        <Text color="mutedForeground" style={styles.about}>
          {t('juno.about')}
        </Text>
      </Group>
      <Group icons>
        <Row
          chevron
          icon="perm-media-outline-rounded"
          title={t('juno.files')}
          onPress={() => router.navigate(routes.junoFiles())}
        />
        <Row
          chevron
          icon="star-outline-rounded"
          title={t('juno.starredMessages')}
          onPress={() => router.navigate(routes.junoStarred())}
        />
      </Group>
      <Group icons>
        <Row
          icon="download-rounded"
          title={t('juno.export')}
          disabled={empty}
          onPress={() => void exportChat()}
        />
        <Row
          destructive
          icon="do-not-disturb-on-outline-rounded"
          title={t('juno.clear')}
          disabled={empty}
          onPress={() => void askToClear()}
        />
        <Row
          destructive
          icon="delete-outline-rounded"
          title={t('conversation.deleteChat')}
          disabled={empty}
          // The conversation, under this page, goes too.
          onPress={() => void askToDeleteChat().then((deleted) => deleted && router.dismiss(2))}
        />
      </Group>
    </ContactPage>
  )
}

const useStyles = createStyles(() => ({
  about: { paddingHorizontal: space(5), paddingVertical: space(4) }
}))
