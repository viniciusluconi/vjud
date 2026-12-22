import IconCancel from '~icons/material-symbols/stop-circle-outline-rounded'
import IconCheck from '~icons/material-symbols/fact-check-outline-rounded'
import IconCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconFetch from '~icons/material-symbols/note-add-outline-rounded'
import IconFile from '~icons/material-symbols/draw-outline-rounded'
import IconGenerate from '~icons/material-symbols/edit-document-outline-rounded'
import IconLocked from '~icons/material-symbols/lock-outline-rounded'
import IconUnlocked from '~icons/material-symbols/lock-open-right-outline-rounded'
import IconView from '~icons/material-symbols/visibility-outline-rounded'
import IconWaive from '~icons/material-symbols/event-busy-outline-rounded'
import IconAnalyse from '~icons/material-symbols/find-in-page-outline-rounded'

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
