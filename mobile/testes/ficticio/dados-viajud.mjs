// Court cases of the fictitious office. The numbers end in "-00", which no real case has (check digits go
// from 02 to 98), and use court units that do not exist. Names, companies and texts are invented.
import {
  addDays,
  ago,
  at,
  brDate,
  brDateTime,
  businessDay,
  isoDay,
  longDate,
  noticeKey,
  officeDay
} from './comum.mjs'
import { OFFICE, courtHeader } from './documentos.mjs'
import { STUCK_PDFS, stuckMessage } from './robo.mjs'

const TODAY = officeDay()
const YEAR = TODAY.getUTCFullYear()

export const CERTIFICATE = {
  titular: 'ESCRITORIO EXEMPLO ADVOCACIA:00000000000000',
  validade: `${isoDay(addDays(TODAY, 214))}T23:59:59+00:00`,
  digital: 'f1c71c10'.repeat(8)
}

const COURT_SUFFIX = {
  projudi: '8.16.0999',
  eproc: '8.16.0999',
  eproc_tjsc: '8.24.0999',
  eproc_tjrs: '8.21.0999',
  eproc_jfpr: '4.04.7999',
  eproc_tjpr_2g: '8.16.0000',
  eproc_trf4_2g: '4.04.0000'
}
export const caseNumber = (system, seq, year = YEAR) => `${seq}-00.${year}.${COURT_SUFFIX[system]}`

const UNITS = {
  civel1: '1ª Vara Cível de Cidade Exemplo',
  civel2: '2ª Vara Cível de Cidade Exemplo',
  juizado: '2º Juizado Especial Cível de Cidade Exemplo',
  fazenda: 'Vara da Fazenda Pública de Vila Modelo',
  turma: '1ª Turma Recursal dos Juizados Especiais'
}
// eproc's lists only bring the code of the court unit; the name comes with the case files.
export const EPROC_UNITS = {
  'eproc|EXE01VC01': 'Juízo da 1ª Vara Cível de Cidade Exemplo',
  'eproc|EXE03JE01': 'Juízo do 3º Juizado Especial Cível de Cidade Exemplo',
  'eproc_tjsc|MOD02VC01': 'Juízo da 2ª Vara Cível da Comarca de Vila Modelo',
  'eproc_tjrs|TES01VC01': 'Juízo da 1ª Vara Cível da Comarca de Monte Fictício',
  'eproc_jfpr|EXEJF01': 'Juízo Federal da 1ª VF de Cidade Exemplo'
}

const KINDS = {
  execucao: 'EXECUÇÃO DE TÍTULO EXTRAJUDICIAL',
  cumprimento: 'CUMPRIMENTO DE SENTENÇA',
  comum: 'PROCEDIMENTO COMUM CÍVEL',
  juizado: 'PROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL',
  monitoria: 'MONITÓRIA',
  apelacao: 'APELAÇÃO CÍVEL'
}

// ----------------------------------------------------------------------------------------- notices

/** A notice of Projudi's desk. `due` in working days makes it already read; without it, `lastDay` is the last day to read. */
const projudiNotice = (
  party,
  unit,
  { event, days = 15, sent = 6, due, lastDay = 4, appeal = false, grade }
) => {
  const read = due !== undefined
  return {
    destino: 'Advogado',
    parte_juizo: `${party} ${unit}`,
    linhas: [party, unit],
    evento: days ? `${event} (${days} dias úteis)` : event,
    ...(appeal ? { origem_ato: 'recurso' } : {}),
    ...(grade ? { grau: grade } : {}),
    data_envio: brDate(businessDay(-sent)),
    ultimo_dia_ciencia: read ? '' : brDate(businessDay(lastDay)),
    situacao: read ? 'cumprimento' : 'ciencia',
    inicio_prazo: read ? brDate(businessDay(due - days)) : '',
    final_prazo: read ? brDate(businessDay(due)) : ''
  }
}

const eprocNotice = (
  code,
  kind,
  {
    event,
    subject = 'Espécies de contratos',
    days = 15,
    sent = 6,
    hour = '17:08:19',
    due,
    lastDay = 4
  }
) => {
  const read = due !== undefined
  return {
    juizo: code,
    classe: kind,
    assunto: subject,
    evento: event,
    data_envio: `${brDate(businessDay(-sent))} ${hour}`,
    inicio_prazo: read ? `${brDate(businessDay(due - days))} 00:00:00` : '',
    final_prazo: read ? `${brDate(businessDay(due))} 23:59:59` : '',
    situacao: read ? 'cumprimento' : 'ciencia',
    prazo: `${days} dias`,
    ...(read ? {} : { ultimo_dia_ciencia: brDate(businessDay(lastDay)) })
  }
}

// --------------------------------------------------------------------------------------- petitions

const petition = (item, { intro, sections = [], requests = [] }) =>
  [
    `@ENDERECAMENTO: Excelentíssimo(a) Senhor(a) Doutor(a) Juiz(íza) de Direito da ${item.unit}.`,
    `@AUTOS: ${item.number}`,
    `@PREAMBULO: **${item.client.toUpperCase()}**, já qualificada nos autos em epígrafe que move em face de **${item.other.toUpperCase()}**, vem, respeitosamente, à presença de Vossa Excelência, por intermédio de seus procuradores signatários, ${intro}, dizer e, ao final, requerer o que segue.`,
    ...sections.flatMap(([title, ...lines]) => [`# ${title}`, ...lines]),
    ...(requests.length ? ['Diante do exposto, requer:', ...requests] : [])
  ].join('\n')

/** The usual kinds of analysis. Each gives the fields the server's own analysis fills in. */
const ANALYSES = {
  penhora: (item) => ({
    fase: 'Execução, fase de penhora',
    providencia: 'Requerer nova ordem de bloqueio pelo SISBAJUD, com reiteração por 30 dias.',
    justificativa:
      'A primeira ordem foi negativa há mais de seis meses e o executado voltou a ter movimentação bancária, conforme o extrato juntado. A reiteração automática aumenta a chance de encontrar saldo.',
    modelo_utilizado: 'peticao-diligencias-infrutiferas-nova-tentativa.md',
    tipo_peticao_projudi: 'manifestacao',
    nome_arquivo: `Petição nova ordem SISBAJUD ${item.number}`,
    base: 'Art. 854 do CPC e prazo fixado no ato ordinatório.',
    riscos: ['O executado pode alegar impenhorabilidade de verba salarial (art. 833, IV, do CPC).'],
    observacoes: ['Conferir se o valor do débito está atualizado na data do protocolo.'],
    mensagem_cliente: `Olá! No processo contra ${item.other}, vamos pedir uma nova ordem de bloqueio nas contas dele, agora com repetição por 30 dias. Assim que houver resultado, avisamos.`,
    text: {
      intro: 'em atenção ao ato ordinatório retro',
      sections: [
        [
          '1. Da nova tentativa de penhora',
          'A última ordem de bloqueio foi protocolada há mais de seis meses e não encontrou saldo. Desde então, o executado voltou a movimentar recursos, o que justifica a renovação da medida.',
          'O dinheiro ocupa o primeiro lugar na ordem de preferência da penhora (art. 835, I, do CPC), e a repetição da ordem é o meio menos oneroso para alcançar a satisfação do crédito.'
        ]
      ],
      requests: [
        '1. A expedição de nova ordem de bloqueio pelo sistema SISBAJUD, com reiteração automática pelo período de 30 (trinta) dias;',
        '2. Se infrutífera, a intimação do executado para indicar bens à penhora, sob as penas do art. 774, V, do CPC.'
      ]
    }
  }),
  homologacao: (item) => ({
    fase: 'Execução, acordo celebrado entre as partes',
    providencia: 'Requerer a homologação do acordo e a suspensão do processo até o pagamento.',
    justificativa:
      'As partes assinaram termo de acordo com entrada e cinco parcelas. A homologação dá força de título executivo judicial ao termo e permite a retomada da execução nos próprios autos se houver atraso.',
    modelo_utilizado: 'acordo-digital.md',
    tipo_peticao_projudi: 'manifestacao',
    nome_arquivo: `Petição homologação de acordo ${item.number}`,
    base: 'Arts. 487, III, "b", e 922 do CPC.',
    riscos: [
      'Sem a cláusula de vencimento antecipado, o atraso de uma parcela não autoriza cobrar o total.'
    ],
    observacoes: ['Juntar o termo assinado pelas duas partes.'],
    mensagem_cliente:
      'Olá! O acordo foi assinado e vamos pedir ao juiz que o homologue. Enquanto as parcelas estiverem em dia, o processo fica suspenso.',
    regra_sugerida:
      'Nos acordos parcelados, pedir sempre a suspensão do processo pelo art. 922 do CPC, e não a extinção.',
    text: {
      intro: 'em comum acordo com a parte executada',
      sections: [
        [
          '1. Do acordo',
          'As partes compuseram o litígio nos seguintes termos: entrada de **R$ 1.000,00** e 5 (cinco) parcelas mensais de **R$ 812,40**, com vencimento todo dia 10 e multa de 20% em caso de atraso.',
          'O termo segue em anexo, assinado por ambas as partes.'
        ]
      ],
      requests: [
        '1. A homologação do acordo, para que produza seus efeitos legais;',
        '2. A suspensão da execução até o cumprimento integral (art. 922 do CPC);',
        '3. Em caso de descumprimento, o prosseguimento da execução nos próprios autos, pelo saldo remanescente.'
      ]
    }
  }),
  endereco: (item) => ({
    fase: 'Conhecimento, fase de citação',
    providencia: 'Requerer a busca do endereço da parte ré nos sistemas disponíveis ao juízo.',
    justificativa:
      'A carta de citação voltou com a anotação "mudou-se". Antes da citação por edital, é preciso esgotar os meios de localização (art. 256, § 3º, do CPC).',
    modelo_utilizado: 'peticao-busca-endereco.md',
    tipo_peticao_projudi: 'manifestacao',
    nome_arquivo: `Petição busca de endereço ${item.number}`,
    base: 'Art. 319, § 1º, do CPC.',
    riscos: [],
    observacoes: ['O cliente pode ter telefone ou endereço comercial mais recente.'],
    mensagem_cliente: `Olá! A carta para ${item.other} voltou porque a pessoa se mudou. Você tem algum endereço ou telefone mais recente? Isso acelera bastante o processo.`,
    text: {
      intro: 'em atenção ao retorno negativo da carta de citação',
      sections: [
        [
          '1. Da localização da parte ré',
          'O aviso de recebimento voltou com a anotação "mudou-se". A parte autora não dispõe de outro endereço, e os sistemas ao alcance do juízo permitem a localização com rapidez.'
        ]
      ],
      requests: [
        '1. A consulta de endereços da parte ré nos sistemas SISBAJUD, RENAJUD e INFOJUD;',
        '2. Localizado endereço diverso, a renovação da citação, desde logo, por carta com aviso de recebimento.'
      ]
    }
  }),
  replica: (item) => ({
    fase: 'Conhecimento, prazo para réplica',
    providencia: 'Apresentar réplica à contestação, com impugnação dos documentos juntados.',
    justificativa:
      'A contestação alega pagamento, mas o comprovante é de outra nota. A réplica deve demonstrar a divergência de valor e de data e manter o pedido inicial.',
    modelo_utilizado: 'peticao-cumprir-despacho-retro.md',
    tipo_peticao_projudi: 'manifestacao',
    nome_arquivo: `Réplica ${item.number}`,
    base: 'Arts. 350 e 351 do CPC.',
    riscos: [
      'Sem impugnação específica, os documentos da defesa podem ser tidos como verdadeiros.'
    ],
    observacoes: [],
    mensagem_cliente: `Olá! ${item.other} apresentou defesa e disse que já pagou. O comprovante, porém, é de outra nota. Vamos responder nos próximos dias.`,
    text: {
      intro: 'em atenção à contestação apresentada',
      sections: [
        [
          '1. Do suposto pagamento',
          'A parte ré juntou comprovante de valor e data diferentes dos da nota cobrada nesta ação. O documento se refere a outra compra, já quitada, e não prova a extinção da dívida discutida nos autos (art. 373, II, do CPC).'
        ]
      ],
      requests: [
        '1. A rejeição das alegações da contestação;',
        '2. A procedência integral dos pedidos, nos termos da petição inicial.'
      ]
    }
  }),
  alvara: (item) => ({
    fase: 'Cumprimento de sentença, valor depositado',
    providencia: 'Requerer a expedição de alvará de levantamento do valor depositado.',
    justificativa:
      'O executado depositou o valor integral e o prazo para impugnação terminou sem manifestação. Falta apenas o levantamento para encerrar o processo.',
    modelo_utilizado: 'peticao-alvara-integral-extincao.md',
    tipo_peticao_projudi: 'alvara',
    nome_arquivo: `Petição alvará ${item.number}`,
    base: 'Art. 906 do CPC.',
    riscos: [],
    observacoes: ['Conferir os dados bancários do cliente antes do protocolo.'],
    mensagem_cliente:
      'Olá! O valor foi depositado no processo e vamos pedir a liberação. Pode confirmar os seus dados bancários?',
    text: {
      intro: 'em atenção ao depósito judicial noticiado nos autos',
      sections: [
        [
          '1. Do levantamento',
          'O valor da condenação foi depositado em conta judicial e não houve impugnação no prazo legal.'
        ]
      ],
      requests: [
        '1. A expedição de alvará eletrônico para levantamento do valor depositado e dos seus acréscimos;',
        '2. Após o levantamento, a extinção do cumprimento de sentença pelo pagamento (art. 924, II, do CPC).'
      ]
    }
  })
}

