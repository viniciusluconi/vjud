import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import api from '@main/api/viajud'
import { permissions } from '@main/constants/permissions'
import { useUserStore } from './user'

// The courts Viajud works with and the state of their lists, shared by the sidebar and its screens.
// The server says which courts exist and which have an access; nothing here names them.
export const useViajudStore = defineStore('viajud', () => {
  const userStore = useUserStore()
  const systems = ref([])
  const lists = ref({})
  const home = ref(null)
  const loaded = ref(false)
  let homeRequest = 0

  const agent = computed(() => ({
    userId: userStore.userID,
    canWrite: userStore.can(permissions.VIAJUD_WRITE),
    canFile: userStore.can(permissions.VIAJUD_FILE),
    canManage: userStore.can(permissions.VIAJUD_MANAGE)
  }))

  // Appeal courts come on the list of their first-instance court, so they have no list of their own.
  const desks = computed(() => systems.value.filter((system) => !system.grupo))
  const activeDesks = computed(() => desks.value.filter((system) => system.configurado))
  const originsOf = (id) => [
    id,
    ...systems.value.filter((system) => system.grupo === id).map((system) => system.id)
  ]

  const systemById = (id) => systems.value.find((system) => system.id === id)

  /** labelOf names a court and its system, for titles and menus: "TJPR · Projudi". */
  const labelOf = (id) => {
    const system = systemById(id)
    return system ? `${system.tribunal} · ${system.curto || system.nome}` : id
  }
  /** nameOf names a system within a sentence, as the server writes it: "eproc (TJSC)". */
  const nameOf = (id) => systemById(id)?.nome || id
  const courtOf = (id) => systemById(id)?.tribunal || ''

  const totalOf = (id) =>
    originsOf(id).reduce((total, origin) => total + (lists.value[origin]?.total || 0), 0)

  const fetchState = async () => {
    const { data } = await api.getState()
    systems.value = data.data.sistemas || []
    if (data.data.listas) lists.value = data.data.listas
    loaded.value = true
  }

  const setLists = (value) => {
    if (value) lists.value = value
  }

  const fetchHome = async () => {
    const request = ++homeRequest
    const { data } = await api.getHome()
    if (request !== homeRequest) return
    home.value = data.data
    setLists(data.data.listas)
  }

  return {
    systems,
    lists,
    home,
    loaded,
    agent,
    desks,
    activeDesks,
    originsOf,
    systemById,
    labelOf,
    nameOf,
    courtOf,
    totalOf,
    fetchState,
    fetchHome,
    setLists
  }
})
