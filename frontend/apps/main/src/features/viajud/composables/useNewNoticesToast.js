import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast as sooner } from 'vue-sonner'
import { permissions } from '@main/constants/permissions'
import { useUserStore } from '@main/stores/user'
import { viajudEvents } from '../lib/events'

const DURATION_MS = 12_000

/** useNewNoticesToast tells about new court notices on any page of the app, with a link to them. */
export function useNewNoticesToast() {
  const router = useRouter()
  const userStore = useUserStore()
  const { t } = useI18n()

  const onNew = (news) => {
    if (!news?.quantidade || !userStore.can(permissions.VIAJUD_READ)) return
    const params = { count: news.quantidade, court: news.nome || news.sistema }
    sooner.success(t('viajud.newNotices', params, news.quantidade), {
      duration: DURATION_MS,
      action: {
        label: t('viajud.action.see'),
        onClick: () =>
          router.push({
            name: 'viajud-notices',
            params: { system: news.sistema },
            query: { filtro: 'novas' }
          })
      }
    })
  }

  onMounted(() => viajudEvents.on('novas', onNew))
  onBeforeUnmount(() => viajudEvents.off('novas', onNew))
}