/** What an analysis that finds nothing to file leaves. */
const noPetition = (item, { reason, situation, depends, advice }) => ({
  fase: 'Conhecimento',
  providencia: advice,
  justificativa: '',
  gerar_peca: false,
  motivo_sem_peca: reason,
  situacao_sem_peca: situation,
  depende_do_cliente: Boolean(depends),
  base: 'Prazo indicado na intimação.',
  riscos: [],
  observacoes: [],
  mensagem_cliente: depends
    ? `Olá! Para responder no processo contra ${item.other}, precisamos que você confirme se quer continuar com a cobrança. Pode nos responder até amanhã?`
    : ''
})

const dueText = (item) => {
  const [notice] = item.notices
  if (notice?.final_prazo) return notice.final_prazo.slice(0, 10)
  const read = notice?.ultimo_dia_ciencia
  if (!read) return ''
  const [day, month, year] = read.split('/').map(Number)
  return brDate(businessDay(15, new Date(Date.UTC(year, month - 1, day))))
}

/** analysisOf builds the stored result of a case from one of the kinds above. */
export function analysisOf(item) {
  if (!item.analysis) return null
  const { base, text, ...rest } =
    typeof item.analysis === 'string' ? ANALYSES[item.analysis](item) : item.analysis(item)
  const drafted = rest.gerar_peca !== false
  return {
    numero: item.number,
    cliente: item.client,
    polo_cliente: 'ativo',
    parte_contraria: item.other,
    ato_pendente: `${item.notices[0]?.evento.replace(/\s*\([^)]*\)$/, '') || 'Ato'}, com prazo de ${/\d+/.exec(item.notices[0]?.prazo || item.notices[0]?.evento.match(/\((\d+)/)?.[1] || '15')} dias.`,
    gerar_peca: true,
    motivo_sem_peca: '',
    depende_do_cliente: false,
    situacao_sem_peca: drafted ? undefined : 'mera_ciencia',
    documentos_anexar: [],
    calculo: { necessario: false },
    regra_sugerida: '',
    ...rest,
    prazo: {
      base_legal: base,
      contagem:
        'Dias úteis, a partir do primeiro dia útil depois da ciência (arts. 219 e 224 do CPC).',
      termo_final_estimado: dueText(item),
      observacao: 'Não há suspensão de prazo informada nos autos.',
      ...rest.prazo
    },
    peca: drafted ? rest.peca || petition(item, text) : ''
  }
}

// ------------------------------------------------------------------------------- the two full cases

const day = (offset) => addDays(TODAY, -offset)
const stamp = (offset, hour, projudi) =>
  `${brDate(day(offset))} ${projudi ? hour.slice(0, 5) : hour}`
const paragraphs = (count, text) => Array.from({ length: count }, () => text)

const instalment = (number, month) => ({
  descricao: `Nota promissória nº ${number}`,
  valor: 1500,
  data: `${YEAR - 1}-${month}-10`,
  juros_desde: `${YEAR - 1}-${month}-10`
})
const FULL_SPEC = {
  criterio: 'legal',
  indice: 'ipca15',
  metodo_correcao: 'pro_rata',
  taxa_anterior: 1,
  taxa_posterior: 1,
  parcelas: [instalment(1, '02'), instalment(2, '03'), instalment(3, '04')],
  abatimentos: [
    { descricao: 'Pagamento parcial (mov. 33.2)', valor: 1250, data: isoDay(day(121)) },
    { descricao: 'Bloqueio SISBAJUD (mov. 52.2)', valor: 684.9, data: isoDay(day(40)) }
  ],
  acrescimos: [
    { descricao: 'Honorários advocatícios fixados na citação (mov. 6.1)', percentual: 10 }
  ]
}

const RELATED = {
  origin: caseNumber('projudi', '0000877', YEAR - 1),
  movement: '41.1',
  blocks: [
    { titulo: 'Sentença' },
    'Trata-se de ação declaratória ajuizada pelo emitente das notas promissórias, que alegou a entrega parcial dos móveis.',
    'A prova dos autos mostra que a entrega e a montagem foram concluídas no prazo. As notas são exigíveis, e o inadimplemento está comprovado.',
    'Ante o exposto, julgo improcedente o pedido, com resolução do mérito (art. 487, I, do CPC).',
    { centro: 'Documento assinado eletronicamente. Juízo fictício.' }
  ]
}

const fullProjudiAnalysis = (item) => ({
  fase: 'Execução de título extrajudicial, fase de penhora',
  ato_pendente:
    'Ato ordinatório de mov. 58.1: intimação da exequente sobre o resultado parcial da ordem SISBAJUD, com prazo de 15 dias úteis.',
  providencia:
    'Requerer a conversão do bloqueio parcial em penhora, o levantamento de R$ 684,90 e nova ordem SISBAJUD pelo saldo, com reiteração por 30 dias.',
  justificativa:
    'A ordem de mov. 52.1 encontrou R$ 684,90 em uma das contas do executado, valor bem menor que o débito. O executado foi intimado do bloqueio (mov. 55.1) e não se manifestou no prazo de 5 dias.\n\nCom o silêncio, o bloqueio se converte em penhora sem lavratura de termo (art. 854, § 5º, do CPC), o que permite pedir o levantamento já nesta petição. Pelo saldo, a reiteração automática é a medida mais eficaz, porque o extrato mostra créditos mensais entre os dias 5 e 10.',
  modelo_utilizado: 'peticao-alvara-parcial-e-diligencias.md',
  tipo_peticao_projudi: 'alvara',
  nome_arquivo: `Petição penhora e levantamento ${item.number}`,
  base: 'Art. 854, §§ 3º e 5º, do CPC; prazo fixado no ato ordinatório de mov. 58.1.',
  prazo: {
    observacao: 'O recesso forense não foi considerado nesta contagem de teste.'
  },
  calculo: {
    necessario: true,
    ...FULL_SPEC,
    credor: item.client,
    devedor: item.other,
    fontes: [
      'mov. 1.4: notas promissórias, com vencimento e valor de cada uma',
      'mov. 6.1: honorários de 10% fixados no despacho inicial',
      'mov. 33.2: comprovante do pagamento parcial de R$ 1.250,00',
      'mov. 52.2: bloqueio de R$ 684,90 pelo SISBAJUD'
    ]
  },
  riscos: [
    'O executado ainda pode pedir a liberação se comprovar que o valor bloqueado é salário (art. 833, IV, do CPC).',
    'A reiteração por 30 dias alcança contas com saldo pequeno e pode gerar vários bloqueios de baixo valor.',
    'O pagamento parcial foi feito direto ao cliente: se houver outro pagamento não informado, o cálculo muda.'
  ],
  observacoes: [
    'O pagamento parcial de R$ 1.250,00 (mov. 33.2) foi abatido na data em que ocorreu.',
    'O demonstrativo segue em arquivo separado, com a memória de cada parcela.',
    `Processo de origem ${RELATED.origin} · mov. ${RELATED.movement} · Sentença: confirma o inadimplemento e foi usada como apoio.`,
    'A pesquisa RENAJUD de mov. 27.1 foi negativa e tem mais de 5 meses: pode ser repetida se a nova ordem falhar.'
  ],
  mensagem_cliente: `Olá! Temos novidade no processo contra ${item.other}.\n\nO juiz bloqueou R$ 684,90 na conta dele. Vamos pedir a liberação desse valor para você e uma nova ordem de bloqueio, que se repete por 30 dias, para cobrar o restante.\n\nQualquer pagamento que ele fizer direto para você precisa ser avisado, porque entra no cálculo.`,
  regra_sugerida:
    'Quando o bloqueio SISBAJUD for parcial e o executado não se manifestar, pedir na mesma petição o levantamento do valor e a nova ordem com reiteração por 30 dias.',
  peca: petition(item, {
    intro: 'em atenção ao ato ordinatório de mov. 58.1',
    sections: [
      [
        '1. Do bloqueio parcial e da sua conversão em penhora',
        'A ordem protocolada pelo sistema SISBAJUD (mov. 52.1) resultou no bloqueio de **R$ 684,90**, de um débito que hoje supera cinco mil reais.',
        'O executado foi intimado da indisponibilidade (mov. 55.1) e deixou transcorrer o prazo de 5 (cinco) dias sem manifestação. Nessa hipótese, a conversão em penhora é automática:',
        '> Art. 854, § 5º. Rejeitada ou não apresentada a manifestação do executado, converter-se-á a indisponibilidade em penhora, sem necessidade de lavratura de termo.',
        'Não há, portanto, impedimento ao levantamento imediato da quantia pela exequente.'
      ],
      [
        '2. Do débito atualizado',
        'Abatidos o pagamento parcial de mov. 33.2 e o valor bloqueado, o débito foi atualizado conforme o demonstrativo que acompanha esta petição, resumido abaixo:',
        '| Descrição | Vencimento | Valor original |',
        '| --- | --- | --- |',
        `| Nota promissória nº 1 | 10/02/${YEAR - 1} | R$ 1.500,00 |`,
        `| Nota promissória nº 2 | 10/03/${YEAR - 1} | R$ 1.500,00 |`,
        `| Nota promissória nº 3 | 10/04/${YEAR - 1} | R$ 1.500,00 |`,
        'A correção monetária segue o IPCA-15 e os juros, a taxa legal, na forma dos arts. 389 e 406 do Código Civil.'
      ],
      [
        '3. Da nova ordem de bloqueio',
        'O valor encontrado é insuficiente. O extrato de mov. 52.2 mostra que o executado recebe créditos entre os dias 5 e 10 de cada mês, período não alcançado pela ordem anterior, que durou um único dia.',
        'A reiteração automática da ordem, por 30 (trinta) dias, é medida adequada e menos gravosa do que a penhora de outros bens, além de respeitar a preferência do art. 835, I, do CPC.'
      ]
    ],
    requests: [
      '1. A conversão da indisponibilidade em penhora, nos termos do art. 854, § 5º, do CPC;',
      `2. A expedição de alvará eletrônico para levantamento de **R$ 684,90**, com os acréscimos legais, em favor de ${item.client};`,
      '3. Nova ordem de bloqueio pelo sistema SISBAJUD, pelo saldo atualizado do débito, com reiteração automática por 30 (trinta) dias;',
      '4. Infrutífera a medida, a intimação do executado para indicar bens à penhora, no prazo de 5 (cinco) dias, sob pena de multa (art. 774, V e parágrafo único, do CPC).'
    ]
  })
})

