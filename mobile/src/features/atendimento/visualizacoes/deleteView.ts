import { t } from '@/i18n'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { chooseList, useListChoice } from '../lista/lists'
import { deleteView } from './views'

/** askToDeleteView deletes one of the person's views, after a question. */
export async function askToDeleteView(id: number) {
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
