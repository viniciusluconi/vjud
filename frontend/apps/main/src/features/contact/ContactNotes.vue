<template>
  <div class="w-full space-y-4 relative">
    <!-- Header -->
    <!-- In the conversation's contact panel the title is a section heading, as in WhatsApp. -->
    <div class="flex items-center justify-between" :class="compact ? 'min-h-8 gap-2' : 'mb-4'">
      <span :class="compact ? 'text-sm font-semibold tracking-label text-muted-foreground' : 'ui-heading'">
        {{ $t('globals.terms.note', 2) }}
      </span>
      <Button
        type="button"
        :variant="compact ? 'ghost' : 'outline'"
        size="sm"
        @click="startAddingNote"
        v-if="!isAddingNote && !isLoading && (notes.length !== 0 || compact) && userStore.can('contact_notes:write')"
      >
        <IconAdd />
        {{ $t('contact.newNote') }}
      </Button>
    </div>

    <div
      v-if="isLoading"
      class="flex items-center justify-center"
      :class="compact ? 'py-4' : 'h-52'"
    >
      <Spinner :absolute="false" />
    </div>

    <!-- Note input -->
    <div v-if="isAddingNote && userStore.can('contact_notes:write')">
      <form @submit.prevent="addOrUpdateNote" @keydown.ctrl.enter="addOrUpdateNote">
        <div class="space-y-4">
          <div class="h-52 min-h-52 rounded-lg border border-input p-2 transition-colors focus-within:border-primary">
            <Editor
              v-model:htmlContent="newNote"
              @update:htmlContent="(value) => (newNote = value)"
              :auto-focus="askedForForm"
              :placeholder="t('editor.hint.newLineSend')"
            />
          </div>
          <div class="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="outline" @click="cancelAddNote">
              {{ $t('globals.messages.cancel') }}
            </Button>
            <Button type="submit" :disabled="!hasContent(newNote) || isSaving" :isLoading="isSaving">
              {{ $t('contact.saveNote') }}
            </Button>
          </div>
        </div>
      </form>
    </div>

    <!-- Notes card list -->
    <div class="space-y-4">
      <Card
        v-for="note in visibleNotes"
        :key="note.id"
        class="overflow-hidden rounded-lg border-transparent bg-private"
      >
        <!-- Header -->
        <CardHeader :class="compact ? 'p-3 pb-2' : 'px-4 pb-2 pt-3'">
          <div class="flex items-center justify-between">
            <div class="flex items-center" :class="compact ? 'space-x-2 min-w-0' : 'space-x-3'">
              <Avatar :class="compact ? 'size-6' : 'size-10'">
                <AvatarImage :src="note.avatar_url" />
                <AvatarFallback :name="`${note.first_name || ''} ${note.last_name || ''}`" />
              </Avatar>
              <div v-if="compact" class="flex items-center gap-1.5 min-w-0 text-xs">
                <span class="truncate font-semibold text-foreground">
                  {{ note.first_name }} {{ note.last_name }}
                </span>
                <span class="text-muted-foreground">·</span>
                <span class="text-muted-foreground truncate" :title="formatDate(note.created_at)">
                  {{ relativeDate(note.created_at) }}
                </span>
              </div>
              <div v-else>
                <p class="text-sm font-semibold leading-5 text-foreground">
                  {{ note.first_name }} {{ note.last_name }}
                </p>
                <p class="text-xs leading-4 text-muted-foreground">{{ formatDate(note.created_at) }}</p>
              </div>
            </div>
            <!-- Allow owner and `Admin` to delete any note -->
            <DropdownMenu
              v-if="
                (userStore.can('contact_notes:delete') && note.user_id === userStore.userID) ||
                userStore.hasAdminRole
              "
            >
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="-mr-1"
                >
                  <IconMoreVert />
                  <span class="sr-only">{{ $t('globals.terms.openMenu') }}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem @click="promptDeleteNote(note.id)">
                  <IconDelete aria-hidden="true" />
                  {{ $t('contact.deleteNote') }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>

        <!-- Note content -->
        <CardContent :class="compact ? 'px-3 pb-3 pt-0' : 'px-4 pb-4 pt-0'">
          <Letter
            :html="note.note"
            :allowedSchemas="['cid', 'https', 'http', 'mailto']"
            class="whitespace-pre-wrap text-sm native-html"
          />
        </CardContent>
      </Card>
      <!-- Load more notes -->
      <div v-if="compact && notes.length > NOTES_LIMIT && !showAll" class="flex justify-center pt-2">
       <Button variant="ghost" size="sm" @click="showAll = true">
         {{ $t('globals.terms.loadMore') }} ({{ notes.length - NOTES_LIMIT }})
       </Button>
      </div>
    </div>

    <AlertDialog :open="deleteDialogOpen" @update:open="(v) => (deleteDialogOpen = v)">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ $t('globals.messages.areYouAbsolutelySure') }}</AlertDialogTitle>
          <AlertDialogDescription>{{ $t('contact.deleteNoteConfirmation') }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" @click="confirmDeleteNote">
            {{ $t('globals.messages.delete') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <!-- No notes message -->
    <template v-if="showEmpty">
      <div v-if="compact" class="text-center text-sm text-muted-foreground py-4">
        {{ $t('contact.notes.empty') }}
      </div>
      <div v-else class="mt-6 p-10 text-center">
        <div class="flex flex-col items-center">
          <h3 class="ui-heading mt-2">
            {{ $t('contact.notes.empty') }}
          </h3>
          <p class="mt-1 text-sm text-muted-foreground max-w-sm mx-auto">
            {{ $t('contact.notes.help') }}
          </p>
          <Button
            v-if="userStore.can('contact_notes:write')"
            variant="outline"
            class="mt-3"
            @click="startAddingNote"
          >
            <IconAdd />
            {{ $t('contact.addNote') }}
          </Button>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
const notesCache = new Map()
// Notes being written, by contact: they wait while another contact is on screen.
const noteDrafts = new Map()
</script>

<script setup>
import { ref, watch, computed, onMounted, onUnmounted } from 'vue'
import { format, formatDistanceToNow } from 'date-fns'
import { Button } from '@shared-ui/components/ui/button'
import { Card, CardHeader, CardContent } from '@shared-ui/components/ui/card'
import { Avatar, AvatarImage, AvatarFallback } from '@shared-ui/components/ui/avatar'
import { Spinner } from '@shared-ui/components/ui/spinner'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@shared-ui/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import Editor from '@main/components/editor/ConversationEditor.vue'
import { useI18n } from 'vue-i18n'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS, CONTACT_ACTIONS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { getTextFromHTML } from '@shared-ui/utils/string.js'
import { useUserStore } from '@main/stores/user'
import { Letter } from 'vue-letter'
import api from '@main/api'

const props = defineProps({ contactId: Number, compact: { type: Boolean, default: false } })

const { t } = useI18n()
const emitter = useEmitter()
const userStore = useUserStore()

const notes = ref([])
const isAddingNote = ref(false)
const newNote = ref('')
// A note left halfway opens by itself, and must not take the keyboard from the message being written.
const askedForForm = ref(false)
const isLoading = ref(false)
const isSaving = ref(false)
const noteToDelete = ref(null)
const deleteDialogOpen = ref(false)
const NOTES_LIMIT = 10
const showAll = ref(false)
const latestFetchId = ref(0)

const fetchNotes = async (contactId = props.contactId, { useCache = true } = {}) => {
  if (!contactId) return
  const fetchId = ++latestFetchId.value

  if (useCache && notesCache.has(contactId)) {
    notes.value = notesCache.get(contactId)
    isLoading.value = false
    return
  }

  try {
    isLoading.value = true
    const { data } = await api.getContactNotes(contactId)
    if (fetchId !== latestFetchId.value) return
    notes.value = data.data
    notesCache.set(contactId, data.data)
  } catch (error) {
    if (fetchId !== latestFetchId.value) return
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    if (fetchId === latestFetchId.value) {
      isLoading.value = false
    }
  }
}

const formatDate = (date) => format(new Date(date), 'PPP p')
const relativeDate = (date) => formatDistanceToNow(new Date(date), { addSuffix: true })

// An emptied editor still holds "<p></p>".
const hasContent = (html) => Boolean(getTextFromHTML(html)) || /<img\b/i.test(html)

const startAddingNote = () => {
  askedForForm.value = true
  isAddingNote.value = true
}

const onPaletteAction = (action) => {
  if (action === CONTACT_ACTIONS.ADD_NOTE && userStore.can('contact_notes:write')) startAddingNote()
}

onMounted(() => emitter.on(EMITTER_EVENTS.CONTACT_ACTION, onPaletteAction))
onUnmounted(() => emitter.off(EMITTER_EVENTS.CONTACT_ACTION, onPaletteAction))

const cancelAddNote = () => {
  isAddingNote.value = false
  newNote.value = ''
  noteDrafts.delete(props.contactId)
}

const addOrUpdateNote = async () => {
  const targetId = props.contactId
  if (!targetId || isSaving.value || !hasContent(newNote.value)) return
  isSaving.value = true
  try {
    await api.createContactNote(targetId, { note: newNote.value })
    notesCache.delete(targetId)
    if (props.contactId === targetId) cancelAddNote()
    else noteDrafts.delete(targetId)
    await fetchNotes(props.contactId, { useCache: false })
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isSaving.value = false
  }
}

const promptDeleteNote = (noteId) => {
  noteToDelete.value = noteId
  deleteDialogOpen.value = true
}

const confirmDeleteNote = async () => {
  const noteId = noteToDelete.value
  deleteDialogOpen.value = false
  noteToDelete.value = null
  if (noteId !== null) await deleteNote(noteId)
}

const deleteNote = async (noteId) => {
  const targetId = props.contactId
  if (!targetId) return
  try {
    await api.deleteContactNote(targetId, noteId)
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    notesCache.delete(targetId)
    await fetchNotes(props.contactId, { useCache: false })
  }
}

const visibleNotes = computed(() => {
  if (!props.compact || showAll.value) return notes.value
  return notes.value.slice(0, NOTES_LIMIT)
})

const showEmpty = computed(() => notes.value.length === 0 && !isAddingNote.value && !isLoading.value)

const keepDraft = (contactId) => {
  if (!contactId || !isAddingNote.value) return
  if (hasContent(newNote.value)) noteDrafts.set(contactId, newNote.value)
  else noteDrafts.delete(contactId)
}
onUnmounted(() => keepDraft(props.contactId))

watch(() => props.contactId, (newId, oldId) => {
  latestFetchId.value++
  showAll.value = false
  keepDraft(oldId)
  askedForForm.value = false
  newNote.value = noteDrafts.get(newId) || ''
  isAddingNote.value = noteDrafts.has(newId)
  if (!newId) {
    notes.value = []
    isLoading.value = false
    return
  }
  if (!notesCache.has(newId)) notes.value = []
  fetchNotes(newId)
}, { immediate: true })
</script>