const court = (unit, title, lines, rest = {}) => ({
  header: courtHeader(unit),
  blocks: [
    { titulo: title },
    ...lines,
    { centro: 'Documento assinado eletronicamente. Juízo fictício.' }
  ],
  ...rest
})
const own = (title, lines, rest = {}) => ({
  escritorio: true,
  blocks: [
    { titulo: title },
    ...lines,
    { centro: 'Termos em que, pede deferimento.' },
    { assinaturas: OFFICE.signatures }
  ],
  ...rest
})

/** The case files of the first full case: an enforcement on Projudi, from the claim to the current notice. */
const fullProjudiEvents = (item) => {
  const u = item.unit
  const n = item.number
  const doc = (rotulo, body) => ({ rotulo, titulo: rotulo, ...body })
  return [
    {
      seq: 1,
      data: stamp(312, '10:12:00', true),
      descricao: 'JUNTADA DE PETIÇÃO DE INICIAL',
      docs: [
        doc(
          'Petição inicial',
          own(
            'Ação de execução de título extrajudicial',
            [
              `**${item.client}** propõe a presente execução em face de **${item.other}**, com fundamento no art. 784, I, do CPC.`,
              'A exequente é credora de três notas promissórias, emitidas em razão da venda de móveis planejados e não pagas nos vencimentos, conforme os documentos anexos.',
              { secao: '1. Dos títulos' },
              'As notas são líquidas, certas e exigíveis, no valor de R$ 1.500,00 cada uma, e foram apresentadas para pagamento sem sucesso.',
              { secao: '2. Dos pedidos' },
              'Requer a citação do executado para pagar em 3 (três) dias, a fixação de honorários e, na falta de pagamento, a penhora de tantos bens quantos bastem.',
              'Dá à causa o valor de R$ 4.500,00.'
            ],
            { integra: true, motivo: 'petição inicial' }
          )
        ),
        doc(
          'Procuração',
          own('Procuração', [
            `**Outorgante:** ${item.client}.`,
            '**Outorgados:** Helena Duarte e Rafael Moreira, advogados fictícios.',
            '**Poderes:** os da cláusula ad judicia et extra, para o foro em geral.'
          ])
        ),
        doc(
          'Contrato social',
          own('Contrato social (resumo)', [
            'Sociedade empresária limitada, com sede na Rua do Modelo, 455, Cidade Exemplo.',
            'Administrador: Marcos Antunes (nome fictício).'
          ])
        ),
        doc('Notas promissórias', {
          escritorio: true,
          integra: true,
          ocr: true,
          motivo: 'título executado',
          header: ['NOTAS PROMISSÓRIAS (CÓPIA DIGITALIZADA)'],
          blocks: [
            {
              tabela: {
                colunas: ['Número', 'Vencimento', 'Valor'],
                linhas: [
                  ['1', `10/02/${YEAR - 1}`, 'R$ 1.500,00'],
                  ['2', `10/03/${YEAR - 1}`, 'R$ 1.500,00'],
                  ['3', `10/04/${YEAR - 1}`, 'R$ 1.500,00']
                ],
                direita: [2]
              }
            },
            `Pagarei por estas notas promissórias a ${item.client}, ou à sua ordem, a quantia indicada em cada uma, na praça de Cidade Exemplo.`,
            { linha: `Emitente: ${item.other}` }
          ]
        }),
        doc(
          'Contrato de compra e venda',
          own('Contrato de compra e venda', [
            ...paragraphs(
              3,
              'As partes ajustam a venda de móveis planejados para cozinha e dormitório, com entrega e montagem em até 60 dias, mediante pagamento parcelado representado por notas promissórias.'
            )
          ])
        ),
        doc(
          'Planilha de débito',
          own('Planilha de débito', [
            {
              tabela: {
                colunas: ['Descrição', 'Vencimento', 'Atualizado'],
                linhas: [
                  ['Nota promissória nº 1', `10/02/${YEAR - 1}`, 'R$ 1.561,20'],
                  ['Nota promissória nº 2', `10/03/${YEAR - 1}`, 'R$ 1.548,75'],
                  ['Nota promissória nº 3', `10/04/${YEAR - 1}`, 'R$ 1.537,10'],
                  ['Total', '', 'R$ 4.647,05']
                ],
                direita: [2]
              }
            }
          ])
        )
      ]
    },
    { seq: 2, data: stamp(312, '10:12:00', true), descricao: 'DISTRIBUÍDO POR SORTEIO' },
    { seq: 3, data: stamp(311, '08:40:00', true), descricao: 'CONCLUSOS PARA DESPACHO INICIAL' },
    {
      seq: 6,
      data: stamp(301, '16:20:00', true),
      descricao: 'PROFERIDO DESPACHO DE MERO EXPEDIENTE',
      docs: [
        doc(
          'Despacho',
          court(
            u,
            'Despacho inicial',
            [
              { linha: `**Autos nº ${n}**` },
              'Cite-se o executado para pagar a dívida em 3 (três) dias, contados da citação (art. 829 do CPC). Fixo os honorários advocatícios em 10% sobre o valor do débito, reduzidos pela metade em caso de pagamento integral no prazo.',
              'Não havendo pagamento, proceda-se à penhora, observada a ordem do art. 835 do CPC.'
            ],
            { integra: true, motivo: 'despacho que fixa honorários' }
          )
        )
      ]
    },
    {
      seq: 9,
      data: stamp(294, '11:05:00', true),
      descricao: 'EXPEDIÇÃO DE CARTA DE CITAÇÃO',
      docs: [
        doc(
          'Carta de citação',
          court(u, 'Carta de citação', [
            `Fica Vossa Senhoria citado para pagar o débito dos autos nº ${n}, no prazo de 3 dias.`
          ])
        )
      ]
    },
    {
      seq: 12,
      data: stamp(276, '09:14:00', true),
      descricao: 'JUNTADA DE AVISO DE RECEBIMENTO',
      docs: [
        doc('Aviso de recebimento', {
          semTexto: true,
          header: ['AVISO DE RECEBIMENTO (IMAGEM)'],
          blocks: [
            { espaco: 60 },
            { centro: 'Imagem digitalizada sem texto reconhecível.' },
            { centro: 'Recebido por: assinatura ilegível' }
          ]
        })
      ]
    },
    {
      seq: 15,
      data: stamp(255, '00:03:00', true),
      descricao: `DECORRIDO PRAZO DE ${item.other.toUpperCase()}`,
      docs: [
        doc(
          'Certidão de decurso de prazo',
          court(u, 'Certidão', [
            'Certifico que o executado foi citado e não pagou o débito nem ofereceu embargos no prazo legal.'
          ])
        )
      ]
    },
    {
      seq: 18,
      data: stamp(247, '15:47:00', true),
      descricao: 'JUNTADA DE PETIÇÃO DE REQUERIMENTO DE PENHORA',
      docs: [
        doc(
          'Petição',
          own('Requerimento de penhora', [
            'Decorrido o prazo sem pagamento, a exequente requer a penhora de ativos financeiros pelo sistema SISBAJUD e a pesquisa de veículos pelo RENAJUD.'
          ])
        ),
        doc(
          'Demonstrativo de débito',
          own('Demonstrativo de débito', [
            {
              tabela: {
                colunas: ['Descrição', 'Valor'],
                linhas: [
                  ['Principal corrigido', 'R$ 4.702,18'],
                  ['Honorários (10%)', 'R$ 470,22'],
                  ['Total', 'R$ 5.172,40']
                ],
                direita: [1]
              }
            }
          ])
        )
      ]
    },
    {
      seq: 21,
      data: stamp(224, '18:02:00', true),
      descricao: 'DEFERIDO O PEDIDO',
      docs: [
        doc(
          'Decisão',
          court(
            u,
            'Decisão',
            [
              { linha: `**Autos nº ${n}**` },
              'Defiro a penhora de ativos financeiros pelo sistema SISBAJUD, até o limite do débito. Efetivado o bloqueio, intime-se o executado para os fins do art. 854, § 3º, do CPC.',
              'Defiro também a pesquisa de veículos pelo sistema RENAJUD, com restrição de transferência se positiva.'
            ],
            { integra: true, motivo: 'decisão que defere a penhora' }
          )
        )
      ]
    },
    {
      seq: 27,
      data: stamp(190, '10:30:00', true),
      descricao: 'JUNTADA DE INFORMAÇÃO DO SISTEMA RENAJUD',
      docs: [
        doc(
          'Extrato RENAJUD',
          court(u, 'Consulta RENAJUD', [
            'Nenhum veículo encontrado em nome do executado na data da consulta.'
          ])
        )
      ]
    },
    {
      seq: 33,
      data: stamp(71, '14:22:00', true),
      descricao: 'JUNTADA DE PETIÇÃO DE MANIFESTAÇÃO DA PARTE',
      docs: [
        doc(
          'Petição',
          own(
            'Informação de pagamento parcial',
            [
              'A exequente informa que recebeu do executado, por transferência direta, a quantia de R$ 1.250,00, que será abatida do débito na data do pagamento.'
            ],
            { integra: true, motivo: 'pagamento parcial' }
          )
        ),
        doc(
          'Comprovante de pagamento',
          own('Comprovante de transferência', [
            { linha: `De: ${item.other}` },
            { linha: `Para: ${item.client}` },
            { linha: `Data: ${brDate(day(121))}` },
            { linha: 'Valor: R$ 1.250,00' }
          ])
        )
      ]
    },
    {
      seq: 41,
      data: stamp(64, '17:55:00', true),
      descricao: 'PROFERIDO DESPACHO DE MERO EXPEDIENTE',
      docs: [
        doc(
          'Despacho',
          court(u, 'Despacho', [
            'Ciente do pagamento parcial. Protocole-se nova ordem de bloqueio pelo saldo indicado pela exequente.'
          ])
        )
      ]
    },
    {
      seq: 52,
      data: stamp(40, '13:10:00', true),
      descricao: 'JUNTADA DE ORDEM DE BLOQUEIO SISBAJUD',
      docs: [
        doc(
          'Recibo de protocolamento',
          court(u, 'Recibo de protocolamento da ordem', [
            'Ordem de bloqueio protocolada no sistema SISBAJUD, sem reiteração automática.'
          ])
        ),
        doc(
          'Detalhamento da ordem',
          court(
            u,
            'Detalhamento da ordem de bloqueio',
            [
              {
                tabela: {
                  colunas: ['Instituição', 'Situação', 'Valor bloqueado'],
                  linhas: [
                    ['Banco Exemplo S.A.', 'Cumprida parcialmente', 'R$ 684,90'],
                    ['Cooperativa Modelo', 'Sem saldo', 'R$ 0,00'],
                    ['Fintech Teste', 'Não é cliente', 'R$ 0,00']
                  ],
                  direita: [2]
                }
              }
            ],
            { integra: true, motivo: 'resultado da penhora' }
          )
        )
      ]
    },
    {
      seq: 55,
      data: stamp(33, '09:00:00', true),
      descricao: 'EXPEDIÇÃO DE INTIMAÇÃO AO EXECUTADO',
      docs: [
        doc(
          'Carta de intimação',
          court(
            u,
            'Intimação do bloqueio',
            [
              'Fica o executado intimado da indisponibilidade de R$ 684,90 em suas contas, para manifestação no prazo de 5 (cinco) dias (art. 854, § 3º, do CPC).'
            ],
            { integra: true, motivo: 'intimação do executado' }
          )
        )
      ]
    },
    {
      seq: 58,
      data: item.notices[0].data_envio,
      descricao: 'JUNTADA DE ATO ORDINATÓRIO',
      docs: [
        doc(
          'Ato ordinatório',
          court(
            u,
            'Ato ordinatório',
            [
              { linha: `**Autos nº ${n}**` },
              'Certifico que o executado, intimado do bloqueio, não se manifestou. Intime-se a exequente para dar prosseguimento ao feito, no prazo de 15 (quinze) dias.'
            ],
            { integra: true, motivo: 'ato da intimação' }
          )
        )
      ]
    }
  ]
}

