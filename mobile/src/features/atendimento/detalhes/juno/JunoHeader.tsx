import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { CAPSULE_PHOTO, NameCapsule } from '../../conversa/NameCapsule'
import { JUNO, personasQuery, setPersona, useJuno } from './chat'
import { JunoFace } from './JunoFace'

/** JunoHeader is the bar of the chat with Juno, as the one of a conversation. */
export function JunoHeader({
  canErase,
  onErase
}: {
  /** Undefined while there is nothing to erase. */
  canErase: boolean | undefined
  onErase: () => void
}) {
  return (
    <Header
      overThread
      leave="back"
      title={<Persona />}
      actions={
        canErase === undefined ? null : (
          <IconButton
            header
            icon="ink-eraser-outline-rounded"
            label={t('copilot.clearChat')}
            disabled={!canErase}
            onPress={onErase}
          />
        )
      }
    />
  )
}

/** Persona is who answers. When the office has assistants, a touch chooses whose way of speaking she borrows. */
function Persona() {
  const persona = useJuno((state) => state.persona)
  const { data: personas } = useQuery(personasQuery)
  const gone = !!persona && !!personas && !personas.some(({ id }) => id === persona)
  useEffect(() => {
    if (gone) setPersona(0)
  }, [gone])
  const photo = <JunoFace size={CAPSULE_PHOTO} />
  if (!personas?.length) return <NameCapsule photo={photo} name={JUNO} />
  const title = t('app.juno.persona')
  const chosen = personas.find(({ id }) => id === persona)
  return (
    <NameCapsule
      photo={photo}
      name={JUNO}
      detail={chosen ? t('app.juno.speaksAs', { name: chosen.name }) : title}
      trailing={<Icon name="unfold-more-rounded" size={14} color="mutedForeground" />}
      onPress={() =>
        void showMenu({
          title,
          items: [{ id: 0, name: JUNO }, ...personas].map(({ id, name }) => ({
            label: name,
            checked: id === persona,
            onPress: () => setPersona(id)
          }))
        })
      }
    />
  )
}
