import IconCancel from '~icons/material-symbols/stop-circle-outline'
import IconCheck from '~icons/material-symbols/fact-check-outline'
import IconCopy from '~icons/material-symbols/content-copy-outline'
import IconDownload from '~icons/material-symbols/download-outline'
import IconFetch from '~icons/material-symbols/note-add-outline'
import IconFile from '~icons/material-symbols/draw-outline'
import IconGenerate from '~icons/material-symbols/edit-document-outline'
import IconLocked from '~icons/material-symbols/lock-outline'
import IconUnlocked from '~icons/material-symbols/lock-open-right-outline'
import IconView from '~icons/material-symbols/visibility-outline'
import IconWaive from '~icons/material-symbols/event-busy-outline'
import IconAnalyse from '~icons/material-symbols/find-in-page-outline'

// The icon of each action of a case (see caseActions). The lock shows how the case is now: open while
// nobody holds it, closed while someone does.
export const ACTION_ICONS = {
  gerar: IconGenerate,
  analisar: IconAnalyse,
  coletar: IconFetch,
  protocolar: IconFile,
  renunciar: IconWaive,
  zip: IconDownload,
  copiar: IconCopy,
  reservar: IconUnlocked,
  liberar: IconLocked,
  assumir: IconLocked,
  cancelar: IconCancel,
  conferir: IconCheck,
  ver: IconView
}