const fullEprocAnalysis = (item) => ({
  fase: 'Conhecimento, prazo para réplica',
  ato_pendente:
    'Evento 21: intimação da parte autora para réplica, disponibilizada no painel e ainda não aberta.',
  providencia:
    'Apresentar réplica à contestação, com impugnação ao comprovante de pagamento e juntada da ficha de atendimento.',
  justificativa:
    'A ré alega que pagou o tratamento em dinheiro, na recepção, e juntou um recibo sem data nem assinatura (evento 18, COMP3). O recibo não identifica o serviço e o valor não confere com o do contrato.\n\nA ficha de atendimento assinada pela paciente comprova as consultas realizadas depois da data do suposto pagamento.',
  modelo_utilizado: 'peticao-cumprir-despacho-retro.md',
  nome_arquivo: `Réplica ${item.number}`,
  base: 'Arts. 350 e 351 do CPC; prazo de 15 dias úteis.',
  depende_do_cliente: true,
  documentos_anexar: [
    'Ficha de atendimento assinada pela paciente',
    'Extrato do caixa da clínica no mês do suposto pagamento'
  ],
  riscos: [
    'Sem a ficha de atendimento, a discussão fica restrita ao recibo, e o juiz pode pedir prova oral.',
    'A ré pediu audiência de conciliação: é provável que ela seja marcada antes da sentença.'
  ],
  observacoes: [
    'O recibo do evento 18 não tem data, assinatura nem descrição do serviço.',
    'A intimação ainda não foi aberta: o protocolo abre o prazo no eproc antes de peticionar.'
  ],
  mensagem_cliente: `Olá! ${item.other} apresentou defesa e disse que pagou em dinheiro na recepção.\n\nPara responder, precisamos de dois documentos:\n1. a ficha de atendimento assinada por ela;\n2. o extrato do caixa daquele mês.\n\nVocê consegue enviar até amanhã?`,
  regra_sugerida:
    'Quando a defesa alegar pagamento em dinheiro, pedir ao cliente o extrato do caixa do mês antes de redigir a réplica.',
  peca: petition(item, {
    intro: 'em atenção à contestação do evento 18',
    sections: [
      [
        '1. Da síntese da defesa',
        'A ré reconhece a contratação do tratamento odontológico, mas afirma que o pagou em dinheiro, na recepção da clínica. Para prová-lo, juntou recibo sem data, sem assinatura e sem descrição do serviço (evento 18, COMP3).'
      ],
      [
        '2. Da ausência de prova do pagamento',
        'O pagamento é fato extintivo do direito da autora, e a sua prova cabe a quem o alega (art. 373, II, do CPC). A quitação deve indicar o valor, a espécie da dívida, o nome do devedor, o tempo e o lugar do pagamento, com a assinatura do credor (art. 320 do Código Civil).',
        'O documento apresentado não atende a nenhum desses requisitos. Além disso, o valor nele indicado (R$ 900,00) não corresponde ao contratado (R$ 2.480,00).',
        'A ficha de atendimento que acompanha esta réplica demonstra que a ré compareceu a outras três consultas depois da data em que afirma ter quitado o tratamento, sem qualquer ressalva sobre a dívida.'
      ],
      [
        '3. Da audiência de conciliação',
        'A autora não se opõe à audiência requerida pela ré e concorda com a sua realização por videoconferência.'
      ]
    ],
    requests: [
      '1. A rejeição da alegação de pagamento, com o desentranhamento do recibo do evento 18 ou, ao menos, a declaração da sua ineficácia probatória;',
      '2. A juntada dos documentos anexos;',
      '3. A procedência dos pedidos, nos termos da petição inicial.'
    ]
  })
})

const fullEprocEvents = (item) => {
  const u = item.unit
  const n = item.number
  const doc = (rotulo, body) => ({ rotulo, ...body })
  const [notice] = item.notices
  return [
    {
      seq: 1,
      data: stamp(118, '16:41:09'),
      descricao: 'Distribuído por sorteio (EXE03JE01)',
      docs: [
        doc(
          'INIC1',
          own(
            'Ação de cobrança',
            [
              `**${item.client}** propõe a presente ação em face de **${item.other}**.`,
              'A autora prestou à ré tratamento odontológico no valor de R$ 2.480,00, com pagamento em quatro parcelas. Nenhuma delas foi paga.',
              'Requer a condenação da ré ao pagamento do valor corrigido, com juros desde cada vencimento.'
            ],
            { integra: true, motivo: 'petição inicial' }
          )
        ),
        doc('PROC2', own('Procuração', [`**Outorgante:** ${item.client}.`])),
        doc(
          'CONTRSOCIAL3',
          own('Contrato social (resumo)', [
            'Sociedade simples limitada. Atividade: clínica odontológica.'
          ])
        ),
        doc(
          'CONTR4',
          own(
            'Contrato de prestação de serviços odontológicos',
            [
              'Tratamento: duas restaurações, um canal e uma coroa. Valor total: R$ 2.480,00, em quatro parcelas mensais de R$ 620,00.'
            ],
            { integra: true, motivo: 'contrato discutido' }
          )
        ),
        doc(
          'EXTR5',
          own('Extrato do paciente', [
            {
              tabela: {
                colunas: ['Parcela', 'Vencimento', 'Situação'],
                linhas: [
                  ['1/4', '10/05', 'Em aberto'],
                  ['2/4', '10/06', 'Em aberto'],
                  ['3/4', '10/07', 'Em aberto'],
                  ['4/4', '10/08', 'Em aberto']
                ]
              }
            }
          ])
        )
      ]
    },
    { seq: 2, data: stamp(118, '16:41:10'), descricao: 'Conclusos para despacho' },
    {
      seq: 4,
      data: stamp(110, '14:05:51'),
      descricao: 'Despacho/Decisão - Determinada a citação',
      docs: [
        doc(
          'DESPADEC1',
          court(
            u,
            'Despacho',
            [
              { linha: `**Processo nº ${n}**` },
              'Cite-se a parte ré para contestar no prazo de 15 dias. As partes podem requerer audiência de conciliação a qualquer tempo.'
            ],
            { integra: true, motivo: 'despacho inicial' }
          )
        )
      ]
    },
    {
      seq: 7,
      data: stamp(101, '09:30:00'),
      descricao: 'Expedição de ofício - Carta de citação',
      docs: [
        doc('CARTA1', court(u, 'Carta de citação', ['Fica Vossa Senhoria citada para contestar.']))
      ]
    },
    {
      seq: 9,
      data: stamp(94, '15:40:26'),
      descricao: 'Petição - Juntada do comprovante de custas',
      docs: [
        doc(
          'PET1',
          own('Juntada de custas', ['A autora requer a juntada do comprovante de pagamento.'])
        ),
        doc(
          'GUIA2',
          own('Guia de recolhimento', [
            { linha: 'Unidade: Cidade Exemplo' },
            { linha: 'Valor: R$ 142,60' },
            { linha: 'Situação: paga (guia fictícia)' }
          ])
        )
      ]
    },
    {
      seq: 11,
      data: stamp(77, '11:12:43'),
      descricao: 'Juntada de Aviso de recebimento (AR) - Positivo',
      docs: [
        doc('AR1', {
          semTexto: true,
          header: ['AVISO DE RECEBIMENTO (IMAGEM)'],
          blocks: [{ espaco: 60 }, { centro: 'Imagem digitalizada sem texto reconhecível.' }]
        })
      ]
    },
    {
      seq: 14,
      data: stamp(58, '17:20:02'),
      descricao: 'Petição - Habilitação de advogado da parte ré',
      docs: [
        doc(
          'PET1',
          own('Habilitação', ['A parte ré requer a habilitação do seu procurador nos autos.'])
        ),
        doc('PROC2', own('Procuração', [`**Outorgante:** ${item.other}.`]))
      ]
    },
    {
      seq: 18,
      data: stamp(35, '22:58:40'),
      descricao: 'CONTESTAÇÃO',
      docs: [
        doc(
          'CONT1',
          own(
            'Contestação',
            [
              'A ré reconhece o tratamento, mas afirma que pagou o valor em dinheiro, na recepção da clínica, conforme o recibo anexo.',
              'Requer a improcedência do pedido e, se for o caso, a designação de audiência de conciliação.'
            ],
            { integra: true, motivo: 'contestação' }
          )
        ),
        doc('DOCIDENTIF2', {
          semTexto: true,
          header: ['DOCUMENTO DE IDENTIFICAÇÃO (IMAGEM)'],
          blocks: [{ espaco: 60 }, { centro: 'Cópia ilegível de documento fictício.' }]
        }),
        doc('COMP3', {
          escritorio: true,
          integra: true,
          ocr: true,
          motivo: 'recibo impugnado',
          header: ['RECIBO'],
          blocks: [
            { centro: 'Recebi a quantia de R$ 900,00 (novecentos reais).' },
            { espaco: 40 },
            { linha: 'Data: ____/____/______' },
            { linha: 'Assinatura: ______________________' }
          ]
        })
      ]
    },
    {
      seq: 20,
      data: stamp(12, '10:00:17'),
      descricao: 'Ato ordinatório praticado - vista à parte autora',
      docs: [
        doc(
          'ATOORD1',
          court(
            u,
            'Ato ordinatório',
            [
              { linha: `**Processo nº ${n}**` },
              'Intime-se a parte autora para réplica, no prazo de 15 dias, manifestando-se sobre os documentos juntados com a contestação.'
            ],
            { integra: true, motivo: 'ato da intimação' }
          )
        )
      ]
    },
    {
      seq: 21,
      data: notice.data_envio,
      descricao: `Expedida/certificada a intimação eletrônica - Réplica (AUTOR - ${item.client.toUpperCase()}) Prazo: 15 dias Status: AGUARD. ABERTURA`
    }
  ]
}

