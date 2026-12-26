#!/usr/bin/env node
// Fake court robot. It answers what robo/app answers and writes the same records to the same database, so
// the server and the screens cannot tell the difference. It never talks to a court: every request it makes
// goes to the server and the database given on the command line.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { Canvas } from './arquivos.mjs'
import { GraphApi, startMailServer } from './canais.mjs'
import {
  DEFAULTS,
  Database,
  ROBOT_TOKEN,
  brDate,
  brDateTime,
  businessDay,
  lit,
  noticeKey,
  readArgs,
  sha256,
  signature,
  sleep
} from './comum.mjs'
import { packageFiles, refreshPackage, simplePackage, writeDocument } from './documentos.mjs'

/**
 * What happens to a filing or a waiver, by the last two digits of the case's sequential number (the seven
 * digits before the hyphen: 0001291-00.2026.8.16.0999 ends in 91). Any other case succeeds.
 */
export const SCENARIOS = {
  91: 'recusa', // refused at once: nothing is recorded
  92: 'incerto', // the court's answer is lost: someone has to check it
  93: 'lento', // the answer to the order takes longer than iOS waits by itself; it goes through afterwards
  94: 'queda', // the connection drops with the order already recorded; it goes through anyway
  95: 'falha' // fails before anything is sent; in an eproc waiver, because of PDFs left in the selection
}
export const scenarioOf = (number) => SCENARIOS[Number(number.slice(5, 7))] || 'sucesso'

const SLOW_MS = 75_000
const STEP_MS = 1500

const NAMES = [
  ['projudi', 'Projudi (TJPR)', 'TJPR', 'projudi'],
  ['eproc', 'eproc (TJPR)', 'TJPR', 'eproc'],
  ['eproc_tjsc', 'eproc (TJSC)', 'TJSC', 'eproc'],
  ['eproc_tjrs', 'eproc (TJRS)', 'TJRS', 'eproc'],
  ['eproc_jfpr', 'eproc (JFPR)', 'JFPR', 'eproc'],
  ['eproc_jfsc', 'eproc (JFSC)', 'JFSC', 'eproc'],
  ['eproc_jfrs', 'eproc (JFRS)', 'JFRS', 'eproc'],
  ['eproc_tjpr_2g', 'eproc (TJPR)', 'TJPR', 'eproc', 'eproc'],
  ['eproc_tjsc_2g', 'eproc (TJSC)', 'TJSC', 'eproc', 'eproc_tjsc'],
  ['eproc_tjrs_2g', 'eproc (TJRS)', 'TJRS', 'eproc', 'eproc_tjrs'],
  ['eproc_trf4_2g', 'eproc (TRF4)', 'TRF4', 'eproc', null]
]
const NOT_CONFIGURED = ['eproc_jfsc', 'eproc_jfrs', 'eproc_tjsc_2g', 'eproc_tjrs_2g']
const DOWN = 'O eproc do TJSC está fora do ar no momento. Tente de novo mais tarde.'
const LOGIN_REFUSED = 'O TJRS recusou o usuário ou a senha.'

// The lists of robo/app/protocolo.py and eproc.py.
const PROJUDI_TYPES = {
  alvara: 'PETIÇÃO - REQUERIMENTO DE ALVARÁ DE LEVANTAMENTO DE VALORES',
  cancelamento_audiencia: 'PETIÇÃO - SOLICITAÇÃO DE CANCELAMENTO DE AUDIÊNCIA',
  manifestacao: 'PETIÇÃO - MANIFESTAÇÃO DA PARTE'
}
const PROJUDI_CATALOG = {
  '581:1': 'JUNTADA DE PETIÇÃO DE MANIFESTAÇÃO DA PARTE',
  '581:2': 'JUNTADA DE PETIÇÃO DE REQUERIMENTO DE ALVARÁ DE LEVANTAMENTO DE VALORES',
  '581:3': 'JUNTADA DE PETIÇÃO DE REQUERIMENTO DE PENHORA',
  '581:4': 'JUNTADA DE PETIÇÃO DE CÁLCULO/PLANILHA DE DÉBITO',
  '581:5': 'JUNTADA DE PETIÇÃO DE INDICAÇÃO DE ENDEREÇO',
  '581:6': 'JUNTADA DE PETIÇÃO DE IMPUGNAÇÃO',
  '581:7': 'JUNTADA DE PETIÇÃO DE ACORDO',
  '581:8': 'JUNTADA DE PETIÇÃO DE DESISTÊNCIA DA AÇÃO'
}
const EPROC_EVENTS = [
  'PETIÇÃO',
  'PETIÇÃO - JUNTADA DE DOCUMENTO',
  'PETIÇÃO - EMENDA A INICIAL',
  'EXECUÇÃO/CUMPRIMENTO DE SENTENÇA',
  'PETIÇÃO - IMPUGNAÇÃO AOS CÁLCULOS',
  'PETIÇÃO - ACEITA PROPOSTA DE ACORDO',
  'TERMO DE ACORDO',
  'CONTESTAÇÃO',
  'RÉPLICA',
  'ALEGAÇÕES FINAIS',
  'CONTRARRAZÕES',
  'EMBARGOS DE DECLARAÇÃO',
  'IMPUGNAÇÃO AO CUMPRIMENTO DE SENTENÇA',
  'PETIÇÃO - PEDIDO DE RECONSIDERAÇÃO',
  'PETIÇÃO - PEDIDO DE LIMINAR/ANTECIPAÇÃO DE TUTELA',
  'PETIÇÃO - PEDIDO DE ALVARÁ DE HONORÁRIOS',
  'PETIÇÃO - PEDIDO DE INSERÇÃO DE RESTRIÇÃO NO SERASAJUD',
  'MEMORIAIS',
  'APELAÇÃO',
  'RECURSO INOMINADO',
  'AGRAVO INTERNO',
  'PROPOSTA DE CONCILIAÇÃO'
]
const EPROC_TYPES = [
  'PETIÇÃO',
  'CÁLCULOS',
  'COMPROVANTES',
  'CNPJ',
  'CONTRATO SOCIAL',
  'DECLARAÇÃO',
  'NOTA FISCAL',
  'EXTRATO',
  'PROCURAÇÃO',
  'ACORDO',
  'EMENDA DA INICIAL',
  'OUTROS'
]
const SAME_TYPE = [
  'EXECUÇÃO/CUMPRIMENTO DE SENTENÇA',
  'CONTESTAÇÃO',
  'RÉPLICA',
  'ALEGAÇÕES FINAIS',
  'CONTRARRAZÕES',
  'EMBARGOS DE DECLARAÇÃO',
  'MEMORIAIS',
  'APELAÇÃO',
  'RECURSO INOMINADO'
]
const PETITION_TYPE = {
  ...Object.fromEntries(SAME_TYPE.map((name) => [name, name])),
  'PETIÇÃO - EMENDA A INICIAL': 'EMENDA DA INICIAL',
  'PETIÇÃO - IMPUGNAÇÃO AOS CÁLCULOS': 'IMPUGNAÇÃO',
  'IMPUGNAÇÃO AO CUMPRIMENTO DE SENTENÇA': 'IMPUGNAÇÃO',
  'TERMO DE ACORDO': 'ACORDO',
  'PETIÇÃO - PEDIDO DE RECONSIDERAÇÃO': 'PEDIDO DE RECONSIDERAÇÃO'
}
const SECRECY = ['Padrão do eproc', 'Sem Sigilo (Nível 0)', 'Segredo de Justiça (Nível 1)']

const UNCERTAIN = {
  projudi: 'O envio pode ter sido concluído. Confira o movimento no Projudi antes de reenviar.',
  projudiWaiver:
    'A renúncia pode ter sido registrada. Confira o movimento no Projudi antes de tentar novamente.',
  eproc:
    'O eproc pode ter recebido a petição. Confira o evento nos autos antes de autorizar outro envio.',
  eprocWaiver:
    'O eproc pode ter registrado a renúncia. Confira o evento nos autos antes de tentar novamente.'
}

const INVALID = { detail: 'Confira os dados enviados.' }

class Refusal extends Error {
  constructor(message, status = 409) {
    super(message)
    this.status = status
  }
}

/** The logo in the signature of the e-mails, which the screens load from another address. */
const LOGO = new Canvas(192, 192, '#0b5cad')
  .rect(24, 112, 144, 14, '#ffffff', 7)
  .text('MODELO', 96, 66, 4, '#ffffff', { align: 'center' })
  .png()

const isEproc = (system) => system.startsWith('eproc')
const isSecondLevel = (system) => system.endsWith('_2g')

export class Robot {
  constructor({ db, data, server }) {
    this.db = db
    this.data = data
    this.orders = []
    this.remoteImages = 0
    this.downUntil = 0
    this.readings = new Set(['eproc_jfpr'])
    this.queues = new Map()
    this.collections = new Map()
    this.catalogs = new Map()
    this.uploads = new Map()
    this.graph = new GraphApi({ server, db })
  }

  // ------------------------------------------------------------------------------- records and state

  /** locked runs a script under the lock the robot and the server share. */
  locked(sql) {
    return this.db.exec(
      `BEGIN;\nSELECT pg_advisory_xact_lock(7605176) \\g /dev/null\nSET LOCAL search_path = viajud, public;\n${sql}\nCOMMIT;`
    )
  }

  async case(id) {
    const row = await this.db.one(`
      SELECT p.*,
        (SELECT row_to_json(t) FROM viajud.protocolos_projudi t WHERE t.processo_id = p.id AND t.assinatura = p.assinatura) AS projudi,
        (SELECT row_to_json(t) FROM viajud.protocolos_eproc t WHERE t.processo_id = p.id AND t.assinatura = p.assinatura) AS eproc,
        EXISTS (SELECT 1 FROM viajud.protocolos_eproc h WHERE h.processo_id = p.id AND h.estado = 'incerto') AS incerto,
        (SELECT coalesce(json_agg(r), '[]') FROM viajud.renuncias_projudi r WHERE r.processo_id = p.id) AS renuncias
      FROM viajud.processos p WHERE p.id = ${Number(id) || 0}`)
    if (row) row.atos = row.dados?.intimacoes || []
    return row
  }

