// PDF.js, loaded the first time a PDF is drawn. Its legacy build carries the newer JavaScript the
// library relies on, so browsers a few versions behind draw PDFs too. One worker reads every PDF.

// Where the build puts the files PDF.js fetches on demand (see vite.config.js).
const ASSETS = '/assets/pdfjs/'

// The largest canvas drawn, in pixels; beyond it pages are drawn at a lower density.
const MAX_CANVAS_PIXELS = 16_777_216

let loading = null
let worker = null

function loadPdfjs() {
  if (!loading) {
    loading = Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
    ]).then(([pdfjs, workerUrl]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default
      return pdfjs
    })
    // A failed load, offline say, is tried again the next time.
    loading.catch(() => (loading = null))
  }
  return loading
}

const sharedWorker = (pdfjs) => {
  if (!worker || worker.destroyed) worker = new pdfjs.PDFWorker({ name: 'pdf' })
  return worker
}

/**
 * openPdf starts reading a PDF from an address or a picked file. Its promise gives the document;
 * destroy() stops the reading and frees the document.
 *
 * @param {string | Blob} source
 * @param {{ firstPageOnly?: boolean }} [options] firstPageOnly fetches only the parts the first
 *   page needs, when the server sends parts of files.
 */
export async function openPdf(source, { firstPageOnly = false } = {}) {
  const pdfjs = await loadPdfjs()
  const params = {
    worker: sharedWorker(pdfjs),
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
    enableXfa: false
  }
  if (source instanceof Blob) {
    params.data = new Uint8Array(await source.arrayBuffer())
  } else {
    params.url = source
    if (firstPageOnly) Object.assign(params, { disableAutoFetch: true, disableStream: true })
  }
  return pdfjs.getDocument(params)
}

/** The text layer class, for selecting and finding a page's text. */
export const loadTextLayer = () => loadPdfjs().then((pdfjs) => pdfjs.TextLayer)

// The pixel density a canvas of this CSS size can take.
function canvasDensity(width, height) {
  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  const pixels = width * height * ratio * ratio
  return pixels > MAX_CANVAS_PIXELS ? ratio * Math.sqrt(MAX_CANVAS_PIXELS / pixels) : ratio
}

/**
 * drawPage draws a page on a canvas at a scale, sharp on dense screens. The canvas may be
 * smaller than the page, which then shows its top left.
 *
 * @param {object} page a PDF.js page
 * @param {HTMLCanvasElement} canvas
 * @param {number} scale CSS pixels per PDF point
 * @param {{ width: number, height: number }} [box] the canvas size in CSS pixels, the page's by default
 * @returns {{ task: object, viewport: object }} task.promise ends with the drawing, task.cancel() stops it
 */
export function drawPage(page, canvas, scale, box) {
  const viewport = page.getViewport({ scale })
  const width = box?.width ?? viewport.width
  const height = box?.height ?? viewport.height
  const ratio = canvasDensity(width, height)
  canvas.width = Math.max(1, Math.floor(width * ratio))
  canvas.height = Math.max(1, Math.floor(height * ratio))
  const task = page.render({
    canvas,
    viewport,
    transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0]
  })
  return { task, viewport }
}

// The scale that fits a page's width.
export const scaleForWidth = (page, width) => width / page.getViewport({ scale: 1 }).width

// The small images of the first pages, kept while the app is open, by attachment.
const strips = new Map()
const MAX_STRIPS = 120

// Two PDFs are read at a time, so scrolling through a long chat does not fetch them all at once.
const MAX_PARALLEL = 2
let running = 0
const queued = []
const inTurn = (job) =>
  new Promise((resolve, reject) => {
    const run = () => {
      running++
      job()
        .then(resolve, reject)
        .finally(() => {
          running--
          queued.shift()?.()
        })
    }
    running < MAX_PARALLEL ? run() : queued.push(run)
  })

/**
 * pdfStrip draws the top of a PDF's first page as WhatsApp's document bubbles show it, an image
 * `width` by `height` that the page covers from its top left, and counts the pages.
 * It gives null when the PDF cannot be read.
 *
 * @param {string} key the attachment it belongs to
 * @param {string} url
 * @returns {Promise<{ image: string, pages: number } | null>}
 */
export function pdfStrip(key, url, width = 330, height = 100) {
  if (!strips.has(key)) {
    strips.set(key, inTurn(() => drawStrip(url, width, height)).catch(() => null))
    if (strips.size > MAX_STRIPS) strips.delete(strips.keys().next().value)
  }
  return strips.get(key)
}

async function drawStrip(url, width, height) {
  const loadingTask = await openPdf(url, { firstPageOnly: true })
  try {
    const pdf = await loadingTask.promise
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    // As CSS background-size: cover does it.
    const scale = Math.max(width / base.width, height / base.height)
    const canvas = document.createElement('canvas')
    await drawPage(page, canvas, scale, { width, height }).task.promise
    return { image: canvas.toDataURL('image/jpeg', 0.85), pages: pdf.numPages }
  } finally {
    loadingTask.destroy()
  }
}
