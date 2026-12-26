import type {
  CaseDetail,
  CourtList,
  CourtSystem,
  Notice,
  NoticeWaiver,
  Periods,
  ViajudCase,
  ViajudHome
} from '@/api/types/viajud'

// Fictitious courts, lists and cases, for the tests of the Viajud screens.

const court = (id: string, tribunal: string, fields: Partial<CourtSystem> = {}): CourtSystem => ({
  id,
  nome: `eproc (${tribunal})`,
  curto: 'eproc',
  tribunal,
  software: 'eproc',
  configurado: true,
  grupo: '',
  grau: 1,
  ...fields
})

/** Three courts with an access, one of them with its appeal court, and one without. */
export const COURTS = [
  court('projudi', 'TJPR', { nome: 'Projudi (TJPR)', curto: 'Projudi', software: 'projudi' }),
  court('eproc', 'TJPR'),
  court('eproc_tjpr_2g', 'TJPR', { grupo: 'eproc', grau: 2 }),
  court('eproc_tjsc', 'TJSC'),
  court('eproc_tjrs', 'TJRS', { configurado: false })
]

type Changes = Partial<Omit<CourtList, 'navegador' | 'auto'>> & {
  navegador?: Partial<NonNullable<CourtList['navegador']>> | null
  auto?: Partial<CourtList['auto']>
}

/** courtList is a list read without problems. */
export const courtList = ({ navegador, auto, ...fields }: Changes = {}): CourtList => ({
  atualizando: false,
  atualizado_em: '2026-12-22T16:05:00Z',
  tentativa_em: '2026-12-22T16:05:00Z',
  mensagem: '2 processo(s)',
  avisos: [],
  total: 2,
  fila: 0,
  navegador:
    navegador === null
      ? null
      : {
          configurado: true,
          suspenso: null,
          mensagem: '',
          logado: true,
          aberto: true,
          ocupado: false,
          ...navegador
        },
  auto: {
    intervalo: 60,
    janela: '07:00–20:00',
    proxima_auto: '2026-12-22T17:05:00Z',
    motivo: '',
    falhas: 0,
    na_fila: false,
    ...auto
  },
  ...fields
})

export const waiver = (fields: Partial<NoticeWaiver> = {}): NoticeWaiver => ({
  chave: 'n1',
  estado: null,
  recibo: null,
  mensagem: '',
  pode: false,
  motivo: '',
  ...fields
})

export const notice = (fields: Partial<Notice> = {}): Notice => ({
  evento: 'PROFERIDO DESPACHO DE MERO EXPEDIENTE (5 dias úteis)',
  situacao: 'cumprimento',
  data_envio: '14/12/2026',
  inicio_prazo: '16/12/2026',
  final_prazo: '23/12/2026',
  ...fields
})

/** courtCase is a case of Projudi that nobody touched yet. Its number ends with its id. */
export const courtCase = (id: number, fields: Partial<ViajudCase> = {}): ViajudCase => ({
  id,
  sistema: 'projudi',
  numero: `00012${String(id).padStart(2, '0')}-00.2026.8.16.0999`,
  presente: true,
  status: 'nova',
  mensagem: '',
  bloqueado_por: null,
  bloqueado_nome: null,
  bloqueado_em: null,
  visto_em: null,
  atualizado_em: null,
  versao: 0,
  estado_protocolo: null,
  protocolo: null,
  mensagem_protocolo: null,
  ciencia_protocolo: false,
  tem_protocolo_incerto: false,
  prazo_correndo: false,
  prazo_aberto: false,
  intimacoes: [notice()],
  somente_lista: false,
  somente_leitura: false,
  capa: { classe: 'EXECUÇÃO DE TÍTULO EXTRAJUDICIAL', juizo: '1ª VARA CÍVEL', parte: '' },
  nova_intimacao: false,
  analise_atual: false,
  tem_coleta: false,
  resumo: null,
  arquivos: [],
  tem_orientacao: false,
  pode_renunciar: false,
  estado_renuncia: null,
  mensagem_renuncia: '',
  recibos_renuncia: [],
  renuncia_atos: [waiver()],
  renuncia_na_versao: false,
  tem_renuncia_incerta: false,
  ...fields
})

export const PETITION = { tipo: 'peca_pdf', rotulo: 'PDF', nome: 'Petição.pdf', caminho: 'a.pdf' }

/** readyCase has a petition that can be filed. */
export const readyCase = (id: number, fields: Partial<ViajudCase> = {}) =>
  courtCase(id, {
    status: 'concluido',
    versao: 1,
    analise_atual: true,
    tem_coleta: true,
    arquivos: [PETITION],
    ...fields
  })

/** caseDetail is what the page of a case reads: the case, and what only its page has. */
export const caseDetail = (id: number, fields: Partial<CaseDetail> = {}): CaseDetail => ({
  ...courtCase(id),
  orientacao: '',
  resultado: {},
  assinatura: 'atual',
  protocolos: [],
  renuncias: [],
  versoes: [],
  certificado: null,
  tipos_documento: null,
  ...fields
})

const periods = (fields: Partial<Periods> = {}): Periods => ({
  hoje: 0,
  ontem: 0,
  semana: 0,
  semana_anterior: 0,
  mes: 0,
  mes_anterior: 0,
  ...fields
})

const none = { total: 0, por_sistema: null }

/** viajudHome is the summary of an office with nothing settled and nothing pending. */
export function viajudHome({
  cumpridas,
  pendentes,
  prazos,
  ...fields
}: {
  cumpridas?: Partial<ViajudHome['cumpridas']>
  pendentes?: Partial<ViajudHome['pendentes']>
  prazos?: Partial<ViajudHome['prazos']>
} & Partial<Omit<ViajudHome, 'cumpridas' | 'pendentes' | 'prazos'>> = {}): ViajudHome {
  return {
    hoje: '2026-12-22',
    cumpridas: {
      ...periods(),
      minhas: periods(),
      serie: Array.from({ length: 30 }, (_, index) => ({
        dia: new Date(Date.UTC(2026, 10, 23 + index)).toISOString().slice(0, 10),
        peticoes: 0,
        renuncias: 0
      })),
      por_sistema: {},
      ...cumpridas
    },
    recebidas: periods(),
    pendentes: {
      todas: none,
      novas: none,
      andamento: none,
      prontas: none,
      sem_peca: none,
      conferir: none,
      erro: none,
      minhas: none,
      ...pendentes
    },
    prazos: { vencido: none, hoje: none, amanha: none, semana: none, ...prazos },
    proximas: [],
    erros: [],
    listas: {
      projudi: courtList(),
      eproc: courtList(),
      eproc_tjpr_2g: courtList({ total: 1 }),
      eproc_tjsc: courtList()
    },
    sistemas: ['projudi', 'eproc', 'eproc_tjsc'],
    ...fields
  }
}