  package(row) {
    const file = row.pasta && path.join(row.pasta, 'pacote.json')
    return file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
  }

  /** collectionMatches tells whether the case files are of the current notices, less the waived ones. */
  collectionMatches(row, { acceptWaived = true } = {}) {
    const pack = this.package(row)
    if (!pack || signature(row.sistema, pack.intimacoes || []) === row.assinatura) return true
    if (!acceptWaived || row.sistema !== 'projudi') return false
    const waived = new Set(row.renuncias.filter((r) => r.estado === 'cumprido').map((r) => r.chave))
    const left = (notices) => notices.filter((notice) => !waived.has(noticeKey(notice)))
    return (
      waived.size > 0 &&
      signature('projudi', left(pack.intimacoes)) === signature('projudi', left(row.atos))
    )
  }

  certificate() {
    return this.db.one(
      'SELECT titular, validade, digital FROM viajud.certificado_projudi WHERE id = 1'
    )
  }

  busy(system) {
    return this.readings.has(system) || Boolean(this.queues.get(system)?.size)
  }

  /** enqueue runs one job at a time in each court, as there is one browser for each. */
  enqueue(system, job) {
    const queue = this.queues.get(system) || { size: 0, tail: Promise.resolve() }
    this.queues.set(system, queue)
    queue.size++
    const run = queue.tail.then(job)
    queue.tail = run
      .catch((error) => console.error(`robô fictício: ${error.message}`))
      .finally(() => queue.size--)
    return run
  }

  browser(system) {
    const configured = !NOT_CONFIGURED.includes(system)
    const base = {
      configurado: configured,
      totp: configured && system !== 'projudi',
      url_login: '',
      aberto: false,
      logado: null,
      mensagem: '',
      ocupado: this.busy(system),
      ultimo_login: null,
      suspenso: null
    }
    if (!configured) return base
    if (system === 'eproc_tjsc') return { ...base, logado: false, mensagem: DOWN }
    if (system === 'eproc_tjrs') {
      const suspenso = {
        tipo: 'credenciais',
        mensagem: LOGIN_REFUSED,
        retomar_em: null,
        manual: true
      }
      return { ...base, logado: false, mensagem: LOGIN_REFUSED, suspenso }
    }
    const login = new Date(Date.now() - 26 * 60_000).toISOString().slice(0, 19).replace('T', ' ')
    return { ...base, aberto: true, logado: true, ultimo_login: login, sessao_confirmada: login }
  }

  async state() {
    const sistemas = {}
    for (const [id, nome, tribunal, software, grupo] of NAMES) {
      const navegador = this.browser(id)
      sistemas[id] = {
        nome,
        tribunal,
        software,
        segundo_grau: isSecondLevel(id),
        grupo: grupo ?? null,
        configurado: navegador.configurado,
        suspenso:
          id === 'eproc_tjrs'
            ? {
                tipo: 'credenciais',
                mensagem: LOGIN_REFUSED,
                desde: Date.now() / 1000 - 7200,
                seguidas: 1,
                ate: null
              }
            : null,
        ocupado: navegador.ocupado,
        atualizando: this.readings.has(id),
        fila: this.queues.get(id)?.size || 0,
        navegador
      }
    }
    return { sistemas, soffice: true, certificado: await this.certificate() }
  }

  // ------------------------------------------------------------------------------------- notice lists

  startReading(system) {
    if (!NAMES.some(([id]) => id === system)) throw new Refusal('Sistema desconhecido.', 400)
    if (NOT_CONFIGURED.includes(system)) {
      throw new Refusal('Cadastre o usuário e a senha do tribunal em Configurações.', 400)
    }
    if (this.readings.has(system)) return false
    this.readings.add(system)
    this.finishReading(system, 6000).catch((error) =>
      console.error(`robô fictício: ${error.message}`)
    )
    return true
  }

  async finishReading(system, delay) {
    await sleep(delay)
    try {
      if (system === 'eproc_tjsc') await this.readingFailed(system, DOWN)
      else if (system === 'eproc_tjrs') {
        await this.readingFailed(
          system,
          `O último login foi recusado: ${LOGIN_REFUSED} O sistema não tenta de novo sozinho, para não bloquear a conta: corrija em Configurações › Tribunais e use “Testar login”.`
        )
      } else await this.readingDone(system)
    } finally {
      this.readings.delete(system)
    }
  }

  readingFailed(system, message) {
    return this.locked(`
      INSERT INTO listas (sistema, mensagem, avisos, tentativa_em, falhas) VALUES (${lit(system)}, 'erro', ${lit([message])}, now(), 1)
      ON CONFLICT (sistema) DO UPDATE SET mensagem = excluded.mensagem, avisos = excluded.avisos,
        tentativa_em = excluded.tentativa_em, falhas = listas.falhas + 1;`)
  }

  /** readingDone brings one new case to the list, so the notice of new intimations shows. */
  async readingDone(system) {
    let insert = ''
    if (!isSecondLevel(system)) {
      const { total } = await this.db.one(
        `SELECT count(*)::int AS total FROM viajud.processos WHERE sistema = ${lit(system)} AND numero LIKE '00700%' OR sistema = ${lit(system)} AND numero LIKE '50700%'`
      )
      const { numero, dados } = newCase(system, total + 1)
      const [notice] = dados.intimacoes
      insert = `
        WITH novo AS (
          INSERT INTO processos (sistema, numero, dados, assinatura, presente, visto_em, atualizado_em, status)
          VALUES (${lit(system)}, ${lit(numero)}, ${lit(dados)}, ${lit(signature(system, dados.intimacoes))}, 1, now(), now(), 'nova')
          ON CONFLICT DO NOTHING RETURNING id
        )
        INSERT INTO intimacoes_recebidas (processo_id, sistema, chave, inicial, prazo, recebida_em)
        SELECT id, ${lit(system)}, ${lit(noticeKey(notice))}, 0, ${lit(notice.final_prazo)}, now() FROM novo;`
    }
    await this.locked(`${insert}
      INSERT INTO listas (sistema, atualizado_em, mensagem, avisos, tentativa_em, falhas)
      SELECT ${lit(system)}, now(), count(*) || ' processo(s)', '[]', now(), 0 FROM processos WHERE sistema = ${lit(system)} AND presente = 1
      ON CONFLICT (sistema) DO UPDATE SET atualizado_em = excluded.atualizado_em, mensagem = excluded.mensagem,
        avisos = excluded.avisos, tentativa_em = excluded.tentativa_em, falhas = 0;`)
  }

  // -------------------------------------------------------------------------------------- case files

  async collect(id, { modo = 'gerar', pedido }) {
    const row = await this.case(id)
    if (!row) throw new Refusal('Processo não encontrado.', 404)
    if (isSecondLevel(row.sistema)) {
      throw new Refusal('Esta origem de 2º grau está disponível somente para listagem.')
    }
    const job = { pedido: String(pedido), cancelled: false }
    this.collections.set(row.id, job)
    const name = NAMES.find(([system]) => system === row.sistema)[1]
    const steps = [
      `${name}: abrindo o processo pelo número…`,
      `${name} ${row.numero}: pedindo o processo completo ao tribunal…`,
      `${name} ${row.numero}: baixando o processo completo…`,
      `${name} ${row.numero}: separando os documentos…`,
      'Separando os documentos mais relevantes para a análise…'
    ]
    try {
      return await this.enqueue(row.sistema, async () => {
        for (const step of steps) {
          if (job.cancelled) return { ok: false, cancelado: true }
          await this.db.exec(
            `UPDATE viajud.processos SET mensagem = ${lit(step)}, atualizado_em = now() WHERE id = ${row.id};`
          )
          await sleep(STEP_MS)
        }
        const { folder, pack } = this.package(row)
          ? refreshPackage(row.pasta, row.atos)
          : this.newPackage(row)
        await this.db.exec(
          `UPDATE viajud.processos SET pasta = ${lit(folder)} WHERE id = ${row.id};`
        )
        const arquivos = modo === 'coletar' ? packageFiles(this.data, folder, row.numero) : []
        return {
          ok: true,
          documentos: pack.documentos.length,
          arquivos,
          assinatura: signature(row.sistema, row.atos)
        }
      })
    } finally {
      if (this.collections.get(row.id) === job) this.collections.delete(row.id)
    }
  }

  newPackage(row) {
    const [notice] = row.atos
    const [author = 'Parte Autora Fictícia', unit = row.dados?.capa?.juizo || 'Juízo Fictício'] =
      notice?.linhas || []
    return simplePackage(this.data, {
      system: row.sistema,
      number: row.numero,
      notices: row.atos,
      author,
      defendant: 'Parte Ré Fictícia',
      unit,
      kind: row.dados?.capa?.classe || notice?.classe || 'Procedimento do Juizado Especial Cível',
      startedAt: new Date(Date.now() - 240 * 86_400_000),
      collectedAt: new Date()
    })
  }

  cancel(id, { pedido }) {
    const job = this.collections.get(Number(id))
    const running = Boolean(job && job.pedido === String(pedido))
    if (running) job.cancelled = true
    return { ok: true, em_andamento: running }
  }

  // ---------------------------------------------------------------------------- rules of an order

