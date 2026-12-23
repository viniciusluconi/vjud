const BASE = '/api/v1/viajud'

/** filePath is the address of a file the app or the robot made; `inline` opens it instead of downloading. */
export const filePath = (path: string, { inline = false }: { inline?: boolean } = {}) =>
  `${BASE}/arquivos?caminho=${encodeURIComponent(path)}${inline ? '&ver=1' : ''}`

/** documentPath is the address of a document of the case files. */
export const documentPath = (caseId: number, name: string) =>
  `${BASE}/processos/${caseId}/documentos?nome=${encodeURIComponent(name)}`