// --------------------------------------------------------------------------------------- the cases

const projudi = (seq, unit, client, other, notices, rest = {}) => ({
  system: 'projudi',
  seq,
  unit,
  client,
  other,
  kind: 'Execução de Título Extrajudicial',
  notices: notices.map((notice) => projudiNotice(client, unit, notice)),
  ...rest
})
const eproc = (system, seq, code, kind, client, other, notices, rest = {}) => ({
  system,
  seq,
  unit: EPROC_UNITS[`${system}|${code}`] || code,
  client,
  other,
  kind,
  notices: notices.map((notice) => eprocNotice(code, kind, notice)),
  ...rest
})

const EVENT = {
  contestacao: 'JUNTADA DE PETIÇÃO DE CONTESTAÇÃO',
  despacho: 'PROFERIDO DESPACHO DE MERO EXPEDIENTE',
  ordinatorio: 'JUNTADA DE ATO ORDINATÓRIO',
  sentenca: 'PROFERIDA SENTENÇA COM RESOLUÇÃO DO MÉRITO',
  decurso: 'DECORRIDO PRAZO DA PARTE EXECUTADA',
  ar: 'JUNTADA DE AVISO DE RECEBIMENTO NEGATIVO',
  deposito: 'JUNTADA DE COMPROVANTE DE DEPÓSITO JUDICIAL',
  sisbajud: 'JUNTADA DE ORDEM DE BLOQUEIO SISBAJUD'
}
const EPROC_EVENT = {
  despacho: 'Expedida/certificada a intimação eletrônica - Despacho',
  replica: 'Expedida/certificada a intimação eletrônica - Réplica',
  sentenca: 'Expedida/certificada a intimação eletrônica - Sentença - Julgado procedente',
  ordinatorio: 'Intimação em Secretaria - Ato ordinatório praticado',
  calculos: 'Expedida/certificada a intimação eletrônica - Manifestação sobre os cálculos'
}

const filed = (rest) => ({ estado: 'cumprido', ...rest })

/**
 * Every case, one for each state the screens know. `running` marks the ones being worked on, whose state is
 * written after the server starts: when it starts, it takes them for interrupted.
 */