  /** petitionFiles are the PDFs of the current version, in the order they are filed. */
  petitionFiles(row) {
    const files = row.arquivos || []
    const separate =
      row.resultado?._demonstrativo_separado || files.some((file) => file.tipo === 'calculo_docx')
    const out = []
    for (const [type, required] of [
      ['peca_pdf', true],
      ['calculo_pdf', separate]
    ]) {
      const found = files.filter((file) => file.tipo === type)
      if (!found.length && !required) continue
      if (found.length !== 1) {
        throw new Refusal(
          'Confira os PDFs gerados. É preciso ter uma petição e o demonstrativo quando separado.'
        )
      }
      const full = path.join(this.data, 'saida', found[0].caminho)
      if (!fs.existsSync(full)) {
        throw new Refusal(
          'Um dos PDFs da versão selecionada não está disponível. Gere novamente a peça.'
        )
      }
      out.push({ nome: found[0].nome, caminho: found[0].caminho, full })
    }
    return out
  }

  checkProjudi(row, user, order) {
    if (!row) throw new Refusal('Processo não encontrado.')
    if (row.sistema !== 'projudi') {
      throw new Refusal('O protocolo está disponível nos processos do Projudi.')
    }
    if (![null, user.id].includes(row.bloqueado_por)) {
      throw new Refusal('Outro usuário está trabalhando neste processo.')
    }
    if (order && (order.assinatura !== row.assinatura || order.versao !== row.versao)) {
      throw new Refusal(
        'A intimação ou a versão da peça mudou. Atualize o processo e confira os documentos.'
      )
    }
    const state = row.projudi?.estado
    if (row.projudi?.recibo)
      throw new Refusal(`Intimação já cumprida. Protocolo ${row.projudi.recibo}.`)
    if (state && state !== 'falhou') {
      throw new Refusal(state === 'incerto' ? UNCERTAIN.projudi : 'Protocolo em andamento.')
    }
    if (row.status !== 'concluido') {
      throw new Refusal('O protocolo exige uma peça pronta em um processo ativo.')
    }
    if (!row.assinatura || row.assinatura !== row.assinatura_gerada) {
      throw new Refusal('A intimação mudou desde a geração da peça. Confira os documentos.')
    }
    if (!row.presente && !row.projudi?.ciencia) {
      throw new Refusal('O processo saiu da lista. Atualize as intimações antes de protocolar.')
    }
    if (
      row.renuncias.some((waiver) => waiver.versao === row.versao && waiver.estado === 'cumprido')
    ) {
      throw new Refusal(
        'Esta versão da peça abrange um prazo renunciado. Atualize a lista e gere uma nova versão com os autos atualizados.'
      )
    }
    const keys = row.atos.map(noticeKey)
    if (row.renuncias.some((waiver) => waiver.estado !== 'falhou' && keys.includes(waiver.chave))) {
      throw new Refusal(
        'Existe uma renúncia registrada ou pendente de confirmação para este prazo.'
      )
    }
    if (!this.collectionMatches(row, { acceptWaived: false })) {
      throw new Refusal(
        'A coleta utilizada diverge das intimações atuais. Colete e gere a peça novamente.'
      )
    }
    return this.petitionFiles(row)
  }

  checkEproc(row, user, order) {
    if (!row || !isEproc(row.sistema)) throw new Refusal('Selecione um processo do eproc.')
    if (isSecondLevel(row.sistema)) {
      throw new Refusal('A origem de 2º grau está disponível somente para listagem.')
    }
    if (![null, user.id].includes(row.bloqueado_por)) {
      throw new Refusal('Outro usuário está trabalhando neste processo.')
    }
    if (row.incerto) throw new Refusal(UNCERTAIN.eproc)
    if (row.eproc && row.eproc.estado !== 'falhou') {
      throw new Refusal('Já existe protocolo registrado ou em andamento para esta intimação.')
    }
    if (row.status !== 'concluido' || !row.presente) {
      throw new Refusal(
        'O protocolo exige uma peça pronta em um processo ativo com prazo em aberto.'
      )
    }
    if (
      !row.assinatura ||
      row.assinatura !== row.assinatura_gerada ||
      !this.collectionMatches(row)
    ) {
      throw new Refusal(
        'As intimações mudaram desde a geração da peça. Confira a coleta e a versão.'
      )
    }
    if (order && (order.assinatura !== row.assinatura || order.versao !== row.versao)) {
      throw new Refusal('A intimação ou a versão mudou. Abra novamente a conferência.')
    }
    return this.petitionFiles(row)
  }

  /** deadlines finds, in the case files, the event of each notice still open. */
  deadlines(row) {
    const events = this.package(row)?.eventos || []
    return row.atos.map((notice) => {
      const pending = notice.situacao === 'ciencia'
      const found = events.filter(
        (event) =>
          notice.data_envio &&
          event.data === notice.data_envio &&
          /Status:\s*(ABERTO\b|AGUARD)/i.test(event.descricao)
      )
      return {
        seq: found.length === 1 ? found[0].seq : null,
        ato: notice.evento,
        data: notice.data_envio,
        fim: notice.final_prazo,
        pendente: pending
      }
    })
  }

  // ----------------------------------------------------------------------------------- Projudi filing

  async previewProjudi(ids, user) {
    const itens = []
    for (const id of new Set(ids)) {
      const row = await this.case(id)
      const item = { id, numero: row?.numero ?? null }
      try {
        const files = this.checkProjudi(row, user)
        Object.assign(item, {
          versao: row.versao,
          assinatura: row.assinatura,
          intimacoes: row.atos.length,
          tipo: suggestedType(row.resultado),
          arquivos: files.map(({ nome, caminho }) => ({ nome, caminho }))
        })
      } catch (error) {
        if (!(error instanceof Refusal)) throw error
        item.motivo = error.message
      }
      itens.push(item)
    }
    return { itens, tipos_documento: PROJUDI_TYPES, certificado: await this.certificate() }
  }

  async catalog(id, user) {
    const row = await this.case(id)
    this.checkProjudi(row, user)
    const common = { assinatura: row.assinatura, versao: row.versao }
    if (!allRead(row)) {
      return {
        tipos: PROJUDI_TYPES,
        sugestao: suggestedType(row.resultado),
        token: '',
        sem_ciencia: true,
        ...common
      }
    }
    await sleep(1500)
    const token = crypto.randomBytes(30).toString('base64url')
    this.catalogs.set(token, { id: row.id, user: user.id, ...common })
    return { tipos: PROJUDI_CATALOG, sugestao: '', token, ...common }
  }

  /** orderType checks the chosen movement and gives what is recorded of it. */
  orderType(row, user, order) {
    if (order.catalogo_token) {
      const catalog = this.catalogs.get(order.catalogo_token)
      const valid =
        catalog?.id === row.id &&
        catalog.user === user.id &&
        catalog.assinatura === row.assinatura &&
        catalog.versao === row.versao &&
        order.tipo in PROJUDI_CATALOG &&
        allRead(row)
      if (!valid) {
        throw new Refusal(
          'Selecione um tipo do catálogo atualizado do Projudi para esta versão da peça.'
        )
      }
      return JSON.stringify({
        codigo: order.tipo.split(':')[0],
        chave: order.tipo,
        nome: PROJUDI_CATALOG[order.tipo]
      })
    }
    if (allRead(row)) {
      throw new Refusal(
        'Abra a confirmação atualizada e escolha o movimento do catálogo do Projudi.'
      )
    }
    if (!(order.tipo in PROJUDI_TYPES)) {
      throw new Refusal('Selecione um movimento do catálogo do Projudi.')
    }
    return order.tipo
  }

  orderExtras(row, user, extras) {
    return (extras || []).map((extra) => {
      const upload = this.uploads.get(extra.token)
      const description = String(extra.descricao || '')
        .trim()
        .replace(/\s+/g, ' ')
      if (description.length < 3 || description.length > 120) {
        throw new Refusal('Descreva cada anexo (de 3 a 120 caracteres).')
      }
      if (!upload || upload.id !== row.id || upload.user !== user.id) {
        throw new Refusal('Um anexo expirou ou não foi recebido. Adicione o arquivo de novo.')
      }
      return {
        token: extra.token,
        descricao: description,
        arquivo: `${description}.pdf`,
        original: upload.nome,
        sha256: upload.sha256
      }
    })
  }

  async fileProjudi({ itens, digital }, user, reply) {
    if (new Set(itens.map((item) => item.id)).size !== itens.length) {
      throw new Refusal('Um processo aparece mais de uma vez no lote.', 400)
    }
    const accepted = []
    const refused = []
    for (const order of itens) {
      const row = await this.case(order.id)
      const scenario = this.count('protocolar', row, user)
      try {
        this.checkProjudi(row, user, order)
        if ((await this.certificate())?.digital !== digital) {
          throw new Refusal(
            'Confira o certificado compartilhado em Configurações e atualize a tela.'
          )
        }
        const type = this.orderType(row, user, order)
        if (typeof order.urgente !== 'boolean') {
          throw new Refusal('Confira a marcação do pedido de urgência.')
        }
        const extras = this.orderExtras(row, user, order.anexos)
        if (scenario === 'recusa') {
          throw new Refusal('O Projudi está em manutenção programada. Nada foi enviado.')
        }
        const message = 'Aguardando o navegador para assinar e protocolar.'
        await this.locked(`
          INSERT INTO protocolos_projudi (processo_id, assinatura, versao, usuario_id, titular, digital, tipo, urgente, anexos, estado, mensagem, atualizado_em)
          SELECT ${row.id}, ${lit(row.assinatura)}, ${row.versao}, ${user.id}, titular, digital, ${lit(type)}, ${order.urgente ? 1 : 0}, ${lit(JSON.stringify(extras))}, 'preparando', ${lit(message)}, now()
          FROM certificado_projudi WHERE id = 1
          ON CONFLICT (processo_id, assinatura) DO UPDATE SET versao = excluded.versao, usuario_id = excluded.usuario_id,
            titular = excluded.titular, digital = excluded.digital, tipo = excluded.tipo, urgente = excluded.urgente,
            anexos = excluded.anexos, estado = 'preparando', mensagem = excluded.mensagem, atualizado_em = excluded.atualizado_em;
          ${reserve(row.id, user.id, message)}`)
        accepted.push({ row, scenario })
      } catch (error) {
        if (!(error instanceof Refusal)) throw error
        refused.push({ id: order.id, motivo: error.message })
      }
    }
    const start = () => {
      for (const { row, scenario } of accepted) {
        this.enqueue('projudi', () => this.runProjudi(row, scenario)).catch(() => {})
      }
    }
    return reply(
      accepted.map((item) => item.scenario),
      { enfileirados: accepted.map(({ row }) => row.id), recusados: refused },
      start
    )
  }

