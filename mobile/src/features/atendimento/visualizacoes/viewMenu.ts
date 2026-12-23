import { router } from 'expo-router'

import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { confirm, type MenuItem } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { chooseList, useListChoice } from '../lista/lists'
import { deleteView } from './views'

/** viewMenu is what the person may do to one of their own views. */
export const viewMenu = (id: number): MenuItem[] => [
  {
    label: t('app.view.edit'),
    icon: 'edit-outline-rounded',
    onPress: () => router.navigate(routes.view(id))
  },
  {
    label: t('app.view.delete'),
    icon: 'delete-outline-rounded',
    destructive: true,
    onPress: () => void askToDelete(id)
  }
]

async function askToDelete(id: number) {
  const sure = await confirm({
    title: t('globals.messages.areYouAbsolutelySure'),
    description: t('confirm.deleteView'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })
  if (!sure) return
  try {
    await deleteView(id)
    const { list } = useListChoice.getState()
    if (list?.kind === 'view' && list.id === id) chooseList(null)
    toast.success(t('globals.messages.deletedSuccessfully'))
  } catch (error) {
    toast.error(error)
  }
}
