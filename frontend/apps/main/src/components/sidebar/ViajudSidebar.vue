<template>
  <Sidebar collapsible="offcanvas" class="sidebar-secondary">
    <SidebarSectionHeader :title="t('viajud.title')" />
    <SidebarContent>
      <MobileDrawerNav />
      <SidebarGroup>
        <SidebarMenu>
          <template v-for="item in items" :key="item.titleKey">
            <SidebarMenuItem v-if="!item.courts">
              <SidebarMenuButton :isActive="isActive(item.href)" asChild>
                <router-link
                  :to="item.href"
                  :aria-current="isActive(item.href) ? 'page' : undefined"
                >
                  <component :is="navIconFilledMap[item.icon]" aria-hidden="true" />
                  <span>{{ t(item.titleKey) }}</span>
                </router-link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            <!-- The courts are few and used all day, so their group never folds. -->
            <SidebarMenuItem v-else>
              <SidebarMenuButton asChild>
                <router-link :to="{ name: 'viajud-notices' }">
                  <component :is="navIconFilledMap[item.icon]" aria-hidden="true" />
                  <span>{{ t(item.titleKey) }}</span>
                </router-link>
              </SidebarMenuButton>
              <SidebarMenuSub class="gap-0.5">
                <SidebarMenuSubItem v-for="system in store.activeDesks" :key="system.id">
                  <SidebarMenuButton size="sm" :isActive="isOpenDesk(system.id)" asChild>
                    <router-link
                      :to="{ name: 'viajud-notices', params: { system: system.id } }"
                      :aria-current="isOpenDesk(system.id) ? 'page' : undefined"
                    >
                      <span class="truncate">{{ store.labelOf(system.id) }}</span>
                      <SidebarCountBadge
                        :count="store.totalOf(system.id)"
                        :aria-label="
                          t(
                            'viajud.count.notices',
                            { count: store.totalOf(system.id) },
                            store.totalOf(system.id)
                          )
                        "
                      />
                    </router-link>
                  </SidebarMenuButton>
                </SidebarMenuSubItem>
                <SidebarMenuSubItem v-if="store.loaded && !store.activeDesks.length">
                  <SidebarMenuButton v-if="store.agent.canManage" size="sm" asChild>
                    <router-link :to="{ name: 'viajud-courts' }">
                      <span>{{ t('viajud.court.register') }}</span>
                    </router-link>
                  </SidebarMenuButton>
                  <p v-else class="px-2 py-1.5 text-xs text-muted-foreground">
                    {{ t('viajud.home.noCourt') }}
                  </p>
                </SidebarMenuSubItem>
              </SidebarMenuSub>
            </SidebarMenuItem>
          </template>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
    <MobileDrawerFooter />
  </Sidebar>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem
} from '@shared-ui/components/ui/sidebar'
import { navIconFilledMap } from '@main/constants/navIcons'
import { viajudNavItems } from '@main/constants/navigation'
import { useUserStore } from '@main/stores/user'
import { useViajudStore } from '@main/stores/viajud'
import { filterNavItems } from '@main/utils/nav-permissions'
import MobileDrawerFooter from './MobileDrawerFooter.vue'
import MobileDrawerNav from './MobileDrawerNav.vue'
import SidebarCountBadge from './SidebarCountBadge.vue'
import SidebarSectionHeader from './SidebarSectionHeader.vue'

const route = useRoute()
const { t } = useI18n()
const store = useViajudStore()
const userStore = useUserStore()

const items = computed(() =>
  filterNavItems(viajudNavItems, userStore.can).filter((item) => item.inSidebar !== false)
)
const isActive = (href) => route.path.startsWith(href)
const isOpenDesk = (id) => route.name === 'viajud-notices' && route.params.system === id
</script>