  async runProjudi(row, scenario) {
    const where = `processo_id = ${row.id} AND assinatura = ${lit(row.assinatura)}`
    const step = (message, { opened = false, sending = false } = {}) =>
      this.locked(`
        UPDATE protocolos_projudi SET mensagem = ${lit(message)}, atualizado_em = now(), estado = '${sending ? 'enviando' : 'preparando'}'${opened ? ', ciencia = 1' : ''} WHERE ${where};
        UPDATE processos SET mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id};`)
    const finish = (state, message, receipt = null) =>
      this.locked(`
        UPDATE protocolos_projudi SET estado = ${lit(state)}, mensagem = ${lit(message)}, recibo = ${lit(receipt)}, atualizado_em = now() WHERE ${where};
        UPDATE processos SET status = 'concluido', mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id} AND status = 'protocolando';`)
    await sleep(STEP_MS)
    await step('Assinando os PDFs com o certificado da equipe.')
    await sleep(STEP_MS)
    await step('Localizando a intimação na Mesa do Advogado.')
    await sleep(STEP_MS)
    if (scenario === 'falha') {
      return finish(
        'falhou',
        'A intimação não está em Aguardando Ciência nem em Aguardando Cumprimento na Mesa do Advogado. Ela pode já ter sido cumprida; confira os autos no Projudi e atualize a lista.'
      )
    }
    if (!allRead(row)) {
      await step('Abrindo a intimação no processo selecionado.', { opened: true })
      await sleep(STEP_MS)
    }
    await step('Cumprindo o prazo e incluindo os arquivos assinados.')
    await sleep(STEP_MS)
    await step('Aguardando o número de protocolo do Projudi.', { sending: true })
    await sleep(STEP_MS)
    if (scenario === 'incerto') return finish('incerto', UNCERTAIN.projudi)
    return finish('cumprido', 'Intimação cumprida.', receiptNumber(row.id))
  }

  async receiveUpload(id, file, user) {
    const row = await this.case(id)
    if (row?.sistema !== 'projudi') throw new Refusal('Processo do Projudi não encontrado.', 400)
    if (typeof file === 'string' || !file) throw new Refusal('Envie o arquivo PDF.', 400)
    if (!/^[^/\\]{1,200}\.pdf$/i.test(file.name)) {
      throw new Refusal('Envie um arquivo PDF com nome válido.', 400)
    }
    const bytes = Buffer.from(await file.arrayBuffer())
    if (!bytes.length || bytes.length > 30 * 1024 * 1024) {
      throw new Refusal('O anexo precisa ter conteúdo e no máximo 30 MB.', 400)
    }
    if (bytes.toString('latin1', 0, 5) !== '%PDF-') {
      throw new Refusal(`“${file.name}” não é um PDF válido.`, 400)
    }
    const token = crypto.randomBytes(16).toString('hex')
    this.uploads.set(token, { id: row.id, user: user.id, nome: file.name, sha256: sha256(bytes) })
    return { token, nome: file.name, bytes: bytes.length }
  }

  // ---------------------------------------------------------------------------------- Projudi waiver

  async previewWaiver({ id, chave }, user) {
    const row = await this.case(id)
    const item = { id, numero: row?.numero ?? null }
    if (!row) return { ...item, motivo: 'Processo não encontrado.' }
    if (![null, user.id].includes(row.bloqueado_por)) {
      return { ...item, motivo: 'Outro usuário está trabalhando neste processo.' }
    }
    const reason = this.waiverObstacle(row, chave)
    if (reason) return { ...item, motivo: reason }
    const notice = row.atos.find((candidate) => noticeKey(candidate) === chave)
    const done = new Set(row.renuncias.filter((r) => r.estado === 'cumprido').map((r) => r.chave))
    const others = row.atos.filter((other) => {
      const key = noticeKey(other)
      return key !== chave && !done.has(key)
    })
    const unread =
      notice.situacao !== 'cumprimento' && !row.renuncias.some((waiver) => waiver.ciencia)
    const drafted = row.status === 'concluido'
    const depends = row.resultado?.depende_do_cliente
    return {
      ...item,
      assinatura: row.assinatura,
      versao: row.versao,
      chave,
      ato: notice,
      tem_peca: drafted,
      depende_do_cliente: depends === true,
      conferir_cliente: depends === true || (!drafted && depends !== false),
      outras_sem_ciencia: unread
        ? others.filter((other) => other.situacao !== 'cumprimento').length
        : 0,
      restantes: others.length,
      justificativa: drafted
        ? ''
        : row.resultado?.motivo_sem_peca || row.resultado?.providencia || ''
    }
  }

  waiverObstacle(row, key) {
    if (row.sistema !== 'projudi') return 'A renúncia está disponível para intimações do Projudi.'
    const known = row.renuncias.find((waiver) => waiver.chave === key)
    if (known?.estado === 'cumprido') return 'O prazo já foi renunciado.'
    if (known?.estado === 'incerto') return UNCERTAIN.projudiWaiver
    if (['preparando', 'enviando'].includes(known?.estado)) return 'Renúncia em andamento.'
    if (!row.presente && !known?.ciencia) return 'O processo saiu da lista. Atualize as intimações.'
    if (row.renuncias.some((waiver) => waiver.estado === 'incerto')) return UNCERTAIN.projudiWaiver
    if (!['concluido', 'sem_peca'].includes(row.status))
      return 'A renúncia exige uma análise concluída.'
    if (!row.versao || row.assinatura !== row.assinatura_gerada) {
      return 'A intimação mudou desde a análise. Colete e analise novamente.'
    }
    if (row.projudi && row.projudi.estado !== 'falhou') {
      return 'Já existe protocolo registrado ou em andamento para esta intimação.'
    }
    if (!row.atos.some((notice) => noticeKey(notice) === key)) {
      return 'A intimação escolhida não está mais na lista do Projudi. Atualize as intimações.'
    }
    if (!this.collectionMatches(row)) {
      return 'A coleta utilizada na análise diverge das intimações atuais. Colete e analise novamente.'
    }
    return ''
  }

  async waiveProjudi(order, user, reply) {
    const row = await this.case(order.id)
    const scenario = this.count('renunciar', row, user)
    const current = await this.previewWaiver(order, user)
    if (current.motivo) throw new Refusal(current.motivo, 400)
    if (order.versao !== current.versao || order.assinatura !== current.assinatura) {
      throw new Refusal('A análise ou as intimações mudaram. Confira a seleção novamente.', 400)
    }
    if (current.conferir_cliente && order.confirmar_pendencia_cliente !== true) {
      throw new Refusal(
        'Confira a pendência do cliente e confirme que pode renunciar a este prazo.',
        400
      )
    }
    if (scenario === 'recusa') {
      throw new Refusal('O Projudi está em manutenção programada. Nada foi enviado.', 400)
    }
    const message = 'Na fila de renúncia de prazo.'
    await this.locked(`
      INSERT INTO renuncias_projudi (processo_id, chave, assinatura, versao, ato, usuario_id, status_analise, estado, mensagem, atualizado_em)
      VALUES (${row.id}, ${lit(order.chave)}, ${lit(row.assinatura)}, ${row.versao}, ${lit(current.ato)}, ${user.id}, ${lit(current.tem_peca ? 'concluido' : 'sem_peca')}, 'preparando', ${lit(message)}, now())
      ON CONFLICT (processo_id, chave) DO UPDATE SET assinatura = excluded.assinatura, versao = excluded.versao, ato = excluded.ato,
        usuario_id = excluded.usuario_id, status_analise = excluded.status_analise, estado = 'preparando',
        mensagem = excluded.mensagem, atualizado_em = excluded.atualizado_em
        WHERE renuncias_projudi.estado = 'falhou';
      ${reserve(row.id, user.id, message)}`)
    return reply([scenario], { ok: true }, () => {
      this.enqueue('projudi', () => this.runWaiver(row, current, scenario)).catch(() => {})
    })
  }

  async runWaiver(row, waiver, scenario) {
    const where = `processo_id = ${row.id} AND chave = ${lit(waiver.chave)}`
    const unread = waiver.ato.situacao !== 'cumprimento'
    const step = (message, { opened = false, sending = false } = {}) =>
      this.locked(`
        UPDATE renuncias_projudi SET mensagem = ${lit(message)}, atualizado_em = now(), estado = '${sending ? 'enviando' : 'preparando'}'${opened ? ', ciencia = 1' : ''} WHERE ${where};
        UPDATE processos SET mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id};`)
    const finish = (state, message, receipt = null) =>
      this.locked(`
        UPDATE renuncias_projudi SET estado = ${lit(state)}, mensagem = ${lit(message)}, recibo = ${lit(receipt)}, atualizado_em = now() WHERE ${where};
        UPDATE processos SET status = ${lit(row.status)}, mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id} AND status = 'protocolando';`)
    await sleep(STEP_MS)
    await step('Localizando o prazo para renúncia na Mesa do Advogado.')
    await sleep(STEP_MS)
    if (scenario === 'falha') {
      return finish(
        'falhou',
        'O prazo selecionado não consta entre as intimações pendentes ou já lidas no Projudi. Ele pode já ter sido cumprido ou renunciado; confira os autos e atualize a lista.'
      )
    }
    await step('Abrindo a intimação selecionada para renúncia.', { opened: unread })
    await sleep(STEP_MS)
    await step('Confirmando a renúncia e aguardando o protocolo do Projudi.', { sending: true })
    await sleep(STEP_MS)
    if (scenario === 'incerto') return finish('incerto', UNCERTAIN.projudiWaiver)
    return finish('cumprido', 'Prazo renunciado.', receiptNumber(row.id))
  }

