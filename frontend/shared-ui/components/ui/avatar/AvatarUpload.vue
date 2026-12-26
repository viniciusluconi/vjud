<template>
  <div class="group relative size-[120px]" :class="{ 'opacity-70': disabled }">
    <button
      type="button"
      class="group/photo relative block size-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed"
      :disabled="disabled"
      :aria-label="label"
      @click="triggerFileInput"
    >
      <Avatar class="size-[120px]">
        <AvatarImage :src="src || ''" />
        <AvatarFallback :name="name" />
      </Avatar>
      <span
        class="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 font-semibold text-white opacity-0 transition-opacity can-hover:group-hover:opacity-100 group-focus-visible/photo:opacity-100"
        aria-hidden="true"
      >
        {{ label }}
      </span>
    </button>

    <!-- Delete Icon -->
    <button
      v-if="src"
      type="button"
      :disabled="disabled"
      class="absolute right-1 top-1 rounded-full bg-inverse p-1 text-inverse-foreground transition-opacity can-hover:opacity-0 can-hover:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
      :aria-label="t('globals.messages.removeAvatar')"
      @click="emit('remove')"
    >
      <IconClose class="size-3.5" />
    </button>

    <!-- File Input -->
    <input
      ref="fileInput"
      type="file"
      class="hidden"
      accept="image/png,image/jpeg,image/jpg"
      @change="handleChange"
    />

    <!-- Crop dialog -->
    <Dialog :open="showCropper" @update:open="!$event && closeCropper()">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t('account.cropAvatar') }}</DialogTitle>
          <DialogDescription />
        </DialogHeader>

        <VuePictureCropper
          :boxStyle="{
            width: '100%',
            height: '400px',
            backgroundColor: 'hsl(var(--muted))',
            margin: 'auto'
          }"
          :img="cropSource"
          :options="{ viewMode: 1, dragMode: 'crop', aspectRatio: 1 }"
        />

        <DialogFooter class="sm:justify-end">
          <Button type="button" variant="secondary" @click="closeCropper">
            {{ t('globals.messages.cancel') }}
          </Button>
          <Button type="button" @click="applyCrop">{{ t('globals.messages.save') }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarImage, AvatarFallback } from '.'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import VuePictureCropper, { cropper } from 'vue-picture-cropper'
import { Button } from '../button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '../dialog'

const props = defineProps({
  src: String,
  // The full name, which picks the placeholder's colour.
  name: { type: String, default: '' },
  label: {
    type: String,
    default: 'Upload'
  },
  disabled: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['upload', 'remove'])
const { t } = useI18n()
const fileInput = ref(null)
const showCropper = ref(false)
const cropSource = ref('')

function triggerFileInput() {
  if (props.disabled) return
  fileInput.value?.click()
}

function handleChange(e) {
  const file = e.target.files[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    cropSource.value = String(reader.result)
    showCropper.value = true
  }
  reader.readAsDataURL(file)
}

function closeCropper() {
  showCropper.value = false
  cropSource.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

async function applyCrop() {
  if (!cropper) return
  const blob = await cropper.getBlob()
  if (!blob) return
  emit('upload', new File([blob], 'avatar.png', { type: blob.type || 'image/png' }))
  closeCropper()
}
</script>
