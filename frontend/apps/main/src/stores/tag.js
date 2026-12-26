import { computed } from 'vue'
import { defineStore } from 'pinia'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@/composables/useEmitter'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import { createRemoteLookup, PAGE_SIZE } from '@/utils/remote-lookup'
import api from '@/api'

export const useTagStore = defineStore('tags', () => {
    const emitter = useEmitter()
    const showFetchError = (error) => {
        emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
            variant: 'destructive',
            description: handleHTTPError(error).message
        })
    }
    const lookup = createRemoteLookup({
        fetchRows: (params) => api.getTags(params),
        onError: showFetchError
    })

    const tags = lookup.rows
    const tagNames = computed(() => tags.value.map(tag => tag.name))
    const optionOf = (tag, value) => ({ label: tag.name, value, color: tag.color, icon: tag.icon })
    const tagOptions = computed(() => tags.value.map(tag => optionOf(tag, String(tag.id))))
    const searchTagNames = async (query) => (await lookup.search(query)).map(tag => optionOf(tag, tag.name))
    const searchTagOptions = async (query) => (await lookup.search(query)).map(tag => optionOf(tag, String(tag.id)))

    // Conversations bring only the names of their tags, so the color and the icon are found here.
    const looks = computed(() => {
        const found = new Map()
        for (const { id, name, color, icon } of Object.values(lookup.known.value)) {
            found.set(`name:${name}`, { color, icon })
            found.set(`id:${id}`, { color, icon })
        }
        return found
    })
    const lookOfName = (name) => looks.value.get(`name:${name}`) || {}
    const lookOfID = (id) => looks.value.get(`id:${id}`) || {}

    // A conversation can have a tag that is not on the first page.
    let others = null
    const fetchTags = async () => {
        const first = await lookup.fetchFirstPage()
        if (first?.length === PAGE_SIZE && !others) {
            others = api.getTags()
                .then(({ data }) => { lookup.remember(data.data) })
                .catch((error) => {
                    others = null
                    showFetchError(error)
                })
        }
        await others
        return first
    }

    return {
        tags,
        tagOptions,
        tagNames,
        fetchTags,
        lookOfName,
        lookOfID,
        rememberTag: (tag) => lookup.upsert([tag]),
        searchTagNames,
        searchTagOptions,
        ensureTagIDs: lookup.ensureIDs,
    }
})