  // ------------------------------------------------------------------------------------- eproc filing

  async previewEproc(ids, user) {
    const itens = []
    for (const id of new Set(ids)) {
      const row = await this.case(id)
      const item = { id, numero: row?.numero ?? null }
      try {
        const files = this.checkEproc(row, user)
        const evento = suggestedEvent(row.resultado)
        Object.assign(item, {
          versao: row.versao,
          assinatura: row.assinatura,
          evento,
          gerados: files.map((file, index) => ({
            nome: file.nome,
            caminho: file.caminho,
            sha256: sha256(fs.readFileSync(file.full)),
            tipo: index ? 'CÁLCULOS' : PETITION_TYPE[evento] || 'PETIÇÃO'
          })),
          prazos: this.deadlines(row),
          providencia: row.resultado?.providencia || '',
          abrir: row.atos.some((notice) => notice.situacao === 'ciencia'),
          previstos: row.resultado?.documentos_anexar || []
        })
      } catch (error) {
        if (!(error instanceof Refusal)) throw error
        item.motivo = error.message
      }
      itens.push(item)
    }
    return { itens, eventos: EPROC_EVENTS, tipos: EPROC_TYPES, sigilos: SECRECY }
  }

  async eprocOptions(id, order, user) {
    const row = await this.case(id)
    this.checkEproc(row, user, order)
    if (!EPROC_EVENTS.includes(order.evento)) {
      throw new Refusal('Selecione um evento de peticionamento.')
    }
    await sleep(1800)
    const tipos = [
      ...new Set([...EPROC_TYPES.slice(0, -1), ...Object.values(PETITION_TYPE), 'OUTROS'])
    ]
    const expected = [order.evento, PETITION_TYPE[order.evento], 'PETIÇÃO'].find((type) =>
      tipos.includes(type)
    )
    return {
      eventos: EPROC_EVENTS,
      // eproc only shows a deadline after it is open.
      prazos: this.deadlines(row)
        .filter((deadline) => deadline.seq && !deadline.pendente)
        .map((deadline) => deadline.seq),
      tipos,
      sigilos: SECRECY.slice(1),
      pendentes: await this.leftInSelection(row),
      obrigatorio: !order.evento.startsWith('PETIÇÃO'),
      tipo_peca: expected || '',
      tipo_exigido: tipos.includes(order.evento) && order.evento !== 'PETIÇÃO' ? order.evento : ''
    }
  }

  /** leftInSelection is the PDF of an earlier version that a failed filing left in the court's selection. */
  async leftInSelection(row) {
    if (row.eproc?.estado !== 'falhou' || row.eproc.renuncia || row.versao < 2) return []
    const version = await this.db.one(
      `SELECT versao, arquivos FROM viajud.versoes WHERE processo_id = ${row.id} AND versao < ${row.versao} ORDER BY versao DESC LIMIT 1`
    )
    const file = version?.arquivos?.find((candidate) => candidate.tipo === 'peca_pdf')
    if (!file) return []
    const bytes = fs.readFileSync(path.join(this.data, 'saida', file.caminho))
    return [
      {
        id: String(900000 + row.id),
        nome: file.nome,
        sha256: sha256(bytes),
        versao: version.versao
      }
    ]
  }

  async fileEproc(id, form, user, reply) {
    const row = await this.case(id)
    const scenario = this.count('protocolar', row, user)
    const texts = form.getAll('pedido')
    const files = form.getAll('anexos')
    const unknown = [...form.keys()].some((key) => !['pedido', 'anexos'].includes(key))
    if (texts.length !== 1 || files.some((file) => typeof file === 'string') || unknown) {
      throw new Refusal('Confira o pedido de protocolo e os PDFs selecionados.', 400)
    }
    const order = parseEprocOrder(texts[0])
    const own = this.checkEproc(row, user, order)
    if (!EPROC_EVENTS.includes(order.evento)) {
      throw new Refusal('Selecione um evento de peticionamento disponível.')
    }
    const left = await this.leftInSelection(row)
    const replaces = order.substituir || []
    if (
      replaces.some(
        (pdf) => !left.some((known) => known.id === pdf.id && known.sha256 === pdf.sha256)
      )
    ) {
      throw new Refusal(
        'O PDF pendente não corresponde à versão anterior preservada nestes autos. Confira a seleção.'
      )
    }
    if (row.resultado?.documentos_anexar?.length) {
      const missing = order.conferencia_anexos === 'incluidos' && own.length + files.length < 2
      if (!order.conferencia_anexos || missing) {
        throw new Refusal('Confira como os documentos indicados na peça serão apresentados.')
      }
    }
    const chosen = this.deadlines(row).filter((deadline) => order.prazos.includes(deadline.seq))
    if (chosen.length !== order.prazos.length) {
      throw new Refusal('Um prazo selecionado não corresponde a uma única intimação desta versão.')
    }
    const documents = await eprocDocuments(order, own, files)
    if (scenario === 'recusa') {
      throw new Refusal('O eproc está em manutenção programada. Nada foi enviado.')
    }
    const message = 'Aguardando o navegador para peticionar no eproc.'
    await this.locked(`
      INSERT INTO protocolos_eproc (processo_id, assinatura, versao, usuario_id, evento, prazos, documentos, pasta, estado, mensagem, atualizado_em)
      VALUES (${row.id}, ${lit(row.assinatura)}, ${row.versao}, ${user.id}, ${lit(order.evento)}, ${lit(JSON.stringify(chosen))}, ${lit(JSON.stringify(documents))}, ${lit(`tmp${crypto.randomBytes(5).toString('hex')}`)}, 'preparando', ${lit(message)}, now())
      ON CONFLICT (processo_id, assinatura) DO UPDATE SET versao = excluded.versao, usuario_id = excluded.usuario_id, evento = excluded.evento,
        prazos = excluded.prazos, documentos = excluded.documentos, pasta = excluded.pasta, estado = 'preparando',
        mensagem = excluded.mensagem, atualizado_em = excluded.atualizado_em, renuncia = 0, status_analise = NULL;
      ${reserve(row.id, user.id, message)}`)
    const { id: record } = await this.eprocRecord(row)
    return reply([scenario], { ok: true, id: record }, () => {
      this.enqueue(row.sistema, () => this.runEproc(row, scenario)).catch(() => {})
    })
  }

  eprocRecord(row) {
    return this.db.one(
      `SELECT id, parados FROM viajud.protocolos_eproc WHERE processo_id = ${row.id} AND assinatura = ${lit(row.assinatura)}`
    )
  }

  /** eprocSteps gives the two writes every eproc act makes along the way. */
  eprocSteps(row, analysis = 'concluido') {
    const where = `processo_id = ${row.id} AND assinatura = ${lit(row.assinatura)}`
    return {
      step: (message, { opened = false, sending = false } = {}) =>
        this.locked(`
          UPDATE protocolos_eproc SET mensagem = ${lit(message)}, atualizado_em = now(), estado = '${sending ? 'enviando' : 'preparando'}'${opened ? ', ciencia = 1' : ''} WHERE ${where};
          UPDATE processos SET mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id};`),
      finish: (state, message, { receipt = null, extra = '' } = {}) =>
        this.locked(`
          UPDATE protocolos_eproc SET estado = ${lit(state)}, mensagem = ${lit(message)}, recibo = ${lit(receipt)}, atualizado_em = now()${extra} WHERE ${where};
          UPDATE processos SET status = ${lit(analysis)}, mensagem = ${lit(message)}, atualizado_em = now() WHERE id = ${row.id} AND status = 'protocolando';`)
    }
  }

  async runEproc(row, scenario) {
    const { step, finish } = this.eprocSteps(row)
    const unread = row.atos.some((notice) => notice.situacao === 'ciencia')
    await sleep(STEP_MS)
    await step('Localizando o processo nas listas de intimações do eproc.')
    await sleep(STEP_MS)
    if (unread) {
      await step('Abrindo a intimação no eproc (Abrir Prazo).', { opened: true })
      await sleep(STEP_MS)
      await step('Conferindo no eproc a abertura do prazo.')
      await sleep(STEP_MS)
    }
    await step('Enviando os PDFs conferidos para a seleção de documentos do eproc.')
    await sleep(STEP_MS)
    if (scenario === 'falha') {
      const opened = unread ? ' O prazo já foi aberto no eproc e está correndo.' : ''
      return finish(
        'falhou',
        `O eproc não confirmou o recebimento do PDF da petição. Nada foi protocolado.${opened}`
      )
    }
    await step('Peticionando pela sessão do advogado no eproc.', { sending: true })
    await sleep(STEP_MS)
    if (scenario === 'incerto') {
      return finish(
        'incerto',
        `${UNCERTAIN.eproc} Detalhe: A página do eproc não respondeu depois do envio.`
      )
    }
    return finish('cumprido', 'Petição protocolada no eproc.', { receipt: this.nextEvent(row) })
  }

  nextEvent(row) {
    const last = Math.max(0, ...(this.package(row)?.eventos || []).map((event) => event.seq))
    return `Evento ${last + 1 + (Math.floor(Date.now() / 1000) % 7)}`
  }

  // ------------------------------------------------------------------------------------- eproc waiver

  async previewEprocWaiver(id, user) {
    const row = await this.case(id)
    try {
      const waiver = this.eprocWaiver(row, user)
      const stuck = row.eproc?.renuncia && row.eproc.estado === 'falhou' ? row.eproc.parados : null
      return { ...waiver, parados: JSON.parse(stuck || '[]') }
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      return { id: Number(id), numero: row?.numero ?? null, motivo: error.message }
    }
  }