export const CASES = [
  // Projudi ---------------------------------------------------------------------------------------
  projudi(
    '0001200',
    UNITS.civel1,
    'Padaria Modelo Ltda',
    'Fulano de Souza',
    [{ event: EVENT.contestacao, sent: 7, lastDay: 1 }],
    { key: 'projudi-nova', status: 'nova', received: 26 }
  ),
  projudi(
    '0001201',
    UNITS.juizado,
    'Condomínio Edifício Fictício',
    'Beltrana Pereira',
    [
      { event: EVENT.despacho, days: 5, sent: 9, due: 0 },
      { event: EVENT.ar, days: 10, sent: 2, lastDay: 6 }
    ],
    { key: 'projudi-duas-intimacoes', status: 'nova', received: 20 }
  ),
  projudi(
    '0001202',
    UNITS.civel2,
    'Auto Peças Exemplo Ltda',
    'Sicrano Lima',
    [
      { event: EVENT.despacho, days: 10, sent: 1, lastDay: 7 },
      { event: EVENT.ar, days: 15, sent: 12, due: 4 }
    ],
    {
      key: 'projudi-nova-depois-da-analise',
      status: 'concluido',
      owner: 'helena',
      analysis: 'endereco',
      version: 1,
      analysed: 1,
      message: 'Peça pronta para conferência.',
      received: 3
    }
  ),
  projudi(
    '0001203',
    UNITS.civel1,
    'Papelaria Teste ME',
    'Ciclano Rocha',
    [{ event: EVENT.decurso, days: 10, sent: 8, due: 6 }],
    {
      key: 'projudi-na-fila',
      status: 'na_fila',
      owner: 'rafael',
      running: true,
      message: '7 documento(s) coletado(s); aguardando a análise…',
      collected: true
    }
  ),
  projudi(
    '0001204',
    UNITS.juizado,
    'Móveis Exemplo Ltda',
    'José Exemplo dos Santos',
    [{ event: EVENT.ordinatorio, days: 15, sent: 13, due: 3 }],
    {
      key: 'projudi-completo',
      status: 'concluido',
      owner: 'helena',
      analysis: fullProjudiAnalysis,
      version: 3,
      message: 'Peça pronta para conferência.',
      events: fullProjudiEvents,
      calculation: FULL_SPEC,
      related: RELATED,
      collectedFiles: true,
      orientation:
        'Pedir o levantamento do valor bloqueado antes de tudo. O cliente tem pressa e aceita parcelar o saldo.',
      warnings: [
        'mov. 12.1: a imagem do aviso de recebimento não tem texto legível, mesmo depois da leitura por OCR.'
      ],
      received: 300,
      versions: [
        {
          version: 1,
          adendo: '',
          daysAgo: 72,
          by: 'rafael',
          providencia: 'Informar o pagamento parcial e pedir nova ordem de bloqueio pelo saldo.',
          name: 'Petição informa pagamento e requer bloqueio',
          filed: true
        },
        {
          version: 2,
          adendo: '',
          daysAgo: 2,
          by: 'helena',
          providencia: 'Requerer o levantamento do valor bloqueado e nova ordem SISBAJUD.',
          name: 'Petição levantamento'
        },
        {
          version: 3,
          adendo: 'Incluir a reiteração por 30 dias e mandar o demonstrativo em arquivo separado.',
          daysAgo: 1,
          by: 'helena'
        }
      ],
      oldFilings: [
        {
          version: 1,
          by: 'rafael',
          daysAgo: 71,
          tipo: 'manifestacao',
          mensagem: 'Intimação cumprida.',
          estado: 'cumprido'
        }
      ],
      waivers: [
        {
          notice: projudiNotice('Móveis Exemplo Ltda', UNITS.juizado, {
            event: 'JUNTADA DE INFORMAÇÃO DO SISTEMA RENAJUD',
            days: 5,
            sent: 130,
            due: -122
          }),
          version: 1,
          by: 'helena',
          daysAgo: 186,
          estado: 'cumprido',
          mensagem: 'Prazo renunciado.',
          ciencia: 1
        }
      ]
    }
  ),
  projudi(
    '0001205',
    UNITS.civel1,
    'Móveis Exemplo Ltda',
    'João Batista Nunes',
    [{ event: EVENT.despacho, days: 15, sent: 5, lastDay: 2 }],
    {
      key: 'projudi-concluido-sem-ciencia',
      status: 'concluido',
      analysis: 'homologacao',
      version: 1,
      message: 'Peça pronta para conferência.',
      received: 100
    }
  ),
  projudi(
    '0001206',
    UNITS.fazenda,
    'Construtora Modelo Ltda',
    'Município de Vila Modelo (fictício)',
    [{ event: EVENT.sentenca, days: 10, sent: 10, due: 8 }],
    {
      key: 'projudi-sem-peca',
      status: 'sem_peca',
      owner: 'rafael',
      kind: 'Procedimento Comum Cível',
      version: 1,
      message: 'Análise concluída, sem peça.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Aguardar o trânsito em julgado. A sentença foi integralmente favorável.',
          reason: 'A sentença julgou procedentes todos os pedidos e não há interesse em recorrer.',
          situation: 'sem_medida_cabivel'
        }),
      received: 200
    }
  ),
  projudi(
    '0001207',
    UNITS.civel2,
    'Clínica Modelo Odontologia Ltda',
    'Maria Modelo Ferreira',
    [{ event: EVENT.contestacao, sent: 4, lastDay: 5 }],
    {
      key: 'projudi-coletado',
      status: 'coletado',
      owner: 'helena',
      collected: true,
      collectedFiles: true,
      message: '7 documento(s) coletado(s); sem análise.',
      received: 90
    }
  ),
  projudi(
    '0001208',
    UNITS.juizado,
    'Ótica Exemplo Ltda',
    'Fulana da Silva Teste',
    [{ event: EVENT.despacho, days: 5, sent: 6, due: 1 }],
    {
      key: 'projudi-erro',
      status: 'erro',
      owner: 'helena',
      message:
        'O tribunal demorou demais para entregar o processo completo. Tente de novo mais tarde.',
      received: 120
    }
  ),
  projudi(
    '0001209',
    UNITS.civel1,
    'Academia Modelo Ltda',
    'Beltrano Alves',
    [{ event: EVENT.ar, days: 10, sent: 3, lastDay: 6 }],
    {
      key: 'projudi-cancelado',
      status: 'cancelado',
      message: 'Cancelado por Rafael Moreira.',
      received: 70
    }
  ),
  projudi(
    '0001210',
    UNITS.civel2,
    'Supermercado Fictício Ltda',
    'Ciclana Barros',
    [{ event: EVENT.contestacao, sent: 2, lastDay: 7 }],
    {
      key: 'projudi-coletando',
      status: 'coletando',
      owner: 'helena',
      running: true,
      message: 'Projudi (TJPR): baixando o processo completo (parte 2 de 3)…',
      received: 48
    }
  ),
  projudi(
    '0001211',
    UNITS.juizado,
    'Transportadora Exemplo Ltda',
    'Sicrana Prado Teste',
    [{ event: EVENT.sisbajud, days: 15, sent: 11, due: 5 }],
    {
      key: 'projudi-analisando',
      status: 'analisando',
      owner: 'rafael',
      running: true,
      collected: true,
      message: 'Lendo os autos e redigindo a peça…',
      received: 230
    }
  ),
  projudi(
    '0001212',
    UNITS.civel1,
    'Colégio Teste Ltda',
    'Fulano Martins Exemplo',
    [{ event: EVENT.decurso, days: 15, sent: 12, due: 2 }],
    {
      key: 'projudi-protocolando',
      status: 'protocolando',
      owner: 'helena',
      analysis: 'penhora',
      version: 1,
      running: true,
      message: 'Cumprindo o prazo e incluindo os arquivos assinados.',
      filing: {
        estado: 'preparando',
        mensagem: 'Cumprindo o prazo e incluindo os arquivos assinados.',
        by: 'helena',
        minutes: 1
      },
      received: 250
    }
  ),
  projudi(
    '0001213',
    UNITS.juizado,
    'Padaria Modelo Ltda',
    'Beltrana Costa Teste',
    [{ event: EVENT.deposito, days: 5, sent: 8, due: 3 }],
    {
      key: 'projudi-cumprido',
      status: 'concluido',
      owner: 'helena',
      analysis: 'alvara',
      version: 1,
      message: 'Intimação cumprida.',
      filing: filed({
        mensagem: 'Intimação cumprida.',
        by: 'helena',
        minutes: 150,
        tipo: 'alvara'
      }),
      received: 180
    }
  ),
  projudi(
    '0001214',
    UNITS.civel2,
    'Papelaria Teste ME',
    'Ciclano Freitas Modelo',
    [{ event: EVENT.ar, days: 15, sent: 10, due: 7 }],
    {
      key: 'projudi-incerto',
      status: 'concluido',
      owner: 'helena',
      analysis: 'endereco',
      version: 1,
      message: 'O envio pode ter sido concluído. Confira o movimento no Projudi antes de reenviar.',
      filing: {
        estado: 'incerto',
        mensagem:
          'O envio pode ter sido concluído. Confira o movimento no Projudi antes de reenviar.',
        by: 'helena',
        minutes: 210
      },
      received: 190
    }
  ),
  projudi(
    '0001215',
    UNITS.civel1,
    'Auto Peças Exemplo Ltda',
    'Fulana Ribeiro Teste',
    [{ event: EVENT.sisbajud, days: 15, sent: 5, lastDay: 3 }],
    {
      key: 'projudi-falhou',
      status: 'concluido',
      owner: 'helena',
      analysis: 'penhora',
      version: 1,
      message:
        'O Projudi não abriu o formulário de cumprimento do prazo. A intimação pode já ter sido aberta.',
      filing: {
        estado: 'falhou',
        ciencia: 1,
        mensagem:
          'O Projudi não abriu o formulário de cumprimento do prazo. A intimação pode já ter sido aberta.',
        by: 'helena',
        minutes: 320
      },
      received: 110
    }
  ),
  projudi(
    '0001216',
    UNITS.juizado,
    'Condomínio Edifício Fictício',
    'Sicrano Borges Teste',
    [{ event: EVENT.sentenca, days: 10, sent: 9, due: 6 }],
    {
      key: 'projudi-renunciado',
      status: 'sem_peca',
      owner: 'helena',
      version: 1,
      message: 'Prazo renunciado.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo recursal: a sentença homologou o acordo.',
          reason: 'A sentença homologou o acordo nos termos pedidos.',
          situation: 'sem_medida_cabivel'
        }),
      waivers: [
        { notice: 0, by: 'helena', minutes: 95, estado: 'cumprido', mensagem: 'Prazo renunciado.' }
      ],
      received: 160
    }
  ),
  projudi(
    '0001217',
    UNITS.civel2,
    'Ótica Exemplo Ltda',
    'Beltrano Nunes Modelo',
    [{ event: EVENT.sentenca, days: 10, sent: 7, due: 5 }],
    {
      key: 'projudi-renunciando',
      status: 'protocolando',
      owner: 'rafael',
      version: 1,
      running: true,
      message: 'Abrindo a intimação selecionada para renúncia.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo para recurso.',
          reason: 'A sentença é favorável e o cliente quer iniciar logo a cobrança.',
          situation: 'sem_medida_cabivel'
        }),
      waivers: [
        {
          notice: 0,
          by: 'rafael',
          minutes: 1,
          estado: 'preparando',
          mensagem: 'Abrindo a intimação selecionada para renúncia.'
        }
      ],
      received: 140
    }
  ),
  projudi(
    '0001218',
    UNITS.civel1,
    'Academia Modelo Ltda',
    'Fulano Teixeira Exemplo',
    [{ event: EVENT.sentenca, days: 10, sent: 8, due: 4 }],
    {
      key: 'projudi-renuncia-incerta',
      status: 'sem_peca',
      owner: 'helena',
      version: 1,
      message:
        'A renúncia pode ter sido registrada. Confira o movimento no Projudi antes de tentar novamente.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo para recurso.',
          reason: 'Não há interesse em recorrer da sentença.',
          situation: 'sem_medida_cabivel'
        }),
      waivers: [
        {
          notice: 0,
          by: 'helena',
          minutes: 400,
          estado: 'incerto',
          mensagem:
            'A renúncia pode ter sido registrada. Confira o movimento no Projudi antes de tentar novamente.'
        }
      ],
      received: 170
    }
  ),
  projudi(
    '0001219',
    UNITS.juizado,
    'Supermercado Fictício Ltda',
    'Sicrana Duarte Teste',
    [{ event: EVENT.despacho, days: 5, sent: 5, due: 1 }],
    {
      key: 'projudi-renuncia-falhou',
      status: 'sem_peca',
      owner: 'helena',
      version: 1,
      message: 'O navegador não concluiu a renúncia no Projudi.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Apenas tomar ciência da remarcação.',
          reason: 'O despacho só remarcou a audiência, sem prazo para manifestação.',
          situation: 'mera_ciencia'
        }),
      waivers: [
        {
          notice: 0,
          by: 'helena',
          minutes: 500,
          estado: 'falhou',
          mensagem: 'O navegador não concluiu a renúncia no Projudi.'
        }
      ],
      received: 130
    }
  ),
  projudi(
    '0001220',
    UNITS.civel2,
    'Transportadora Exemplo Ltda',
    'Ciclano Moura Teste',
    [
      { event: EVENT.despacho, days: 5, sent: 6, due: 2 },
      { event: EVENT.ar, days: 10, sent: 6, due: 6 },
      { event: EVENT.sisbajud, days: 15, sent: 6, due: 10 }
    ],
    {
      key: 'projudi-renuncia-parcial',
      status: 'concluido',
      owner: 'helena',
      version: 1,
      message: 'Prazo renunciado.',
      analysis: 'penhora',
      waivers: [
        {
          notice: 0,
          by: 'helena',
          minutes: 1500,
          estado: 'cumprido',
          mensagem: 'Prazo renunciado.'
        }
      ],
      received: 150
    }
  ),
  projudi(
    '0001221',
    UNITS.turma,
    'Colégio Teste Ltda',
    'Beltrana Moraes Exemplo',
    [
      {
        event: 'JUNTADA DE PETIÇÃO DE CONTRARRAZÕES',
        days: 10,
        sent: 3,
        lastDay: 6,
        appeal: true,
        grade: 2
      }
    ],
    {
      key: 'projudi-recurso-so-lista',
      status: 'nova',
      kind: 'Recurso Inominado Cível',
      received: 60
    }
  ),
  projudi(
    '0001222',
    UNITS.turma,
    'Construtora Modelo Ltda',
    'Fulano Peixoto Teste',
    [{ event: 'PROFERIDO ACÓRDÃO', days: 15, sent: 9, due: 9, appeal: true, grade: 2 }],
    {
      key: 'projudi-recurso-coletavel',
      status: 'nova',
      kind: 'Recurso Inominado Cível',
      // An address of this shape is what makes the server offer the case files of an appeal. Nothing opens it.
      url: 'https://projudi.tjpr.jus.br/projudi/processo/recursal/recurso.do?_tj=abc123',
      received: 210
    }
  ),
  projudi(
    '0001223',
    UNITS.civel1,
    'Padaria Modelo Ltda',
    'Sicrano Vargas Teste',
    [{ event: EVENT.contestacao, days: 15, sent: 20, due: -2 }],
    {
      key: 'projudi-vencido',
      status: 'concluido',
      owner: 'rafael',
      analysis: 'replica',
      version: 1,
      message: 'Peça pronta para conferência.',
      received: 480
    }
  ),

  // eproc, TJPR -----------------------------------------------------------------------------------
  eproc(
    'eproc',
    '5001300',
    'EXE01VC01',
    KINDS.execucao,
    'Móveis Exemplo Ltda',
    'Fulano Cardoso Teste',
    [{ event: EPROC_EVENT.despacho, days: 5, sent: 2, lastDay: 5 }],
    { key: 'eproc-nova', status: 'nova', received: 28 }
  ),
  eproc(
    'eproc',
    '5001301',
    'EXE03JE01',
    KINDS.juizado,
    'Clínica Modelo Odontologia Ltda',
    'Fulana Barros Exemplo',
    [
      {
        event: EPROC_EVENT.replica,
        subject: 'Prestação de serviços',
        sent: 6,
        hour: '10:00:18',
        lastDay: 1
      }
    ],
    {
      key: 'eproc-completo',
      status: 'concluido',
      owner: 'helena',
      analysis: fullEprocAnalysis,
      version: 2,
      message: 'Peça pronta para conferência.',
      events: fullEprocEvents,
      collectedFiles: true,
      orientation:
        'O cliente quer resolver em audiência, se a proposta for de pelo menos 70% do valor.',
      received: 145,
      versions: [
        {
          version: 1,
          adendo: '',
          daysAgo: 4,
          by: 'rafael',
          providencia: 'Apresentar réplica à contestação.',
          name: 'Réplica'
        },
        {
          version: 2,
          adendo: 'Citar a ficha de atendimento e concordar com a audiência por vídeo.',
          daysAgo: 1,
          by: 'helena'
        }
      ],
      oldFilings: [
        {
          version: 1,
          by: 'rafael',
          daysAgo: 100,
          evento: 'PETIÇÃO - EMENDA A INICIAL',
          estado: 'cumprido',
          recibo: 'Evento 5',
          mensagem: 'Petição protocolada no eproc.',
          prazos: [
            {
              seq: 4,
              ato: 'Despacho/Decisão',
              data: stamp(110, '14:05:51'),
              fim: '',
              pendente: false
            }
          ],
          documentos: ['Emenda à inicial.pdf']
        },
        {
          version: 1,
          by: 'helena',
          daysAgo: 60,
          evento: 'RENÚNCIA AO PRAZO',
          estado: 'cumprido',
          recibo: 'Evento 15',
          renuncia: 1,
          mensagem: 'Prazo renunciado no eproc.',
          prazos: [
            { seq: 14, ato: 'Petição', data: stamp(58, '17:20:02'), fim: '', pendente: false }
          ],
          documentos: []
        }
      ]
    }
  ),
  eproc(
    'eproc',
    '5001302',
    'EXE01VC01',
    KINDS.cumprimento,
    'Auto Peças Exemplo Ltda',
    'Beltrano Farias Teste',
    [{ event: EPROC_EVENT.despacho, sent: 9, due: 6 }],
    {
      key: 'eproc-protocolado',
      status: 'concluido',
      owner: 'helena',
      analysis: 'penhora',
      version: 1,
      message: 'Petição protocolada no eproc.',
      filing: filed({
        by: 'helena',
        minutes: 260,
        evento: 'PETIÇÃO',
        recibo: 'Evento 42',
        mensagem: 'Petição protocolada no eproc.'
      }),
      received: 175
    }
  ),
  eproc(
    'eproc',
    '5001303',
    'EXE01VC01',
    KINDS.monitoria,
    'Papelaria Teste ME',
    'Sicrano Pinto Modelo',
    [{ event: EPROC_EVENT.ordinatorio, sent: 8, due: 7 }],
    {
      key: 'eproc-incerto',
      status: 'concluido',
      owner: 'helena',
      analysis: 'endereco',
      version: 1,
      message:
        'O eproc pode ter recebido a petição. Confira o evento nos autos antes de autorizar outro envio.',
      filing: {
        estado: 'incerto',
        by: 'helena',
        minutes: 75,
        evento: 'PETIÇÃO',
        mensagem:
          'O eproc pode ter recebido a petição. Confira o evento nos autos antes de autorizar outro envio. Detalhe: A página do eproc não respondeu depois do envio.'
      },
      received: 155
    }
  ),
  eproc(
    'eproc',
    '5001304',
    'EXE03JE01',
    KINDS.juizado,
    'Ótica Exemplo Ltda',
    'Ciclana Gomes Teste',
    [{ event: EPROC_EVENT.replica, sent: 7, due: 8 }],
    {
      key: 'eproc-falhou',
      status: 'concluido',
      owner: 'helena',
      analysis: 'replica',
      version: 2,
      message: 'O eproc não confirmou o recebimento do PDF da petição. Nada foi protocolado.',
      versions: [
        {
          version: 1,
          adendo: '',
          daysAgo: 1,
          by: 'helena',
          providencia: 'Apresentar réplica.',
          name: 'Réplica'
        },
        { version: 2, adendo: 'Corrigir o nome da parte ré.', daysAgo: 0, by: 'helena' }
      ],
      filing: {
        estado: 'falhou',
        version: 1,
        by: 'helena',
        minutes: 640,
        evento: 'RÉPLICA',
        mensagem: 'O eproc não confirmou o recebimento do PDF da petição. Nada foi protocolado.'
      },
      received: 165
    }
  ),
  eproc(
    'eproc',
    '5001305',
    'EXE01VC01',
    KINDS.comum,
    'Construtora Modelo Ltda',
    'Fulana Queiroz Teste',
    [{ event: EPROC_EVENT.sentenca, sent: 10, due: 5 }],
    {
      key: 'eproc-renunciado',
      status: 'sem_peca',
      owner: 'rafael',
      version: 1,
      message: 'Prazo renunciado no eproc.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo para recurso.',
          reason: 'A sentença foi integralmente favorável.',
          situation: 'sem_medida_cabivel'
        }),
      filing: filed({
        by: 'rafael',
        minutes: 1700,
        renuncia: 1,
        evento: 'RENÚNCIA AO PRAZO',
        recibo: 'Evento 33',
        mensagem: 'Prazo renunciado no eproc.'
      }),
      received: 240
    }
  ),
  eproc(
    'eproc',
    '5001306',
    'EXE03JE01',
    KINDS.juizado,
    'Colégio Teste Ltda',
    'Beltrana Amaral Modelo',
    [{ event: EPROC_EVENT.sentenca, days: 10, sent: 6, due: 7 }],
    {
      key: 'eproc-renunciando',
      status: 'protocolando',
      owner: 'helena',
      version: 1,
      running: true,
      message: 'Escolhendo o evento de renúncia ao prazo no eproc.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo para recurso.',
          reason: 'A sentença homologou o acordo.',
          situation: 'sem_medida_cabivel'
        }),
      filing: {
        estado: 'preparando',
        by: 'helena',
        minutes: 1,
        renuncia: 1,
        evento: 'RENÚNCIA AO PRAZO',
        mensagem: 'Escolhendo o evento de renúncia ao prazo no eproc.'
      },
      received: 135
    }
  ),
  eproc(
    'eproc',
    '5001307',
    'EXE01VC01',
    KINDS.comum,
    'Transportadora Exemplo Ltda',
    'Sicrano Dias Exemplo',
    [{ event: EPROC_EVENT.sentenca, sent: 8, due: 9 }],
    {
      key: 'eproc-renuncia-incerta',
      status: 'sem_peca',
      owner: 'helena',
      version: 1,
      message:
        'O eproc pode ter registrado a renúncia. Confira o evento nos autos antes de tentar novamente.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo para recurso.',
          reason: 'Não há interesse em recorrer.',
          situation: 'sem_medida_cabivel'
        }),
      filing: {
        estado: 'incerto',
        by: 'helena',
        minutes: 900,
        renuncia: 1,
        evento: 'RENÚNCIA AO PRAZO',
        mensagem:
          'O eproc pode ter registrado a renúncia. Confira o evento nos autos antes de tentar novamente. Detalhe: A página do eproc não respondeu depois do envio.'
      },
      received: 185
    }
  ),
  eproc(
    'eproc',
    '5001308',
    'EXE03JE01',
    KINDS.juizado,
    'Academia Modelo Ltda',
    'Ciclano Torres Teste',
    [
      { event: EPROC_EVENT.sentenca, days: 10, sent: 7, due: 3 },
      { event: EPROC_EVENT.ordinatorio, days: 5, sent: 7, hour: '17:09:02', due: 3 }
    ],
    {
      key: 'eproc-renuncia-falhou',
      status: 'sem_peca',
      owner: 'helena',
      version: 1,
      message: stuckMessage(STUCK_PDFS),
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar aos dois prazos.',
          reason: 'O processo foi encerrado por acordo.',
          situation: 'sem_medida_cabivel'
        }),
      filing: {
        estado: 'falhou',
        by: 'helena',
        minutes: 1300,
        renuncia: 1,
        evento: 'RENÚNCIA AO PRAZO',
        mensagem: stuckMessage(STUCK_PDFS),
        parados: STUCK_PDFS
      },
      received: 195
    }
  ),
  eproc(
    'eproc',
    '5001309',
    'EXE01VC01',
    KINDS.cumprimento,
    'Móveis Exemplo Ltda',
    'Fulano Neves Teste',
    [{ event: EPROC_EVENT.calculos, sent: 5, due: 9 }],
    {
      key: 'eproc-calculando',
      status: 'calculando',
      owner: 'rafael',
      running: true,
      collected: true,
      message: 'Atualizando o débito com os índices oficiais…',
      received: 125
    }
  ),
  eproc(
    'eproc',
    '5001310',
    'EXE03JE01',
    KINDS.juizado,
    'Papelaria Teste ME',
    'Beltrano Leal Teste',
    [{ event: EPROC_EVENT.replica, sent: 5, due: 10 }],
    {
      key: 'eproc-corrigindo',
      status: 'corrigindo',
      owner: 'helena',
      running: true,
      collected: true,
      message: 'Corrigindo a peça, tentativa 1 de 2…',
      received: 115
    }
  ),
  eproc(
    'eproc',
    '5001311',
    'EXE01VC01',
    KINDS.execucao,
    'Supermercado Fictício Ltda',
    'Sicrana Melo Teste',
    [{ event: EPROC_EVENT.despacho, sent: 4, due: 11 }],
    {
      key: 'eproc-gerando',
      status: 'gerando',
      owner: 'helena',
      running: true,
      collected: true,
      message: 'Montando o PDF e o Word…',
      received: 105
    }
  ),
  eproc(
    'eproc',
    '5001312',
    'EXE01VC01',
    KINDS.comum,
    'Condomínio Edifício Fictício',
    'Ciclana Reis Exemplo',
    [{ event: EPROC_EVENT.despacho, days: 10, sent: 6, due: 0 }],
    {
      key: 'eproc-depende-do-cliente',
      status: 'sem_peca',
      owner: 'rafael',
      version: 1,
      message: 'Análise concluída, sem peça.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Confirmar com o cliente se ele aceita a proposta de acordo.',
          reason:
            'A parte ré ofereceu pagar 60% do débito em seis parcelas. Só o cliente pode aceitar ou recusar.',
          situation: 'dispensa_expressa',
          depends: true
        }),
      received: 140
    }
  ),
  eproc(
    'eproc',
    '5001313',
    'EXE01VC01',
    KINDS.comum,
    'Ótica Exemplo Ltda',
    'Fulano Sales Teste',
    [],
    {
      key: 'eproc-cadastrado',
      status: 'coletado',
      present: false,
      registered: true,
      collected: true,
      collectedFiles: true,
      message: '6 documento(s) coletado(s); sem análise.'
    }
  ),

  // Other courts ----------------------------------------------------------------------------------
  eproc(
    'eproc_tjsc',
    '5001320',
    'MOD02VC01',
    KINDS.comum,
    'Móveis Exemplo Ltda',
    'Beltrana Schmidt Teste',
    [{ event: EPROC_EVENT.replica, sent: 5, lastDay: 3 }],
    { key: 'tjsc-nova', status: 'nova', received: 130 }
  ),
  eproc(
    'eproc_tjsc',
    '5001321',
    'MOD02VC01',
    KINDS.execucao,
    'Transportadora Exemplo Ltda',
    'Sicrano Weber Modelo',
    [
      { event: EPROC_EVENT.despacho, days: 5, sent: 6, due: 2 },
      { event: EPROC_EVENT.ordinatorio, days: 15, sent: 6, hour: '17:10:41', due: 12 }
    ],
    {
      key: 'tjsc-concluido',
      status: 'concluido',
      owner: 'rafael',
      analysis: 'penhora',
      version: 1,
      message: 'Peça pronta para conferência.',
      received: 150
    }
  ),
  eproc(
    'eproc_tjsc',
    '5001322',
    'MOD02VC01',
    KINDS.monitoria,
    'Colégio Teste Ltda',
    'Ciclano Kruger Teste',
    [{ event: EPROC_EVENT.despacho, sent: 3, lastDay: 6 }],
    {
      key: 'tjsc-coletado',
      status: 'coletado',
      collected: true,
      collectedFiles: true,
      message: '7 documento(s) coletado(s); sem análise.',
      received: 80
    }
  ),
  eproc(
    'eproc_tjrs',
    '5001330',
    'TES01VC01',
    KINDS.cumprimento,
    'Auto Peças Exemplo Ltda',
    'Fulana Silveira Teste',
    [{ event: EPROC_EVENT.calculos, sent: 9, due: 5 }],
    {
      key: 'tjrs-concluido',
      status: 'concluido',
      analysis: 'alvara',
      version: 1,
      message: 'Peça pronta para conferência.',
      received: 260
    }
  ),
  eproc(
    'eproc_tjrs',
    '5001331',
    'TES01VC01',
    KINDS.comum,
    'Clínica Modelo Odontologia Ltda',
    'Beltrano Machado Teste',
    [{ event: EPROC_EVENT.despacho, days: 5, sent: 4, lastDay: 4 }],
    { key: 'tjrs-nova', status: 'nova', received: 98 }
  ),
  eproc(
    'eproc_jfpr',
    '5001340',
    'EXEJF01',
    KINDS.comum,
    'Construtora Modelo Ltda',
    'Autarquia Federal Fictícia',
    [{ event: EPROC_EVENT.replica, subject: 'Contratos administrativos', sent: 3, lastDay: 6 }],
    { key: 'jfpr-nova', status: 'nova', received: 76 }
  ),
  eproc(
    'eproc_jfpr',
    '5001341',
    'EXEJF01',
    KINDS.comum,
    'Transportadora Exemplo Ltda',
    'Empresa Pública Fictícia',
    [{ event: EPROC_EVENT.sentenca, subject: 'Contratos administrativos', sent: 11, due: 13 }],
    {
      key: 'jfpr-sem-peca',
      status: 'sem_peca',
      version: 1,
      message: 'Análise concluída, sem peça.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Aguardar o trânsito em julgado.',
          reason: 'O pedido foi acolhido por inteiro.',
          situation: 'sem_medida_cabivel'
        }),
      received: 270
    }
  ),
  eproc(
    'eproc_tjpr_2g',
    '0001350',
    'EXECAM05',
    KINDS.apelacao,
    'Padaria Modelo Ltda',
    'Sicrana Braga Teste',
    [{ event: EPROC_EVENT.ordinatorio, sent: 4, lastDay: 5 }],
    { key: 'tjpr-segundo-grau', status: 'nova', received: 88 }
  ),
  eproc(
    'eproc_trf4_2g',
    '5001360',
    'EXETUR03',
    KINDS.apelacao,
    'Construtora Modelo Ltda',
    'Autarquia Federal Fictícia',
    [{ event: EPROC_EVENT.sentenca, sent: 6, due: 14 }],
    { key: 'trf4-segundo-grau', status: 'nova', received: 142 }
  ),
  ...scenarioCases()
]

