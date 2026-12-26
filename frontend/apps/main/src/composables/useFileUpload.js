import { ref, shallowRef, readonly } from 'vue'
import { useEmitter } from './useEmitter'
import { EMITTER_EVENTS } from '../constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '../api'

/**
 * Composable for handling file uploads
 * @param {Object} options - Configuration options
 * @param {Function} options.onFileUploadSuccess - Callback when file upload succeeds (uploadedFile, the picked File)
 * @param {Function} options.onUploadError - Optional callback when file upload fails (file, error)
 * @param {string} options.linkedModel - The linked model for the upload
 * @param {Array} options.mediaFiles - Optional external array to manage files (if not provided, internal array is used)
 */
export function useFileUpload (options = {}) {
    const {
        onFileUploadSuccess,
        onUploadError,
        linkedModel,
        mediaFiles: externalMediaFiles
    } = options

    const emitter = useEmitter()
    // Shallow, so each picked file stays itself: a finished or cancelled upload is found by identity.
    const uploadingFiles = shallowRef([])
    const isUploading = ref(false)
    const internalMediaFiles = ref([])
    // Files taken back while still uploading: their upload finishes, but they are not attached.
    const cancelledUploads = new WeakSet()
    // Every upload lands after the ones picked before it, across batches too.
    let landing = Promise.resolve()
    // Each picked file's upload: a promise of its record, null when it failed.
    const uploads = new WeakMap()

    const mediaFiles = externalMediaFiles || internalMediaFiles

    /**
     * Returns the media record or null on failure (toast fires).
     *
     * `inline: true` flags `disposition=inline` server-side; without it an
     * editor-embedded image would also surface as a downloadable attachment
     * under the message (MessageBubble filters by disposition).
     *
     * @param {File} file
     * @param {{ inline?: boolean }} opts
     */
    const upload = async (file, { inline = false } = {}) => {
        try {
            const resp = await api.uploadMedia({
                files: file,
                inline,
                linked_model: linkedModel
            })
            return resp.data.data
        } catch (error) {
            if (onUploadError) {
                onUploadError(file, error)
            } else {
                // Several files go up at once, so the notice says which one did not.
                emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
                    variant: 'destructive',
                    description: file.name
                        ? `${file.name}: ${handleHTTPError(error).message}`
                        : handleHTTPError(error).message
                })
            }
            return null
        }
    }

    /**
     * Handles the file upload process when files are selected.
     * Uploads each file to the server and adds them to the mediaFiles array.
     * @param {Event} event - The file input change event containing selected files
     */
    const handleFileUpload = (event) => {
        const files = Array.from(event.target.files)
        if (files.length === 0) return
        // Files added while others upload join them rather than replacing them.
        uploadingFiles.value = [...uploadingFiles.value, ...files]
        isUploading.value = true

        // Uploads run in parallel but land in selection order. WhatsApp sends each file as its own message in list order.
        for (const file of files) {
            const uploading = upload(file)
            uploads.set(file, uploading)
            landing = landing.then(() => uploading).then((uploadedFile) => {
                if (cancelledUploads.has(file)) return
                if (uploadedFile) {
                    if (Array.isArray(mediaFiles.value)) {
                        mediaFiles.value.push(uploadedFile)
                    } else {
                        mediaFiles.push(uploadedFile)
                    }
                    if (onFileUploadSuccess) {
                        onFileUploadSuccess(uploadedFile, file)
                    }
                }
                dropUploading(file)
            })
        }
    }

    // Two picked files can share a name, so a finished one is matched by identity.
    const dropUploading = (file) => {
        uploadingFiles.value = uploadingFiles.value.filter((f) => f !== file)
        if (uploadingFiles.value.length === 0) {
            isUploading.value = false
        }
    }

    /**
     * Takes back a file that is still uploading: it leaves the list now and is not attached when its upload ends.
     * @param {File} file
     */
    const cancelUpload = (file) => {
        cancelledUploads.add(file)
        dropUploading(file)
    }

    /** Takes back every file still uploading. */
    const cancelUploads = () => {
        uploadingFiles.value.forEach((file) => cancelledUploads.add(file))
        uploadingFiles.value = []
        isUploading.value = false
        // Nothing picked from now on has to wait for them.
        landing = Promise.resolve()
    }

    /**
     * Lets go of every file still uploading without stopping it: whoever takes them decides where each one lands.
     * @returns {{ file: File, uploaded: Promise<Object|null> }[]} in picking order
     */
    const takeUploads = () => {
        const taken = uploadingFiles.value.map((file) => ({ file, uploaded: uploads.get(file) }))
        cancelUploads()
        return taken
    }

    /**
     * Handles the file delete event.
     * Removes the file from the mediaFiles array.
     * @param {String} uuid - The UUID of the file to delete
     */
    const handleFileDelete = (uuid) => {
        if (Array.isArray(mediaFiles.value)) {
            mediaFiles.value = [
                ...mediaFiles.value.filter((item) => item.uuid !== uuid)
            ]
        } else {
            const index = mediaFiles.findIndex((item) => item.uuid === uuid)
            if (index > -1) {
                mediaFiles.splice(index, 1)
            }
        }
    }

    /**
     * Upload files programmatically (without event)
     * @param {File[]} files - Array of files to upload
     */
    const uploadFiles = (files) => {
        const mockEvent = { target: { files } }
        handleFileUpload(mockEvent)
    }

    /**
     * Clear all media files
     */
    const clearMediaFiles = () => {
        if (Array.isArray(mediaFiles.value)) {
            mediaFiles.value = []
        } else {
            mediaFiles.length = 0
        }
    }

    /**
     * Replace all media files with new files
     * @param {Array} files - Array of file objects to set
     */
    const setMediaFiles = (files) => {
        if (Array.isArray(mediaFiles.value)) {
            mediaFiles.value = files
        } else {
            mediaFiles.length = 0
            mediaFiles.push(...files)
        }
    }

    return {
        // State
        uploadingFiles: readonly(uploadingFiles),
        isUploading: readonly(isUploading),
        mediaFiles: externalMediaFiles ? readonly(mediaFiles) : readonly(internalMediaFiles),

        // Methods
        upload,
        handleFileUpload,
        handleFileDelete,
        uploadFiles,
        cancelUpload,
        cancelUploads,
        takeUploads,
        clearMediaFiles,
        setMediaFiles
    }
}