  eprocWaiver(row, user) {
    if (!row) throw new Refusal('Processo não encontrado.')
    if (!isEproc(row.sistema) || isSecondLevel(row.sistema)) {
      throw new Refusal('A renúncia está disponível para intimações do eproc de primeiro grau.')
    }
    if (row.incerto) throw new Refusal(UNCERTAIN.eproc)
    if (!['concluido', 'sem_peca'].includes(row.status)) {
      throw new Refusal('A renúncia exige uma análise concluída.')
    }
    if (!row.presente) {
      throw new Refusal('O processo saiu da lista do eproc. Atualize as intimações.')
    }
    if (!row.versao || !row.assinatura || row.assinatura !== row.assinatura_gerada) {
      throw new Refusal('A intimação mudou desde a análise. Colete e analise novamente.')
    }
    if (row.eproc && row.eproc.estado !== 'falhou') {
      throw new Refusal(
        'Já existe protocolo ou renúncia registrado ou em andamento para esta intimação.'
      )
    }
    if (![null, user.id].includes(row.bloqueado_por)) {
      throw new Refusal('Outro usuário está trabalhando neste processo.')
    }
    if (!this.collectionMatches(row)) {
      throw new Refusal(
        'A coleta utilizada na análise diverge das intimações atuais. Colete e analise novamente.'
      )
    }
    const prazos = this.deadlines(row)
    if (!prazos.length || prazos.some((deadline) => deadline.seq === null)) {
      throw new Refusal(
        'Os autos coletados não identificam o evento de cada prazo. Colete os autos novamente.'
      )
    }
    const drafted = row.status === 'concluido'
    const depends = row.resultado?.depende_do_cliente
    return {
      id: row.id,
      numero: row.numero,
      assinatura: row.assinatura,
      versao: row.versao,
      prazos,
      abrir: prazos.some((deadline) => deadline.pendente),
      tem_peca: drafted,
      depende_do_cliente: depends === true,
      conferir_cliente: depends === true || (!drafted && depends !== false),
      justificativa: drafted
        ? ''
        : row.resultado?.motivo_sem_peca || row.resultado?.providencia || ''
    }
  }

  async waiveEproc(id, order, user, reply) {
    const row = await this.case(id)
    const scenario = this.count('renunciar', row, user)
    checkFields(order, {
      confirmar: 'boolean',
      versao: 'number',
      assinatura: 'string',
      confirmar_pendencia_cliente: 'boolean?',
      retirar: 'array?'
    })
    if (order.confirmar !== true) throw new Refusal('Confirme a renúncia ao prazo.')
    const current = this.eprocWaiver(row, user)
    if (order.versao !== current.versao || order.assinatura !== current.assinatura) {
      throw new Refusal('A análise ou as intimações mudaram. Abra novamente a confirmação.')
    }
    if (current.conferir_cliente && order.confirmar_pendencia_cliente !== true) {
      throw new Refusal(
        'Confira a pendência do cliente e confirme que pode renunciar a este prazo.'
      )
    }
    const stuck = JSON.parse((row.eproc?.renuncia && row.eproc.parados) || '[]')
    const removes = order.retirar || []
    if (
      removes.length &&
      removes.toSorted().join() !==
        stuck
          .map((pdf) => pdf.id)
          .toSorted()
          .join()
    ) {
      throw new Refusal('A lista de PDFs parados no eproc mudou. Abra novamente a confirmação.')
    }
    if (scenario === 'recusa') {
      throw new Refusal('O eproc está em manutenção programada. Nada foi enviado.')
    }
    const message = 'Aguardando o navegador para renunciar ao prazo no eproc.'
    const kept = removes.length ? JSON.stringify(stuck) : null
    await this.locked(`
      INSERT INTO protocolos_eproc (processo_id, assinatura, versao, usuario_id, evento, prazos, documentos, pasta, estado, mensagem, atualizado_em, renuncia, status_analise, ciencia, parados)
      VALUES (${row.id}, ${lit(row.assinatura)}, ${row.versao}, ${user.id}, 'RENÚNCIA AO PRAZO', ${lit(JSON.stringify(current.prazos))}, '[]', '', 'preparando', ${lit(message)}, now(), 1, ${lit(row.status)}, 0, ${lit(kept)})
      ON CONFLICT (processo_id, assinatura) DO UPDATE SET versao = excluded.versao, usuario_id = excluded.usuario_id, evento = excluded.evento,
        prazos = excluded.prazos, documentos = '[]', pasta = '', estado = 'preparando', mensagem = excluded.mensagem,
        atualizado_em = excluded.atualizado_em, renuncia = 1, status_analise = excluded.status_analise, parados = excluded.parados, recibo = NULL
        WHERE protocolos_eproc.estado = 'falhou';
      ${reserve(row.id, user.id, message)}`)
    const { id: record } = await this.eprocRecord(row)
    return reply([scenario], { ok: true, id: record }, () => {
      this.enqueue(row.sistema, () =>
        this.runEprocWaiver(row, scenario, removes.length ? stuck : [])
      ).catch(() => {})
    })
  }

  async runEprocWaiver(row, scenario, removes) {
    const { step, finish } = this.eprocSteps(row, row.status)
    const unread = row.atos.some((notice) => notice.situacao === 'ciencia')
    await sleep(STEP_MS)
    await step('Localizando o processo nas listas de intimações do eproc.')
    await sleep(STEP_MS)
    if (unread) {
      await step('Abrindo a intimação no eproc (Abrir Prazo).', { opened: true })
      await sleep(STEP_MS)
    }
    await step('Escolhendo o evento de renúncia ao prazo no eproc.')
    await sleep(STEP_MS)
    if (scenario === 'falha' && !removes.length) {
      const opened = unread ? ' O prazo já foi aberto no eproc e está correndo.' : ''
      return finish('falhou', `${stuckMessage(STUCK_PDFS)}${opened}`, {
        extra: `, parados = ${lit(JSON.stringify(STUCK_PDFS))}`
      })
    }
    if (removes.length) {
      await step('Retirando os PDFs parados na seleção de documentos do eproc.')
      await sleep(STEP_MS)
    }
    await step('Renunciando ao prazo pela sessão do advogado no eproc.', { sending: true })
    await sleep(STEP_MS)
    if (scenario === 'incerto') {
      return finish(
        'incerto',
        `${UNCERTAIN.eprocWaiver} Detalhe: A página do eproc não respondeu depois do envio.`
      )
    }
    return finish('cumprido', `Prazo renunciado no eproc.${removedMessage(removes)}`, {
      receipt: this.nextEvent(row),
      extra: ', parados = NULL'
    })
  }

  // -------------------------------------------------------------------------------------- reconciling

  /** reconcile records what a person saw in the court's own site after an uncertain result. */
  async reconcile(kind, id, record, body, user) {
    const row = await this.case(id)
    this.count('conferir', row, user)
    const eproc = row && isEproc(row.sistema)
    const table =
      kind === 'renuncias' ? 'renuncias_projudi' : eproc ? 'protocolos_eproc' : 'protocolos_projudi'
    const current = await this.db.one(
      `SELECT * FROM viajud.${table} WHERE id = ${Number(record)} AND processo_id = ${Number(id)} AND estado = 'incerto'`
    )
    if (!current || (current.usuario_id !== user.id && !user.admin)) {
      const what = kind === 'renuncias' ? 'esta renúncia' : 'este protocolo'
      throw new Refusal(`Conferência indisponível para ${what}.`, 400)
    }
    const waived = kind === 'renuncias' || current.renuncia
    const act = waived ? 'a renúncia' : 'a petição'
    let state = 'cumprido'
    let message = waived ? 'Prazo renunciado.' : 'Intimação cumprida.'
    let receipt = null
    if (body.sem_movimento === true) {
      state = 'falhou'
      message = eproc
        ? `O usuário conferiu nos autos que ${act} não foi ${waived ? 'registrada' : 'protocolada'}.`
        : waived
          ? 'O usuário conferiu que a renúncia não foi registrada no Projudi.'
          : 'O usuário conferiu no Projudi que o movimento não foi concluído.'
    } else {
      const text = String(body.confirmacao || '').trim()
      if (eproc) {
        const event = /^(?:Evento\s+)?([1-9]\d{0,8})$/i.exec(text)
        if (!event)
          throw new Refusal(`Informe o número do evento d${act} conferida nos autos.`, 400)
        receipt = `Evento ${event[1]}`
        message = 'Evento conferido nos autos pelo usuário.'
      } else {
        receipt = (/^(?:[\s\S]{0,200}?protocolo\D{0,6})?([0-9]{6,64})[\s.!]*$/i.exec(text) || [])[1]
        if (!receipt) {
          throw new Refusal(
            'Informe o número do protocolo ou cole a mensagem de sucesso do Projudi.',
            400
          )
        }
      }
      const used = await this.db.one(
        eproc
          ? `SELECT 1 AS um FROM viajud.protocolos_eproc WHERE processo_id = ${row.id} AND recibo = ${lit(receipt)}`
          : `SELECT 1 AS um FROM viajud.protocolos_projudi WHERE recibo = ${lit(receipt)} UNION SELECT 1 FROM viajud.renuncias_projudi WHERE recibo = ${lit(receipt)}`
      )
      if (used) throw new Refusal('Este número de protocolo já foi registrado.', 400)
    }
    await this.locked(
      `UPDATE ${table} SET estado = ${lit(state)}, mensagem = ${lit(message)}, recibo = ${lit(receipt)}, atualizado_em = now() WHERE id = ${current.id};`
    )
    return { ok: true }
  }