/**
 * Ready cases for the automated tests, one for each scenario of the fake robot (the last two digits of the
 * sequential number). 0001… and 5001… are for filing, 0002… and 5002… for waiving.
 */
function scenarioCases() {
  const names = {
    90: 'sucesso',
    91: 'recusa',
    92: 'incerto',
    93: 'lento',
    94: 'queda',
    95: 'falha'
  }
  return Object.entries(names).flatMap(([suffix, name], index) => {
    const ready = { status: 'concluido', version: 1, message: 'Peça pronta para conferência.' }
    const idle = {
      status: 'sem_peca',
      version: 1,
      message: 'Análise concluída, sem peça.',
      analysis: (item) =>
        noPetition(item, {
          advice: 'Renunciar ao prazo.',
          reason: 'Não há providência a tomar neste prazo.',
          situation: 'mera_ciencia'
        })
    }
    const due = 14 + index
    return [
      projudi(
        `00012${suffix}`,
        UNITS.civel1,
        'Cenário de Teste Ltda',
        `Protocolo Projudi, ${name}`,
        [{ event: EVENT.ar, days: 15, sent: 3, due }],
        {
          key: `cenario-projudi-protocolo-${name}`,
          analysis: 'endereco',
          received: 300 + index,
          ...ready
        }
      ),
      projudi(
        `00022${suffix}`,
        UNITS.civel1,
        'Cenário de Teste Ltda',
        `Renúncia Projudi, ${name}`,
        [{ event: EVENT.despacho, days: 15, sent: 3, due }],
        { key: `cenario-projudi-renuncia-${name}`, received: 310 + index, ...idle }
      ),
      eproc(
        'eproc',
        `50013${suffix}`,
        'EXE01VC01',
        KINDS.comum,
        'Cenário de Teste Ltda',
        `Protocolo eproc, ${name}`,
        [{ event: EPROC_EVENT.ordinatorio, sent: 3, due }],
        {
          key: `cenario-eproc-protocolo-${name}`,
          analysis: 'endereco',
          received: 320 + index,
          ...ready
        }
      ),
      eproc(
        'eproc',
        `50023${suffix}`,
        'EXE01VC01',
        KINDS.comum,
        'Cenário de Teste Ltda',
        `Renúncia eproc, ${name}`,
        [{ event: EPROC_EVENT.despacho, sent: 3, due }],
        { key: `cenario-eproc-renuncia-${name}`, received: 330 + index, ...idle }
      )
    ]
  })
}

