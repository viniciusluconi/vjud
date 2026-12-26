// formatFileSize writes sizes the way WhatsApp does: "175 kB", "8,4 MB".
export function formatFileSize (bytes, locale) {
    if (!Number.isFinite(bytes) || bytes <= 0) return ''
    const units = ['B', 'kB', 'MB', 'GB']
    let value = bytes
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit++
    }
    const digits = unit >= 2 && value < 10 ? 1 : 0
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${units[unit]}`
}

const UUID_V4_RE = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i

// The name of a stored file, from its address. A file picked in this page has an address of its own, blob:, whose
// UUID means nothing to the server.
const storedUUID = (url) => (url?.startsWith('blob:') ? undefined : url?.match(UUID_V4_RE)?.[0])

export function getThumbFilepath (url) {
    const uuid = storedUUID(url)
    if (!uuid) return url
    const qIdx = url.indexOf('?')
    const query = qIdx >= 0 ? url.substring(qIdx) : ''
    return `/uploads/thumb_${uuid}${query}`
}

export function downloadUrl (url) {
    const uuid = storedUUID(url)
    return uuid ? `/uploads/${uuid}?download=1` : url
}

// startDownload saves a stored file under its own name.
export function startDownload (file) {
    if (!file?.url) return
    const link = document.createElement('a')
    link.href = downloadUrl(file.url)
    link.download = file.name || ''
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
}

// Browsers drop downloads that start together.
const DOWNLOAD_GAP_MS = 400

// startDownloads saves several stored files, one after the other.
export async function startDownloads (files) {
    for (const [index, file] of files.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS))
        startDownload(file)
    }
}

export function downloadBlobResponse (response, filename) {
    const url = URL.createObjectURL(response.data)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    // The browser may still be reading it, or asking where to save it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// Blob error bodies (from responseType: 'blob' requests) hide the JSON envelope; parse it in place so the HTTP error handler can read it.
export async function parseBlobError (err) {
    if (err.response?.data instanceof Blob) {
        try {
            err.response.data = JSON.parse(await err.response.data.text())
        } catch {
            // keep the original blob; the error handler falls back to a generic message
        }
    }
    return err
}