  async register({ numero, sistema }, user) {
    const digits = String(numero || '').replace(/\D/g, '')
    const known = await this.db.one(
      `SELECT id, numero FROM viajud.processos WHERE regexp_replace(numero, '\\D', '', 'g') = ${lit(digits)} LIMIT 1`
    )
    if (known) return { id: known.id, numero: known.numero, novo: false }
    if (digits.length !== 20) throw new Refusal('Informe o número completo do processo.')
    const system = sistema || 'eproc'
    if (!isEproc(system)) {
      throw new Refusal(
        'O Projudi não tem pesquisa pelo número para processos fora da lista de intimações. Só o eproc tem.'
      )
    }
    if (this.browser(system).logado !== true) {
      throw new Refusal(
        'O acesso a este tribunal não está funcionando. Confira em Configurações › Tribunais.'
      )
    }
    await sleep(3000)
    const number = digits.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6')
    const dados = {
      url: '',
      intimacoes: [],
      capa: { classe: 'PROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL', juizo: 'Juízo Fictício' },
      cadastro: { usuario_id: user.id, em: new Date().toISOString() }
    }
    const row = await this.db.one(`
      INSERT INTO viajud.processos (sistema, numero, dados, assinatura, presente, visto_em, atualizado_em, status)
      VALUES (${lit(system)}, ${lit(number)}, ${lit(dados)}, ${lit(signature(system, []))}, 0, now(), now(), 'nova') RETURNING id, numero`)
    return { ...row, novo: true }
  }

  // ------------------------------------------------------------------------------------ order counts

  /** count notes that an order arrived, whatever becomes of it, and gives its scenario. */
  count(action, row, user) {
    const scenario = row ? scenarioOf(row.numero) : 'sucesso'
    this.orders.push({
      acao: action,
      processo_id: row?.id ?? null,
      numero: row?.numero ?? null,
      cenario: scenario,
      usuario_id: user.id,
      em: new Date().toISOString()
    })
    return scenario
  }

  summary() {
    const byCase = {}
    for (const { numero, acao } of this.orders) {
      const entry = (byCase[numero ?? 'desconhecido'] ||= { total: 0 })
      entry[acao] = (entry[acao] || 0) + 1
      entry.total++
    }
    return {
      total: this.orders.length,
      por_processo: byCase,
      pedidos: this.orders,
      imagens_remotas: this.remoteImages
    }
  }
}

// ------------------------------------------------------------------------------------- pure helpers

const allRead = (row) =>
  row.atos.length > 0 && row.atos.every((notice) => notice.situacao === 'cumprimento')

const reserve = (id, userId, message) =>
  `UPDATE processos SET status = 'protocolando', mensagem = ${lit(message)}, bloqueado_por = ${userId}, bloqueado_em = COALESCE(bloqueado_em, now()), atualizado_em = now() WHERE id = ${id};`

const receiptNumber = (id) =>
  `0000${String(id).padStart(6, '0')}${brDateTime(new Date()).replace(/\D/g, '')}`

const suggestedType = (result) =>
  result?.tipo_peticao_projudi in PROJUDI_TYPES ? result.tipo_peticao_projudi : 'manifestacao'

function suggestedEvent(result) {
  const text = `${result?.providencia || ''} ${result?.nome_arquivo || ''}`
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  if (/impugna\w* (?:aos? |os? )?calculos/.test(text)) return 'PETIÇÃO - IMPUGNAÇÃO AOS CÁLCULOS'
  if (/^(?:apresentar )?replica/.test(text)) return 'RÉPLICA'
  if (/junta\w*.{0,80}(?:document|comprov)/.test(text)) return 'PETIÇÃO - JUNTADA DE DOCUMENTO'
  if (/cumprimento de sentenca/.test(text)) return 'EXECUÇÃO/CUMPRIMENTO DE SENTENÇA'
  return 'PETIÇÃO'
}

const STUCK_PDFS = [
  {
    id: '7300412',
    nome: 'Contrato de locação assinado.pdf',
    tamanho: '412 KB',
    enviado: brDateTime(new Date(Date.now() - 3 * 86_400_000), { seconds: false }),
    processo: '5009811-00.2025.8.16.0999'
  },
  {
    id: '7300413',
    nome: 'Comprovantes de pagamento.pdf',
    tamanho: '1,2 MB',
    enviado: brDateTime(new Date(Date.now() - 3 * 86_400_000), { seconds: false }),
    processo: '5009811-00.2025.8.16.0999'
  }
]
export const stuckMessage = (pdfs) =>
  `Há PDFs pendentes na seleção de documentos do eproc: ${pdfs.map((pdf) => `“${pdf.nome}”`).join('; ')}. O eproc não aceita a renúncia com eles ali. Nada foi enviado. Para retirá-los, abra de novo Renunciar prazo no site do Viajud ou exclua-os no eproc (Movimentar/Peticionar).`
export { STUCK_PDFS }

function removedMessage(pdfs) {
  if (!pdfs.length) return ''
  const start =
    pdfs.length === 1 ? 'Um PDF parado foi retirado' : `${pdfs.length} PDFs parados foram retirados`
  return ` ${start} da seleção do eproc: ${pdfs.map((pdf) => `“${pdf.nome}”`).join('; ')}.`
}

/** checkFields is the strictness of the robot's models: every field with its type, and no other. */
function checkFields(object, shape) {
  const bad = () =>
    new Refusal('Revise o evento, os prazos e os documentos e confirme o protocolo.')
  if (!object || typeof object !== 'object' || Array.isArray(object)) throw bad()
  for (const [name, type] of Object.entries(shape)) {
    const value = object[name]
    if (value === undefined && type.endsWith('?')) continue
    const kind = Array.isArray(value) ? 'array' : typeof value
    if (kind !== type.replace('?', '')) throw bad()
  }
  if (Object.keys(object).some((name) => !(name in shape))) throw bad()
}

function parseEprocOrder(text) {
  let order
  try {
    order = JSON.parse(text)
  } catch {
    order = null
  }
  checkFields(order, {
    confirmar: 'boolean',
    assinatura: 'string',
    versao: 'number',
    evento: 'string',
    prazos: 'array',
    gerados: 'array',
    anexos: 'array',
    substituir: 'array?',
    ...(order?.conferencia_anexos == null ? {} : { conferencia_anexos: 'string' }),
    ...(order && 'conferencia_anexos' in order && order.conferencia_anexos === null
      ? { conferencia_anexos: 'object' }
      : {})
  })
  const document = { nome: 'string', tipo: 'string', sigilo: 'string', observacao: 'string?' }
  order.gerados.forEach((item) => checkFields(item, { ...document, sha256: 'string' }))
  order.anexos.forEach((item) => checkFields(item, document))
  if (order.confirmar !== true || !order.gerados.length) {
    throw new Refusal('Revise o evento, os prazos e os documentos e confirme o protocolo.')
  }
  return order
}

async function eprocDocuments(order, own, files) {
  if (own.map((file) => file.nome).join('|') !== order.gerados.map((file) => file.nome).join('|')) {
    throw new Refusal('Os PDFs gerados mudaram. Abra novamente a conferência.')
  }
  if (
    files.map((file) => file.name).join('|') !== order.anexos.map((file) => file.nome).join('|')
  ) {
    throw new Refusal('A lista de anexos recebida diverge da seleção.')
  }
  const all = [...order.gerados, ...order.anexos]
  if (new Set(all.map((file) => file.nome.toLowerCase())).size !== all.length) {
    throw new Refusal('Use PDFs com nomes distintos e sem barras ou caracteres de controle.')
  }
  const out = []
  for (const [index, item] of all.entries()) {
    const others = /^outros\b/i.test(item.tipo.trim())
    if (!item.tipo.trim() || !item.sigilo.trim()) {
      throw new Refusal('Confira o tipo e o sigilo de cada PDF.')
    }
    if (others && !item.observacao?.trim()) {
      throw new Refusal('Descreva o documento classificado como OUTROS.')
    }
    if (index >= own.length && !others) {
      throw new Refusal(
        'Os documentos adicionados do computador vão com o tipo OUTROS e a descrição.'
      )
    }
    const bytes =
      index < own.length
        ? fs.readFileSync(own[index].full)
        : Buffer.from(await files[index - own.length].arrayBuffer())
    if (bytes.toString('latin1', 0, 5) !== '%PDF-') {
      throw new Refusal('Um dos anexos não contém um PDF válido.')
    }
    const hash = sha256(bytes)
    if (index < own.length && hash !== item.sha256) {
      throw new Refusal('O conteúdo do PDF mudou. Confira a nova versão antes de protocolar.')
    }
    out.push({
      nome: item.nome,
      tipo: item.tipo.trim(),
      sigilo: item.sigilo,
      observacao: item.observacao?.trim() || '',
      sha256: hash,
      bytes: bytes.length
    })
  }
  return out
}

const NEW_PARTIES = [
  'Papelaria Exemplo Ltda',
  'Marcenaria Modelo ME',
  'Condomínio Edifício Fictício',
  'Escola Teste de Idiomas Ltda',
  'Oficina Exemplo Ltda'
]

/** newCase is the case the n-th reading of a list brings. */
function newCase(system, n) {
  const today = businessDay(0)
  const party = NEW_PARTIES[n % NEW_PARTIES.length]
  if (system === 'projudi') {
    const unit = '2ª Vara Cível de Cidade Exemplo'
    return {
      numero: `00700${String(n).padStart(2, '0')}-00.${today.getUTCFullYear()}.8.16.0999`,
      dados: {
        url: '',
        intimacoes: [
          {
            destino: 'Advogado',
            parte_juizo: `${party} ${unit}`,
            linhas: [party, unit],
            evento: 'JUNTADA DE PETIÇÃO DE CONTESTAÇÃO (15 dias úteis)',
            data_envio: brDate(today),
            ultimo_dia_ciencia: brDate(businessDay(7)),
            situacao: 'ciencia',
            inicio_prazo: '',
            final_prazo: ''
          }
        ]
      }
    }
  }
  const [court] = [{ eproc: '8.16.0999', eproc_jfpr: '4.04.7999' }[system] || '8.24.0999']
  return {
    numero: `50700${String(n).padStart(2, '0')}-00.${today.getUTCFullYear()}.${court}`,
    dados: {
      url: '',
      intimacoes: [
        {
          juizo: 'EXE02VC01',
          classe: 'PROCEDIMENTO COMUM CÍVEL',
          assunto: 'Compra e venda',
          evento: 'Expedida/certificada a intimação eletrônica - Réplica',
          prazo: '15 dias',
          data_envio: brDateTime(new Date()),
          inicio_prazo: '',
          final_prazo: '',
          situacao: 'ciencia',
          ultimo_dia_ciencia: brDate(businessDay(7))
        }
      ]
    }
  }
}