for (const item of CASES) {
  item.number = caseNumber(item.system, item.seq)
  item.client ??= ''
}

// ---------------------------------------------------------------------------- finished work, for home

/** Filings of the last two months: [days ago, person, court, waiver]. Weekends have none. */
export function pastFilings() {
  const out = []
  const people = ['helena', 'helena', 'rafael', 'helena', 'rafael']
  const systems = ['projudi', 'projudi', 'eproc', 'eproc_tjsc', 'projudi', 'eproc', 'eproc_jfpr']
  const daily = [3, 4, 2, 5, 3, 1, 4, 2, 3, 6, 2, 3, 4]
  let count = 0
  for (let back = 0; back < 62; back++) {
    const date = addDays(TODAY, -back)
    if (date.getUTCDay() % 6 === 0) continue
    // Today only what the seeded cases themselves show.
    const amount = back === 0 ? 0 : daily[back % daily.length]
    for (let i = 0; i < amount; i++) {
      out.push({
        at: at(
          date,
          `${String(9 + ((i * 3 + back) % 9)).padStart(2, '0')}:${String((count * 7) % 60).padStart(2, '0')}`
        ),
        by: people[count % people.length],
        system: systems[count % systems.length],
        waiver: count % 6 === 4
      })
      count++
    }
  }
  return out
}

export const ARCHIVED = ['projudi', 'eproc', 'eproc_tjsc', 'eproc_jfpr'].flatMap((system, s) =>
  Array.from({ length: 3 }, (_, i) => ({
    system,
    number: caseNumber(system, `${system === 'projudi' ? '000' : '500'}08${s}${i}`, YEAR - 1),
    client: ['Móveis Exemplo Ltda', 'Padaria Modelo Ltda', 'Colégio Teste Ltda'][i],
    other: ['Fulano Antigo Teste', 'Beltrana Antiga Teste', 'Sicrano Antigo Teste'][i],
    unit: system === 'projudi' ? UNITS.civel1 : 'Juízo da 1ª Vara Cível de Cidade Exemplo'
  }))
)

// ------------------------------------------------------------------------------ lists, rules, indexes

const minutes = (count) => ago({ minutes: count }).toISOString()

export const LISTS = [
  { sistema: 'projudi', atualizado_em: minutes(12), tentativa_em: minutes(12) },
  { sistema: 'eproc', atualizado_em: minutes(25), tentativa_em: minutes(25) },
  {
    sistema: 'eproc_tjsc',
    atualizado_em: minutes(185),
    tentativa_em: minutes(4),
    falhas: 2,
    mensagem: 'erro',
    avisos: ['O eproc do TJSC está fora do ar no momento. Tente de novo mais tarde.']
  },
  {
    sistema: 'eproc_tjrs',
    atualizado_em: minutes(1530),
    tentativa_em: minutes(120),
    falhas: 1,
    mensagem: 'erro',
    avisos: [
      'O último login foi recusado: O TJRS recusou o usuário ou a senha. O sistema não tenta de novo sozinho, para não bloquear a conta: corrija em Configurações › Tribunais e use “Testar login”.'
    ]
  },
  { sistema: 'eproc_jfpr', atualizado_em: minutes(64), tentativa_em: minutes(64) },
  { sistema: 'eproc_tjpr_2g', atualizado_em: minutes(26), tentativa_em: minutes(26) },
  { sistema: 'eproc_trf4_2g', atualizado_em: minutes(48), tentativa_em: minutes(48) }
]

export const RULES = [
  {
    escopo: 'Geral',
    texto:
      'Tratar o cliente pelo nome da empresa na petição e pelo primeiro nome nas mensagens. Não usar juridiquês nas mensagens ao cliente.',
    by: 'helena',
    days: 41
  },
  {
    escopo: 'Cumprimento de sentença e execução',
    texto:
      'Quando o bloqueio SISBAJUD for parcial e o executado não se manifestar, pedir na mesma petição o levantamento do valor e nova ordem com reiteração por 30 dias.',
    by: 'helena',
    days: 1,
    origem: 'case'
  },
  {
    escopo: 'Projudi',
    texto:
      'Citar os documentos pelo movimento, no formato "mov. 12.1", e nunca pela página do PDF.',
    by: 'rafael',
    days: 33
  },
  {
    escopo: 'eproc',
    texto: 'Citar os documentos pelo evento e pela sigla, como em "evento 8, DESPADEC1".',
    by: 'rafael',
    days: 33
  },
  {
    escopo: 'Cálculos',
    texto:
      'Usar IPCA-15 com juros pela taxa legal. Abater os pagamentos na data em que ocorreram e mandar o demonstrativo em arquivo separado.',
    by: 'helena',
    days: 20
  },
  {
    escopo: 'Juizado Especial',
    texto: 'Não pedir honorários de sucumbência em primeiro grau (art. 55 da Lei nº 9.099/95).',
    by: 'helena',
    days: 58
  },
  {
    escopo: 'Recursos',
    texto: 'Abrir as razões com um resumo de até cinco linhas do erro da decisão.',
    by: 'rafael',
    days: 15,
    ativo: 0
  },
  {
    escopo: 'Mensagens e relatórios',
    texto: 'Terminar a mensagem ao cliente dizendo qual é o próximo passo e em quanto tempo.',
    by: 'helena',
    days: 7
  },
  {
    escopo: 'Cálculos',
    texto: 'Usar INPC nos contratos anteriores a 2024.',
    by: 'rafael',
    days: 70,
    ativo: 0
  }
]

/** indexSeries makes up monthly rates for the calculation, from January five years ago to last month. */
export function indexSeries() {
  const rows = []
  const add = (serie, month, valor) =>
    rows.push({ serie, competencia: isoDay(month).slice(0, 7), valor, fonte: 'Valor fictício' })
  const last = new Date(Date.UTC(YEAR, TODAY.getUTCMonth() - 1, 1))
  for (let n = 0; ; n++) {
    const month = new Date(Date.UTC(YEAR - 5, n, 1))
    if (month > new Date(Date.UTC(YEAR, TODAY.getUTCMonth(), 1))) break
    const wave = Math.sin(n * 0.9) * 0.28 + Math.cos(n * 0.37) * 0.12
    const closed = month <= last
    // The IPCA-15 of a month comes out before the month ends; the others, in the next one.
    if (closed || TODAY.getUTCDate() >= 26) add('ipca15', month, (0.41 + wave).toFixed(2))
    if (closed) {
      add('ipca', month, (0.4 + wave * 0.9).toFixed(2))
      add('inpc', month, (0.38 + wave * 1.1).toFixed(2))
      add('selic', month, (0.94 + Math.sin(n * 0.2) * 0.18).toFixed(4))
    }
    if (month >= new Date(Date.UTC(2024, 7, 1))) {
      add('taxa_legal', month, (0.58 + Math.sin(n * 0.5) * 0.14).toFixed(6))
    }
  }
  return rows
}

export { FULL_SPEC, TODAY, YEAR, brDateTime, longDate, noticeKey }
