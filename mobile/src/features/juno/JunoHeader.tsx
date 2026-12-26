import { router } from 'expo-router'

import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { CAPSULE_PHOTO, NameCapsule } from '../atendimento/conversa/NameCapsule'
import { JunoFace } from '../atendimento/detalhes/juno/JunoFace'
import { askToClear, askToDeleteChat, exportChat } from './actions'
import { Verified } from './Verified'

/** JunoHeader says who the conversation is with, and has what can be done to all of it. */
export function JunoHeader({ empty, onSelect }: { empty: boolean; onSelect: () => void }) {
  const openMenu = () =>
    showMenu({
      items: [
        {
          label: t('juno.info'),
          icon: 'info-outline-rounded',
          onPress: () => router.navigate(routes.junoInfo())
        },
        {
          label: t('juno.selectMessages'),
          icon: 'check-box-outline-rounded',
          disabled: empty,
          onPress: onSelect
        },
        {
          label: t('juno.export'),
          icon: 'download-rounded',
          disabled: empty,
          onPress: () => void exportChat()
        },
        'separator',
        {
          label: t('juno.clear'),
          icon: 'do-not-disturb-on-outline-rounded',
          destructive: true,
          disabled: empty,
          onPress: () => void askToClear()
        },
        {
          label: t('conversation.deleteChat'),
          icon: 'delete-outline-rounded',
          destructive: true,
          disabled: empty,
          onPress: () => void askToDeleteChat().then((deleted) => deleted && router.back())
        }
      ]
    })
  return (
    <Header
      overThread
      leave="back"
      title={
        <NameCapsule
          photo={<JunoFace size={CAPSULE_PHOTO} />}
          name={t('juno.name')}
          trailing={<Verified />}
          accessibilityHint={t('juno.info')}
          onPress={() => router.navigate(routes.junoInfo())}
        />
      }
      actions={
        <>
          <IconButton
            header
            icon="search-rounded"
            label={t('globals.terms.search')}
            disabled={empty}
            onPress={() => router.navigate(routes.junoSearch())}
          />
          <IconButton
            header
            icon="more-horiz-rounded"
            label={t('globals.messages.moreActions')}
            onPress={() => void openMenu()}
          />
        </>
      }
    />
  )
}