// ------------------------------------------------------------------------------------------- routes

/** routes maps "METHOD /path" to what answers it; the parts of the path come as extra arguments. */
const ROUTES = [
  ['GET', '/api/robo/estado', ({ robot }) => robot.state()],
  ['POST', '/api/robo/listas/([a-z0-9_]+)', listReading],
  ['POST', '/api/robo/processos/(\\d+)/coletar', ({ robot, body }, id) => robot.collect(id, body)],
  ['POST', '/api/robo/processos/(\\d+)/cancelar', ({ robot, body }, id) => robot.cancel(id, body)],
  ['GET', '/api/robo/processos/(\\d+)/assinatura', collectedSignature],
  ['POST', '/api/robo/processos/(\\d+)/relacionado', () => ({ numero: '', indice: [], aviso: '' })],
  ['POST', '/api/robo/processos/(\\d+)/imagens', () => ({ imagens: [] })],
  [
    'POST',
    '/api/robo/gerar',
    ({ robot, body }) => ({ codigo: 0, erro: '', arquivos: writeDocument(robot.data, body) })
  ],
  ['GET', '/api/robo/config', robotConfig],
  ['POST', '/api/processos/cadastrar', ({ robot, body, user }) => robot.register(body, user)],
  [
    'POST',
    '/api/fila/projudi/protocolos/previa',
    ({ robot, body, user }) => robot.previewProjudi(body.ids, user)
  ],
  [
    'POST',
    '/api/fila/projudi/protocolos/catalogo',
    ({ robot, body, user }) => robot.catalog(body.id, user)
  ],
  [
    'POST',
    '/api/fila/projudi/protocolos',
    ({ robot, body, user, reply }) => robot.fileProjudi(body, user, reply)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/protocolo/anexos',
    ({ robot, form, user }, id) => robot.receiveUpload(id, form.get('arquivo'), user)
  ],
  [
    'POST',
    '/api/fila/projudi/renuncias/previa',
    ({ robot, body, user }) => robot.previewWaiver(body, user)
  ],
  [
    'POST',
    '/api/fila/projudi/renuncias',
    ({ robot, body, user, reply }) => robot.waiveProjudi(body, user, reply)
  ],
  [
    'POST',
    '/api/fila/eproc/protocolos/previa',
    ({ robot, body, user }) => robot.previewEproc(body.ids, user)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/eproc/opcoes',
    ({ robot, body, user }, id) => robot.eprocOptions(id, body, user)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/eproc/protocolar',
    ({ robot, form, user, reply }, id) => robot.fileEproc(id, form, user, reply)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/eproc/renuncia/previa',
    ({ robot, user }, id) => robot.previewEprocWaiver(id, user)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/eproc/renunciar',
    ({ robot, body, user, reply }, id) => robot.waiveEproc(id, body, user, reply)
  ],
  [
    'POST',
    '/api/processos/(\\d+)/(protocolos|renuncias)/(\\d+)/conferir',
    ({ robot, body, user }, id, kind, record) => robot.reconcile(kind, id, record, body, user)
  ]
].map(([method, pattern, handler]) => ({ method, pattern: new RegExp(`^${pattern}$`), handler }))

function listReading({ robot }, system) {
  return { iniciado: robot.startReading(system) }
}

async function collectedSignature({ robot }, id) {
  const row = await robot.case(id)
  if (!row) throw new Refusal('Processo não encontrado.', 404)
  const pack = robot.package(row)
  return { assinatura: pack ? signature(row.sistema, pack.intimacoes || []) : null }
}

async function robotConfig({ robot }) {
  const { sistemas } = await robot.state()
  const ids = Object.keys(sistemas)
  return {
    config: Object.fromEntries(ids.map((id) => [`${id}_url_login`, ''])),
    segredos: Object.fromEntries(
      ids.flatMap((id) => [
        [`${id}_usuario`, sistemas[id].configurado],
        [`${id}_senha`, sistemas[id].configurado],
        [`${id}_totp`, sistemas[id].navegador.totp]
      ])
    ),
    sistemas: Object.fromEntries(ids.map((id) => [id, sistemas[id].navegador])),
    certificado: await robot.certificate(),
    soffice: true
  }
}

/** control lets a test make something happen now. */
async function control(robot, body) {
  switch (body?.acao) {
    case 'terminar_leitura':
      // The federal court's list is being read from the start, and only ends when asked to.
      await robot.finishReading(body.sistema || 'eproc_jfpr', 0)
      return { ok: true }
    case 'ler_lista':
      return { ok: robot.startReading(body.sistema || 'projudi') }
    case 'mensagem':
      await robot.graph.receive({
        from: body.telefone || '5511900000101',
        name: body.nome || 'Marcos Antunes',
        text: body.texto || 'Mensagem recebida agora.'
      })
      return { ok: true }
    case 'cair':
      robot.downUntil = Date.now() + (body.segundos ?? 20) * 1000
      return { ok: true }
  }
  throw new Refusal('Use a acao terminar_leitura, ler_lista, mensagem ou cair.', 400)
}

const readBody = (request) =>
  new Promise((resolve, reject) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })

export function createServer(robot) {
  return http.createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify(body))
    }
    try {
      const { pathname } = new URL(request.url, 'http://robo')
      const raw = await readBody(request)
      const type = request.headers['content-type'] || ''
      const multipart = type.startsWith('multipart/form-data')
      let body = {}
      if (raw.length && !multipart) {
        try {
          body = JSON.parse(raw)
        } catch {
          return send(422, INVALID)
        }
      }

      if (pathname.startsWith('/meta/')) {
        const answer = await robot.graph.handle(request.method, pathname.slice(5), body, raw)
        return answer
          ? send(...answer)
          : send(404, { error: { message: 'Endereço desconhecido.', code: 100 } })
      }
      if (pathname === '/_ficticio/pedidos') {
        if (request.method === 'DELETE') Object.assign(robot, { orders: [], remoteImages: 0 })
        return send(200, robot.summary())
      }
      if (pathname === '/_ficticio/enviadas') return send(200, robot.graph.sent)
      if (pathname === '/_ficticio/logotipo.png') {
        robot.remoteImages++
        response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' })
        return response.end(LOGO)
      }
      if (pathname === '/_ficticio/controle' && request.method === 'POST') {
        return send(200, await control(robot, body))
      }
      if (Date.now() < robot.downUntil) return request.socket.destroy()
      if (pathname === '/api/robo/saude') return send(200, { ok: true })

      if (request.headers['x-robo-token'] !== ROBOT_TOKEN) {
        return send(401, { detail: 'Requisição recusada.' })
      }
      const user = {
        id: Number(request.headers['x-usuario-id']) || 0,
        admin: request.headers['x-usuario-admin'] === '1'
      }
      const form = multipart
        ? await new Response(raw, { headers: { 'content-type': type } }).formData()
        : new FormData()

      // reply answers an order according to its scenario and only then lets the work begin.
      const reply = async (scenarios, answer, start) => {
        if (scenarios.includes('queda')) {
          request.socket.destroy()
          start()
          return undefined
        }
        if (scenarios.includes('lento')) await sleep(SLOW_MS)
        send(202, answer)
        start()
        return undefined
      }
      if (body === null || typeof body !== 'object' || Array.isArray(body))
        return send(422, INVALID)
      for (const { method, pattern, handler } of ROUTES) {
        const match = method === request.method && pattern.exec(pathname)
        if (!match) continue
        const answer = await handler({ robot, body, form, user, reply }, ...match.slice(1))
        if (answer !== undefined && !response.writableEnded) send(200, answer)
        return undefined
      }
      return send(404, {
        detail: 'O robô fictício não faz isto. Só o robô de verdade usa o site do tribunal.'
      })
    } catch (error) {
      if (error instanceof Refusal) return send(error.status, { detail: error.message })
      // What the real one checks before it starts: a field that is missing or of another kind.
      if (error instanceof TypeError) return send(422, INVALID)
      console.error(`robô fictício: ${request.method} ${request.url}: ${error.stack}`)
      if (!response.headersSent) {
        send(500, {
          detail: 'Falha inesperada no servidor. Tente de novo; se repetir, avise o administrador.'
        })
      }
      return undefined
    }
  })
}

const main =
  process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href
if (main) {
  const args = {
    porta: DEFAULTS.robo,
    dsn: DEFAULTS.dsn,
    banco: DEFAULTS.banco,
    servidor: `http://localhost:${DEFAULTS.porta}`,
    ...readArgs(process.argv.slice(2), { known: ['porta', 'dsn', 'banco', 'pasta', 'servidor'] })
  }
  if (!args.pasta) throw new Error('Informe --pasta, a pasta de dados do Viajud.')
  const port = Number(args.porta)
  const robot = new Robot({
    db: new Database(args.dsn, args.banco),
    data: path.resolve(args.pasta),
    server: args.servidor
  })
  await startMailServer(port + 1)
  createServer(robot).listen(port, '127.0.0.1', () => {
    console.log(`robô fictício em http://127.0.0.1:${port}`)
  })
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      robot.db.cancel()
      process.exit(0)
    })
  }
}
