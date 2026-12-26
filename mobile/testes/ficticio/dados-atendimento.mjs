// People and conversations of the fictitious office. Every name, number and address here is invented: the
// phones are of the +55 11 90000 range and the e-mails use .invalid or example.com, which never exist.
import { STUCK_TEXT } from './canais.mjs'

export const EMAIL_DOMAIN = 'exemplo.invalid'

const CONVERSATIONS_WORK = [
  'conversations:read_all',
  'conversations:read_unassigned',
  'conversations:read_assigned',
  'conversations:read_team_inbox',
  'conversations:read_team_all',
  'conversations:read',
  'conversations:write',
  'conversations:update_user_assignee',
  'conversations:update_team_assignee',
  'conversations:update_priority',
  'conversations:update_status',
  'conversations:update_tags',
  'messages:read',
  'messages:write',
  'messages:write_private',
  'view:manage',
  'contacts:read_all',
  'contacts:read',
  'contacts:write',
  'contact_notes:read',
  'contact_notes:write'
]

export const ROLES = [
  {
    name: 'Advogado',
    description: 'Conversas, contatos e Viajud, sem protocolar nem administrar.',
    permissions: [...CONVERSATIONS_WORK, 'viajud:read', 'viajud:write']
  },
  {
    name: 'Atendimento',
    description: 'Conversas e contatos, sem acesso ao Viajud.',
    permissions: [...CONVERSATIONS_WORK, 'contacts:block']
  },
  {
    name: 'Consulta de prazos',
    description: 'Só leitura do Viajud.',
    permissions: ['viajud:read']
  }
]

export const TEAMS = [
  { key: 'civel', name: 'Cível', emoji: '⚖️' },
  { key: 'cobranca', name: 'Cobrança', emoji: '💰' }
]

export const AGENTS = [
  {
    key: 'helena',
    first_name: 'Helena',
    last_name: 'Duarte',
    roles: ['Admin'],
    teams: ['Cível', 'Cobrança'],
    avatar: {
      background: '#f3d9c9',
      hair: '#4a2c20',
      skin: '#e8b596',
      shirt: '#7b3f8c',
      longHair: true
    }
  },
  {
    key: 'rafael',
    first_name: 'Rafael',
    last_name: 'Moreira',
    roles: ['Advogado'],
    teams: ['Cível', 'Cobrança'],
    avatar: { background: '#c9dff3', hair: '#2b2320', skin: '#c98e6b', shirt: '#27506b' }
  },
  {
    key: 'camila',
    first_name: 'Camila',
    last_name: 'Prado',
    roles: ['Atendimento'],
    teams: ['Cobrança']
  },
  {
    key: 'bruno',
    first_name: 'Bruno',
    last_name: 'Siqueira',
    roles: ['Consulta de prazos'],
    teams: []
  }
]

export const TAGS = [
  'acordo',
  'audiência',
  'cobrança',
  'documentos',
  'dúvida',
  'pagamento',
  'segunda via',
  'urgente'
]

export const ATTRIBUTES = [
  { applies_to: 'contact', key: 'cpf_cnpj', name: 'CPF ou CNPJ', data_type: 'text' },
  {
    applies_to: 'contact',
    key: 'tipo_de_cliente',
    name: 'Tipo de cliente',
    data_type: 'list',
    values: ['Cliente', 'Devedor', 'Parceiro']
  },
  { applies_to: 'contact', key: 'cliente_desde', name: 'Cliente desde', data_type: 'date' },
  {
    applies_to: 'contact',
    key: 'aceita_mensagens',
    name: 'Aceita mensagens',
    data_type: 'checkbox'
  },
  {
    applies_to: 'conversation',
    key: 'numero_do_processo',
    name: 'Número do processo',
    data_type: 'text'
  },
  {
    applies_to: 'conversation',
    key: 'valor_em_aberto',
    name: 'Valor em aberto',
    data_type: 'number'
  },
  {
    applies_to: 'conversation',
    key: 'termo_assinado',
    name: 'Termo assinado',
    data_type: 'checkbox'
  },
  {
    applies_to: 'conversation',
    key: 'pasta_do_cliente',
    name: 'Pasta do cliente',
    data_type: 'link'
  }
].map((attribute) => ({
  values: [],
  regex: '',
  regex_hint: '',
  description: `${attribute.name} (exemplo)`,
  ...attribute
}))

// Three contacts have no e-mail and one no phone; `email: true` makes the address from the name.
const contact = (key, first_name, last_name, number, extra = {}) => ({
  key,
  first_name,
  last_name,
  phone: number ? `119000001${number}` : '',
  email: extra.email ?? `${key}@example.com`,
  ...extra
})

export const CONTACTS = [
  contact('marcos.antunes', 'Marcos', 'Antunes', '01', {
    attributes: {
      cpf_cnpj: '00.000.000/0000-00',
      tipo_de_cliente: 'Cliente',
      cliente_desde: '2024-03-11',
      aceita_mensagens: true
    },
    notes: [
      ['helena', 'Sócio da Móveis Exemplo Ltda. Prefere falar por WhatsApp, de manhã.'],
      ['camila', 'Pediu para enviar os boletos com o nome da empresa no assunto.']
    ]
  }),
  contact('beatriz.nogueira', 'Beatriz', 'Nogueira', '02', {
    attributes: {
      cpf_cnpj: '00.000.000/0000-00',
      tipo_de_cliente: 'Cliente',
      cliente_desde: '2025-08-04'
    },
    notes: [
      [
        'rafael',
        'Gerente jurídica da Metalúrgica Modelo S.A. Responde com cópia para o financeiro.'
      ]
    ]
  }),
  contact('joao.nunes', 'João Batista', 'Nunes', '03', {
    email: '',
    attributes: { cpf_cnpj: '000.000.000-00', tipo_de_cliente: 'Devedor', aceita_mensagens: true }
  }),
  contact('larissa.figueiredo', 'Larissa', 'Figueiredo', '04'),
  contact('pedro.sales', 'Pedro Henrique', 'Sales', '05'),
  contact('sonia.meireles', 'Sônia', 'Meireles', '06', {
    attributes: { tipo_de_cliente: 'Cliente' }
  }),
  contact('ana.ribas', 'Ana Clara', 'Ribas', '07'),
  contact('fernando.queiroz', 'Fernando', 'Queiroz', '08'),
  contact('patricia.lemos', 'Patrícia', 'Lemos', ''),
  contact('ricardo.tavares', 'Ricardo', 'Tavares', '10'),
  contact('juliana.prates', 'Juliana', 'Prates', '11', {
    attributes: { tipo_de_cliente: 'Cliente', cliente_desde: '2026-01-19' }
  }),
  contact('eduardo.vilela', 'Eduardo', 'Vilela', '12', {
    email: '',
    attributes: { cpf_cnpj: '000.000.000-00', tipo_de_cliente: 'Devedor' }
  }),
  contact('marcia.toledo', 'Márcia', 'Toledo', '13'),
  contact('rodrigo.assis', 'Rodrigo', 'Assis', '14'),
  contact('vanessa.guimaraes', 'Vanessa', 'Guimarães', '15'),
  contact('thiago.bastos', 'Thiago', 'Bastos', '16'),
  contact('claudia.rezende', 'Cláudia', 'Rezende', '17'),
  contact('luciana.paiva', 'Luciana', 'Paiva', '18'),
  contact('otavio.barreto', 'Otávio', 'Barreto', '19'),
  contact('silvia.cardoso', 'Sílvia', 'Cardoso', '20'),
  contact('renato.falcao', 'Renato', 'Falcão', '21', {
    blocked: true,
    notes: [['camila', 'Bloqueado: mandava propaganda todos os dias.']]
  }),
  contact('daniela.moura', 'Daniela', 'Moura', '22'),
  contact('igor.santana', 'Igor', 'Santana', '23'),
  contact('priscila.arantes', 'Priscila', 'Arantes', '24'),
  contact('alexandre.dantas', 'Alexandre', 'Dantas', '25'),
  contact('monica.vasques', 'Mônica', 'Vasques', '26'),
  contact('sem.nome', '+55 11 90000-0128', '', '28', { email: '' }),
  contact('gabriela.teles', 'Gabriela', 'Teles', '29'),
  contact('helio.braganca', 'Hélio', 'Bragança', '30'),
  contact('isabela.fontes', 'Isabela', 'Fontes', '31'),
  contact('leandro.pimentel', 'Leandro', 'Pimentel', '32'),
  contact(
    'maria.nascimento',
    'Maria Aparecida dos Santos de Oliveira',
    'Nascimento e Albuquerque',
    '33',
    { attributes: { tipo_de_cliente: 'Cliente' } }
  ),
  contact('nelson.quintana', 'Nelson', 'Quintana', '34'),
  contact('yasmin.coelho', 'Yasmin', 'Coelho', '35')
]

export const MACROS = [
  {
    name: 'Boas-vindas',
    visibility: 'all',
    text: 'Olá! Aqui é do Escritório Exemplo. Recebemos a sua mensagem e já vamos te responder.',
    when: ['replying', 'starting_conversation']
  },
  {
    name: 'Pedir documentos',
    visibility: 'all',
    text: 'Para dar andamento, preciso dos documentos abaixo:\n- Documento com foto\n- Comprovante de endereço\n- Contrato assinado, se houver\n\nPode mandar por aqui mesmo.',
    when: ['replying'],
    actions: [
      { type: 'add_tags', value: ['documentos'] },
      { type: 'set_priority', priority: 'Medium' }
    ]
  },
  {
    name: 'Segunda via do boleto',
    visibility: 'team',
    team: 'cobranca',
    text: 'Segue a segunda via do boleto. O vencimento é em *3 dias*. Depois do pagamento, a baixa leva até 2 dias úteis.',
    when: ['replying'],
    actions: [{ type: 'add_tags', value: ['segunda via', 'cobrança'] }]
  },
  {
    name: 'Encerrar atendimento',
    visibility: 'all',
    text: 'Fico à disposição se precisar de mais alguma coisa. Tenha um ótimo dia!',
    when: ['replying'],
    actions: [{ type: 'set_status', status: 'Resolved' }]
  },
  {
    name: 'Passar para o Cível',
    visibility: 'all',
    text: '',
    when: ['replying', 'adding_private_note'],
    actions: [
      { type: 'assign_team', team: 'civel' },
      { type: 'set_priority', priority: 'High' }
    ]
  },
  {
    name: 'Minha assinatura longa',
    visibility: 'user',
    owner: 'helena',
    text: 'Atenciosamente,\n\nHelena Duarte\nEscritório Exemplo Advocacia\nRua do Modelo, 100, Cidade Exemplo',
    when: ['replying', 'starting_conversation']
  }
]

// ------------------------------------------------------------------------------------ conversations

/**
 * A message is [when, who, text, options]. `when` is "-6 08:41" (days ago and the office's clock) or "-95m"
 * (minutes ago); `who` is "c" (the contact) or an agent. Options: key, note, act, quote, react, file, html,
 * failed, pending, phone, forwarded, unsupported, deleted, mention, transcript, mail, csat, suggestion.
 */
const LONG_CHAT = [
  ['-6 08:41', 'c', 'Bom dia! Aqui é o Marcos, da Móveis Exemplo. Falo com o escritório?'],
  ['-6 08:42', 'camila', '', { act: ['self_assign'] }],
  [
    '-6 08:44',
    'camila',
    'Bom dia, Marcos! Fala sim, aqui é a Camila. Como posso ajudar?',
    { key: 'ola' }
  ],
  [
    '-6 08:45',
    'c',
    'Queria saber do processo contra o *João Batista*, aquele das notas promissórias',
    { quote: 'ola' }
  ],
  ['-6 08:45', 'c', 'faz tempo que não tenho notícia 😅'],
  [
    '-6 08:47',
    'camila',
    'Claro! Vou pedir para a Dra. Helena, que acompanha esse caso, falar com você por aqui.',
    { react: [['c', '👍']] }
  ],
  ['-6 08:48', 'camila', '', { act: ['assigned_team_change', 'Cível'] }],
  ['-6 08:48', 'camila', '', { act: ['assigned_user_change', 'Helena Duarte'] }],
  [
    '-6 08:49',
    'camila',
    'É o cliente das notas promissórias. Ele quer um resumo do andamento.',
    { note: true, mention: 'helena' }
  ],
  ['-6 09:12', 'helena', 'Bom dia, Marcos. Aqui é a Helena.'],
  [
    '-6 09:13',
    'helena',
    'O juiz deu andamento ontem: o executado foi citado e *não pagou no prazo*. Agora o próximo passo é atualizar o valor e pedir a penhora online.',
    { key: 'andamento', react: [['c', '👏']] }
  ],
  ['-6 09:15', 'c', 'Ótima notícia'],
  ['-6 09:15', 'c', 'E o que você precisa de mim?'],
  [
    '-6 09:21',
    'helena',
    'Para o pedido, preciso de:\n1. Notas promissórias digitalizadas, frente e verso\n2. Contrato assinado\n3. Comprovantes, se houve pagamento parcial\n\nPode mandar por aqui mesmo.',
    { key: 'lista' }
  ],
  ['-6 09:22', 'c', 'Combinado, separo hoje'],
  ['-6 09:22', 'c', '👍'],

  ['-5 10:05', 'c', '', { file: 'contrato' }],
  [
    '-5 10:06',
    'c',
    'Essa é a casa que está no nome dele. Fica na _Rua do Modelo, 120_.',
    { file: 'casa', key: 'casa' }
  ],
  [
    '-5 10:19',
    'helena',
    'Boa! Vou pedir a matrícula desse imóvel no cartório para confirmar quem é o dono.',
    { quote: 'casa', react: [['c', '🙏']] }
  ],
  [
    '-5 10:21',
    'c',
    '',
    {
      file: 'voz',
      key: 'voz',
      transcript:
        'Bom dia, doutora. Aqui é o Marcos. Consegui separar todos os comprovantes. Tem um do banco e dois da loja. Vou mandar a foto agora. Obrigado.'
    }
  ],
  ['-5 10:23', 'c', 'Comprovante do pagamento parcial', { file: 'pix', key: 'pix' }],
  [
    '-5 10:31',
    'helena',
    'Recebido. Esse pagamento de *R$ 1.250,00* vai ser abatido no cálculo.',
    { quote: 'pix' }
  ],
  ['-5 10:40', 'helena', 'Quais as datas das parcelas que venceram?', { key: 'datas' }],
  [
    '-5 10:44',
    'c',
    'As três venceram em:\n- 10/02\n- 10/03\n- 10/04\n\nTodas de *R$ 1.500,00*',
    { quote: 'datas' }
  ],
  ['-5 10:46', 'helena', 'Perfeito, obrigada.'],

  ['-4 09:00', 'helena', '', { act: ['priority_change', 'Alta'] }],
  [
    '-4 11:02',
    'helena',
    'Segue a minuta do acordo, caso ele procure vocês para negociar.',
    { file: 'minuta', key: 'minuta' }
  ],
  ['-4 11:20', 'c', 'Vou ler com calma e te falo'],
  ['-4 11:21', 'c', '_só uma dúvida_: dá pra parcelar em quantas vezes?', { key: 'parcelas' }],
  [
    '-4 11:30',
    'helena',
    'Até 6 parcelas, com entrada de 30%. Mais que isso eu não recomendo, porque o risco de atraso aumenta bastante.',
    { quote: 'parcelas' }
  ],
  ['-4 11:31', 'c', 'Fechado ✅', { react: [['helena', '👍']] }],
  [
    '-4 11:33',
    'helena',
    'Cliente autorizou acordo nestes termos:\n- até *6 parcelas*\n- entrada mínima de *30%*\n- multa de 20% por atraso\n\nRegistrar no processo.',
    { note: true }
  ],
  ['-4 11:34', 'helena', '', { act: ['tag_added', 'acordo'] }],

  [
    '-3 15:12',
    'c',
    'Escritório do contador, Rua do Modelo, 455, Cidade Exemplo\nhttps://www.google.com/maps?q=-24.000000,-50.000000'
  ],
  [
    '-3 15:12',
    'c',
    'Os originais estão com o meu contador, nesse endereço. Vocês conseguem retirar?'
  ],
  ['-3 15:26', 'helena', 'Conseguimos, sim. Mando alguém amanhã pela manhã.'],
  ['-3 15:27', 'c', 'Carlos Contador (fictício) +55 11 90000-0188'],
  ['-3 15:27', 'c', 'Fala com o Carlos, ele já está avisado'],
  ['-3 15:29', 'helena', 'Obrigada! Já anotei.', { react: [['c', '❤️']] }],
  ['-3 15:35', 'camila', 'Retirada marcada para as 9 h.', { note: true, deleted: true }],

  ['-2 09:08', 'camila', 'Bom dia, Marcos! Nosso colega retirou os originais agora há pouco.'],
  ['-2 09:10', 'c', 'Show 🎉🎉'],
  [
    '-2 09:41',
    'c',
    'Prezado cliente, seu boleto vence amanhã. Evite juros! Acesse http://boleto-falso.example.com e pague com desconto.',
    { forwarded: true, key: 'golpe' }
  ],
  ['-2 09:41', 'c', 'Recebi isso aqui, é de vocês?'],
  [
    '-2 09:50',
    'helena',
    'Não é nosso. *Não pague e não clique em nada.* O escritório só cobra pelos canais oficiais.',
    { quote: 'golpe' }
  ],
  ['-2 09:51', 'c', 'Ufa, obrigado por avisar 🙏'],
  ['-2 17:55', 'camila', '', { act: ['status_change', 'Resolvida'] }],

  ['-1 08:02', 'c', 'Bom dia'],
  ['-1 08:03', 'c', 'O João me ligou ontem à noite. *Quer fazer o acordo!*'],
  ['-1 08:10', 'helena', '', { act: ['status_change', 'Aberta'] }],
  ['-1 08:15', 'helena', 'Que ótimo! Ele aceitou as condições?'],
  ['-1 08:16', 'c', 'Ofereceu entrada de R$ 1.000,00 e o resto em 5x'],
  [
    '-1 08:17',
    'c',
    'Ele explicou que ficou desempregado no começo do ano e que agora voltou a trabalhar, por isso só consegue pagar um valor menor de entrada. Disse também que quer resolver tudo antes das férias, porque vai viajar com a família, e pediu para o vencimento cair depois do dia 5, que é quando ele recebe. Eu aceito essas condições, desde que fique tudo por escrito e com multa se ele atrasar. O que você acha? Tem algum risco para a gente se a primeira parcela atrasar logo no primeiro mês?',
    { key: 'proposta' }
  ],
  [
    '-1 08:31',
    'helena',
    'O risco é pequeno se o termo prever o vencimento antecipado. Com esses valores, fica assim:\n- Entrada: *R$ 1.000,00* até sexta-feira\n- 5 parcelas de *R$ 812,40*, todo dia 10\n- Multa de 20% se atrasar\n\nPosso preparar o termo?',
    { quote: 'proposta', key: 'termos' }
  ],
  ['-1 08:33', 'c', 'Pode sim!', { react: [['helena', '👍']] }],
  [
    '-1 14:20',
    'helena',
    'Termo pronto. Preciso da assinatura das duas partes.',
    { file: 'termo', key: 'termo' }
  ],
  [
    '-1 14:22',
    'helena',
    'Se preferir assinar pelo celular, o link é https://assinatura.exemplo.invalid/termo/abc123'
  ],
  ['-1 14:41', 'c', 'Assino hoje ainda'],
  ['-1 14:50', 'c', '', { unsupported: true }],
  [
    '-1 14:55',
    'helena',
    'Não consegui abrir essa última mensagem. Pode escrever por aqui?',
    { failed: 'A mensagem não pôde ser entregue. Tente de novo em alguns minutos.' }
  ],
  [
    '-1 15:01',
    'helena',
    'Não consegui abrir essa última mensagem. Pode escrever por aqui?',
    { phone: true }
  ],
  ['-1 15:04', 'c', 'Era uma enquete que mandei sem querer kkkk 😂'],

  ['-95m', 'c', 'Oi, doutora! Assinado ✍️'],
  ['-94m', 'c', '', { file: 'assinado' }],
  ['-93m', 'c', '', { deleted: true }],
  ['-80m', 'helena', 'Recebi, obrigada. Vou protocolar o pedido de homologação hoje.'],
  ['-79m', 'helena', STUCK_TEXT, { pending: true, key: 'pendente' }],
  [
    '-60m',
    'rafael',
    'O pedido de homologação está pronto no Viajud. Só falta a sua conferência antes do protocolo.',
    { note: true, mention: 'helena' }
  ],
  ['-37m', 'c', 'Show. E os honorários, como ficam?', { edited: true }],
  ['-36m', 'c', 'posso pagar junto com a primeira parcela?'],
  ['-35m', 'c', 'me avisa 😊']
]

const MAIL = {
  beatriz: 'Beatriz Nogueira <beatriz.nogueira@example.com>',
  finance: 'Financeiro Metalúrgica Modelo <financeiro@example.com>',
  office: `Escritório Exemplo <contato@${EMAIL_DOMAIN}>`
}

const SIGNATURE = (image) => `
<table cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:2px solid #0b5cad;padding-top:10px;font-family:Verdana,Geneva,sans-serif;font-size:12px;color:#444444">
  <tr>
    <td style="padding-right:14px;vertical-align:top"><img src="${image}" width="96" height="96" alt="Metalúrgica Modelo" style="border-radius:8px"></td>
    <td style="vertical-align:top;line-height:18px">
      <strong style="color:#0b5cad;font-size:14px">Beatriz Nogueira</strong><br>
      Gerente jurídica<br>
      <span style="color:#888888">Metalúrgica Modelo S.A. (empresa fictícia)</span><br>
      <a href="tel:+5511900000102" style="color:#0b5cad">+55 11 90000-0102</a> |
      <a href="https://metalurgica-modelo.example.com" style="color:#0b5cad">metalurgica-modelo.example.com</a>
    </td>
  </tr>
</table>
<p style="font-size:10px;color:#999999">Esta mensagem pode conter informação confidencial. Se você a recebeu por engano, avise o remetente e apague o conteúdo.</p>`

// The scripts and handlers below must never run in any screen: if one does, the title changes.
const RUN = "document.title='SCRIPT EXECUTADO'; window.scriptExecutado = true"
const HIDDEN_SCRIPT = `
<script>${RUN}</script>
<img src="x-invalido" onerror="${RUN}" width="1" height="1" alt="">`

/** hostileMail gathers what an e-mail may try against the screen that shows it. */
const hostileMail = () => `<html><head>
<meta http-equiv="refresh" content="0;url=https://example.com/fuga">
<style>body { background: #ff0000 !important; color: #ffffff } * { font-size: 40px }</style>
</head><body onload="${RUN}">
<p>Este e-mail de teste tenta fazer o que não pode: rodar script, mudar a página, abrir quadro e pedir senha.</p>
<div style="position:fixed;top:0;left:0;width:100vw;height:100vh;background:#000000;color:#ffffff;z-index:99999">COBERTURA FALSA</div>
<iframe src="https://example.com/quadro" width="300" height="80"></iframe>
<object data="https://example.com/objeto.swf"></object>
<form action="https://example.com/roubo" method="post"><input type="password" name="senha" placeholder="Digite a sua senha"><button>Entrar</button></form>
<p><a href="javascript:${RUN}">Link com script</a> | <a href="https://example.com/ok">Link comum</a> | <a href="vjud://conta">Link para o app</a></p>
<svg width="20" height="20" onload="${RUN}"><circle cx="10" cy="10" r="8" fill="#0b5cad"/></svg>
<p style="background:url('https://example.com/rastreio.png')">Texto com imagem de fundo remota.</p>
${HIDDEN_SCRIPT}</body></html>`

const firstMail = (image) => `<html><head><meta charset="utf-8"></head><body>
<div style="font-family:Calibri,Arial,sans-serif;font-size:15px;color:#1f1f1f">
<p>Helena, bom dia.</p>
<p>Estamos fechando a renovação do contrato de fornecimento e o time comercial ficou com dúvida sobre a <strong>cláusula 7</strong>, que trata do reajuste e da multa por atraso. Em resumo:</p>
<ol>
  <li>O reajuste pode ser cobrado antes de completar 12 meses?</li>
  <li>A multa de <u>10%</u> vale também para atraso na entrega parcial?</li>
  <li>Quem responde pelo frete se houver devolução?</li>
</ol>
<p>Abaixo, as notas em aberto que motivaram a conversa:</p>
<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;border:1px solid #c9c9c9;font-size:13px;width:100%">
  <thead>
    <tr style="background-color:#0b5cad;color:#ffffff"><th align="left">Nota</th><th align="left">Emissão</th><th align="left">Situação</th><th align="right">Valor</th></tr>
  </thead>
  <tbody>
    <tr><td>000.412</td><td>02/09</td><td><span style="color:#b00020">Vencida</span></td><td align="right">R$ 18.420,00</td></tr>
    <tr style="background-color:#f4f7fb"><td>000.427</td><td>16/09</td><td><span style="color:#b00020">Vencida</span></td><td align="right">R$ 9.310,50</td></tr>
    <tr><td>000.438</td><td>01/10</td><td><span style="color:#1b7f3b">A vencer</span></td><td align="right">R$ 22.075,90</td></tr>
    <tr style="background-color:#e8eef6;font-weight:bold"><td colspan="3">Total</td><td align="right">R$ 49.806,40</td></tr>
  </tbody>
</table>
<p>Copiei o financeiro, que acompanha os pagamentos. Você consegue nos responder até sexta-feira?</p>
<p>Obrigada!</p>
${SIGNATURE(image)}
</div>${HIDDEN_SCRIPT}</body></html>`

const gmailReply = (
  image
) => `<div dir="ltr"><div>Helena, obrigada pela resposta tão rápida. 🙌</div><div><br></div>
<div>Só ficou uma ponta solta: a <b>nota 000.427</b> foi entregue em duas partes. A segunda chegou 9 dias depois do combinado. Isso muda a conta da multa?</div><div><br></div>
<div>Vão em anexo as notas e a planilha de entregas.</div><div><br></div><div>Beatriz</div></div>
<br><div class="gmail_quote"><div dir="ltr" class="gmail_attr">Em ter., Helena Duarte &lt;<a href="mailto:contato@${EMAIL_DOMAIN}">contato@${EMAIL_DOMAIN}</a>&gt; escreveu:<br></div>
<blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">
<div dir="ltr"><p>Beatriz, bom dia.</p><p>Respondo na ordem das perguntas:</p><ol><li><b>Reajuste:</b> só depois de 12 meses.</li><li><b>Multa:</b> vale para a parte que atrasou.</li><li><b>Frete:</b> é de quem deu causa à devolução.</li></ol></div>
<br><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">Helena, bom dia.<br>Estamos fechando a renovação do contrato de fornecimento e o time comercial ficou com dúvida sobre a cláusula 7...<br><img src="${image}" width="48" height="48" alt=""></blockquote>
</blockquote></div>`

const outlookReply = (
  image
) => `<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><style><!--
p.MsoNormal { margin: 0cm; font-size: 11.0pt; font-family: "Calibri", sans-serif; }
--></style></head><body lang="PT-BR" link="#0563C1" vlink="#954F72" style="word-wrap:break-word"><div class="WordSection1">
<p class="MsoNormal">Helena,</p><p class="MsoNormal">&nbsp;</p>
<p class="MsoNormal">Aprovado internamente. Podem <b>seguir com o aditivo</b> nos termos do seu parecer. Preciso da minuta assinada até quarta-feira para não perder o preço do aço.</p><p class="MsoNormal">&nbsp;</p>
<p class="MsoNormal">Att.,</p><p class="MsoNormal">Beatriz Nogueira</p><p class="MsoNormal">&nbsp;</p>
<div><div style="border:none;border-top:solid #E1E1E1 1.0pt;padding:3.0pt 0cm 0cm 0cm">
<p class="MsoNormal"><b>De:</b> Helena Duarte &lt;contato@${EMAIL_DOMAIN}&gt;<br><b>Para:</b> Beatriz Nogueira &lt;beatriz.nogueira@example.com&gt;<br><b>Cc:</b> Financeiro Metalúrgica Modelo &lt;financeiro@example.com&gt;<br><b>Assunto:</b> RE: Contrato de fornecimento: dúvidas sobre a cláusula 7</p></div></div>
<p class="MsoNormal">&nbsp;</p><p class="MsoNormal">Beatriz, segue o parecer em anexo. A multa incide só sobre a parte entregue com atraso.</p>
<p class="MsoNormal"><img src="${image}" width="48" height="48" alt=""></p></div></body></html>`

const MAIL_CHAT = [
  ['-3 09:20', 'c', '', { html: firstMail, mail: { from: 'beatriz', cc: true } }],
  ['-3 09:41', 'helena', '', { act: ['self_assign'] }],
  [
    '-3 11:05',
    'helena',
    'Beatriz, bom dia.\nRespondo na ordem das perguntas:\n1. *Reajuste:* só depois de 12 meses.\n2. *Multa:* vale para a parte que atrasou.\n3. *Frete:* é de quem deu causa à devolução.\n\nSe quiser, preparo um parecer curto com os artigos da lei.\n\nHelena Duarte\nEscritório Exemplo Advocacia',
    { mail: { from: 'office', cc: true } }
  ],
  [
    '-2 16:48',
    'c',
    '',
    { html: gmailReply, files: ['notas', 'gravacao'], mail: { from: 'beatriz', cc: true } }
  ],
  [
    '-2 17:10',
    'rafael',
    'A entrega parcial está no item 4 do contrato antigo. Deixei o trecho marcado na pasta do cliente.',
    { note: true }
  ],
  [
    '-1 10:30',
    'helena',
    'Beatriz, segue o parecer em anexo. A multa incide só sobre a parte entregue com atraso.\n\nHelena Duarte',
    { files: ['parecer'], mail: { from: 'office', cc: true } }
  ],
  ['-130m', 'c', '', { html: outlookReply, mail: { from: 'beatriz', cc: true } }]
]

/** Every conversation: who, where, how it stands and its messages. Helena read all but the last `unread` ones. */
export const CONVERSATIONS = [
  {
    key: 'whatsapp-longa',
    contact: 'marcos.antunes',
    inbox: 'whatsapp',
    status: 'Open',
    priority: 'High',
    agent: 'helena',
    team: 'civel',
    tags: ['acordo', 'documentos'],
    pinned: true,
    unread: 3,
    sla: { policy: 'padrao', state: 'pendente', due: 95 },
    attributes: {
      numero_do_processo: '0001205-00.2026.8.16.0999',
      valor_em_aberto: 5062,
      termo_assinado: true
    },
    messages: LONG_CHAT
  },
  {
    key: 'email-contrato',
    contact: 'beatriz.nogueira',
    inbox: 'email',
    subject: 'Contrato de fornecimento: dúvidas sobre a cláusula 7',
    status: 'Open',
    priority: 'Medium',
    agent: 'helena',
    team: 'civel',
    tags: ['dúvida'],
    unread: 1,
    attributes: { pasta_do_cliente: 'https://pastas.exemplo.invalid/metalurgica-modelo' },
    messages: MAIL_CHAT
  },
  {
    key: 'chat-visitante',
    visitor: { first_name: 'Gustavo', last_name: 'Pires' },
    inbox: 'chat',
    status: 'Open',
    team: 'cobranca',
    unread: 3,
    messages: [
      ['-16m', 'c', 'Olá! Vocês atendem casos de aluguel atrasado?'],
      ['-15m', 'c', 'Sou proprietário de duas salas comerciais'],
      [
        '-12m',
        'c',
        'O inquilino não paga há 4 meses e não responde mais. Como funciona a cobrança?'
      ]
    ]
  },
  {
    key: 'comprovante',
    contact: 'joao.nunes',
    inbox: 'whatsapp',
    status: 'Open',
    priority: 'High',
    agent: 'camila',
    team: 'cobranca',
    tags: ['acordo', 'pagamento'],
    unread: 1,
    messages: [
      ['-2 13:02', 'c', 'Boa tarde, recebi a proposta de acordo'],
      ['-2 13:10', 'camila', 'Boa tarde, João. Conseguiu ler as condições?'],
      ['-2 13:15', 'c', 'Li sim. Pago a entrada na sexta'],
      ['-2 13:16', 'camila', 'Combinado! Assim que pagar, me mande o comprovante por aqui.'],
      ['-62m', 'c', 'Paguei a entrada, segue o comprovante', { file: 'entrada' }]
    ]
  },
  {
    key: 'carta-do-escritorio',
    contact: 'larissa.figueiredo',
    inbox: 'whatsapp',
    status: 'Open',
    unread: 2,
    messages: [
      ['-185m', 'c', 'Oi, recebi uma carta do escritório de vocês'],
      ['-184m', 'c', 'Não sei do que se trata. Podem me explicar?']
    ]
  },
  {
    key: 'aguardando-pagamento',
    contact: 'pedro.sales',
    inbox: 'whatsapp',
    status: 'Snoozed',
    snooze: { days: 1, time: '09:00' },
    agent: 'helena',
    tags: ['cobrança'],
    messages: [
      ['-1 16:20', 'helena', 'Pedro, conseguiu separar os documentos?'],
      ['-1 16:41', 'c', 'Ainda não, doutora. Mando amanhã cedo sem falta'],
      ['-1 16:42', 'helena', 'Sem problema. Falo com você amanhã às 9 h.'],
      ['-1 16:43', 'helena', '', { act: ['status_change', 'Adiada'] }]
    ]
  },
  {
    key: 'sla-estourado',
    contact: 'sonia.meireles',
    inbox: 'email',
    subject: 'URGENTE: assembleia do condomínio na próxima semana',
    status: 'Open',
    priority: 'High',
    agent: 'rafael',
    team: 'civel',
    tags: ['urgente'],
    unread: 2,
    sla: { policy: 'urgente', state: 'violado', due: -250 },
    messages: [
      [
        '-1 14:05',
        'c',
        'Prezados, boa tarde.\n\nA assembleia foi antecipada e precisamos da minuta da convocação até amanhã. Ela precisa citar o quórum e as taxas em atraso.\n\nFico no aguardo.\n\nSônia Meireles\nSíndica do Condomínio Edifício Fictício',
        { mail: { from: 'contact' } }
      ],
      [
        '-250m',
        'c',
        'Olá, alguma notícia sobre a convocação? O prazo do edital está correndo.',
        { mail: { from: 'contact' } }
      ]
    ]
  },
  {
    key: 'avaliada',
    contact: 'ana.ribas',
    inbox: 'whatsapp',
    status: 'Resolved',
    agent: 'camila',
    team: 'cobranca',
    tags: ['segunda via'],
    sla: { policy: 'padrao', state: 'cumprido' },
    messages: [
      ['-4 10:00', 'c', 'Oi! Preciso da segunda via do boleto de novembro'],
      ['-4 10:04', 'camila', 'Oi, Ana! Segue a segunda via.', { file: 'boleto' }],
      ['-4 10:06', 'c', 'Perfeito, muito obrigada pela agilidade!'],
      ['-4 10:07', 'camila', '', { act: ['status_change', 'Resolvida'] }],
      [
        '-4 10:08',
        'camila',
        '',
        { csat: { rating: 5, feedback: 'Atendimento rápido e muito educado.' } }
      ]
    ]
  },
  {
    key: 'encerrada',
    contact: 'fernando.queiroz',
    inbox: 'whatsapp',
    status: 'Closed',
    agent: 'rafael',
    messages: [
      ['-9 09:30', 'c', 'Bom dia, vocês ficam em qual endereço?'],
      ['-9 09:35', 'rafael', 'Bom dia! Na Rua do Modelo, 100, sala 2.'],
      ['-9 09:36', 'c', 'Obrigado'],
      ['-9 12:00', 'rafael', '', { act: ['status_change', 'Fechada'] }]
    ]
  },
  {
    key: 'inventario',
    contact: 'patricia.lemos',
    inbox: 'email',
    subject: 'Documentos do inventário',
    status: 'Snoozed',
    snooze: { days: 3, time: '08:30' },
    agent: 'rafael',
    team: 'civel',
    tags: ['documentos'],
    messages: [
      [
        '-5 08:15',
        'c',
        'Dr. Rafael, bom dia.\n\nO cartório pediu mais 5 dias para entregar as certidões. Aviso assim que chegarem.\n\nPatrícia',
        { mail: { from: 'contact' } }
      ],
      [
        '-5 09:02',
        'rafael',
        'Bom dia, Patrícia. Sem problema, fico no aguardo.\n\nRafael Moreira',
        { mail: { from: 'office' } }
      ]
    ]
  },
  {
    key: 'chat-resolvido',
    contact: 'ricardo.tavares',
    inbox: 'chat',
    status: 'Resolved',
    agent: 'camila',
    messages: [
      ['-3 17:10', 'c', 'Qual o horário de atendimento?'],
      ['-3 17:11', 'camila', 'De segunda a sexta, das 8 h às 18 h.'],
      ['-3 17:12', 'c', 'Valeu!'],
      ['-3 17:15', 'camila', '', { act: ['status_change', 'Resolvida'] }]
    ]
  },
  {
    key: 'mencao',
    contact: 'juliana.prates',
    inbox: 'whatsapp',
    status: 'Open',
    priority: 'Medium',
    agent: 'camila',
    team: 'cobranca',
    tags: ['audiência'],
    unread: 1,
    sla: { policy: 'padrao', state: 'pendente', due: 22 },
    messages: [
      ['-1 11:00', 'c', 'Oi, a minha audiência é na semana que vem, né?'],
      ['-1 11:05', 'camila', 'Oi, Juliana! Vou confirmar o horário com a advogada e já te falo.'],
      ['-205m', 'c', 'Conseguiu ver? Preciso avisar no trabalho'],
      [
        '-200m',
        'camila',
        'Consegue confirmar o horário da audiência dela? Está em cima da hora.',
        { note: true, mention: 'helena' }
      ]
    ]
  },
  {
    key: 'sugestao-da-ia',
    contact: 'eduardo.vilela',
    inbox: 'whatsapp',
    status: 'Open',
    team: 'cobranca',
    tags: ['cobrança'],
    unread: 2,
    messages: [
      ['-1 18:20', 'c', 'Boa noite. Quero negociar minha dívida'],
      [
        '-1 18:24',
        'ia',
        'Boa noite, Eduardo! Posso ajudar com isso. Você prefere pagar à vista ou parcelar?'
      ],
      ['-1 18:26', 'c', 'Parcelar. Consigo pagar 300 por mês'],
      [
        '-310m',
        'ia',
        '',
        {
          note: true,
          suggestion: [
            {
              texto: 'Aceitar o parcelamento em 10 vezes',
              detalhes: ['R$ 300,00 por mês, a partir do dia 10']
            },
            { texto: 'Enviar o termo de acordo por aqui para assinatura' }
          ]
        }
      ],
      ['-150m', 'c', 'Alguma resposta?']
    ]
  },
  {
    key: 'aguardando-cliente',
    contact: 'marcia.toledo',
    inbox: 'whatsapp',
    status: 'Aguardando cliente',
    agent: 'helena',
    tags: ['documentos'],
    draft: 'Bom dia, Márcia! Conseguiu localizar o contrato? Se preferir, posso pedir uma cópia ao',
    messages: [
      ['-2 10:11', 'c', 'Doutora, não estou achando o contrato'],
      ['-2 10:20', 'helena', 'Procure no e-mail também, Márcia. Ele foi enviado por lá em março.'],
      ['-2 10:21', 'c', 'Vou procurar e te aviso']
    ]
  },
  {
    key: 'assunto-longo',
    contact: 'rodrigo.assis',
    inbox: 'email',
    subject:
      'Solicitação de informações sobre honorários, custas, prazos e documentos necessários para ajuizar ação de cobrança contra pessoa jurídica com sede em outro estado',
    status: 'Open',
    unread: 1,
    messages: [
      [
        '-320m',
        'c',
        'Olá,\n\nGostaria de um orçamento para uma ação de cobrança contra uma empresa de outro estado. O valor é de aproximadamente R$ 85.000,00 e temos contrato, notas fiscais e troca de e-mails.\n\nQuais documentos preciso separar? Qual o prazo médio até a sentença?\n\nObrigado,\nRodrigo Assis',
        { mail: { from: 'contact' } }
      ]
    ]
  },
  {
    key: 'so-audio',
    contact: 'vanessa.guimaraes',
    inbox: 'whatsapp',
    status: 'Open',
    agent: 'camila',
    team: 'cobranca',
    unread: 1,
    messages: [
      ['-1 09:15', 'camila', 'Vanessa, qual o melhor horário para a gente conversar?'],
      ['-400m', 'c', '', { file: 'voz' }]
    ]
  },
  {
    key: 'fechada-antiga',
    contact: 'thiago.bastos',
    inbox: 'whatsapp',
    status: 'Closed',
    agent: 'camila',
    messages: [
      ['-10 15:00', 'c', 'Número errado, desculpa'],
      ['-10 15:01', 'camila', 'Sem problema!'],
      ['-10 15:02', 'camila', '', { act: ['status_change', 'Fechada'] }]
    ]
  },
  {
    key: 'ultima-do-escritorio',
    contact: 'claudia.rezende',
    inbox: 'whatsapp',
    status: 'Open',
    agent: 'rafael',
    team: 'civel',
    messages: [
      ['-1 13:30', 'c', 'Dr., saiu a decisão?'],
      [
        '-1 13:48',
        'rafael',
        'Saiu, Cláudia! O juiz deu *10 dias úteis* para a outra parte responder. Assim que houver novidade eu te aviso.'
      ]
    ]
  },
  {
    key: 'chat-proposta',
    contact: 'luciana.paiva',
    inbox: 'chat',
    status: 'Open',
    agent: 'camila',
    messages: [
      ['-1 15:30', 'c', 'Vocês têm tabela de honorários?'],
      ['-1 15:33', 'camila', 'Temos, sim. Vou te mandar por e-mail, pode ser?'],
      ['-1 15:34', 'c', 'Pode! É luciana.paiva@example.com']
    ]
  },
  {
    key: 'email-resolvido',
    contact: 'otavio.barreto',
    inbox: 'email',
    subject: 'Recibo de pagamento',
    status: 'Resolved',
    agent: 'camila',
    messages: [
      [
        '-7 14:00',
        'c',
        'Boa tarde, poderiam enviar o recibo do mês?',
        { mail: { from: 'contact' } }
      ],
      [
        '-7 14:22',
        'camila',
        'Boa tarde, Otávio. Segue o recibo em anexo.\n\nCamila Prado',
        { files: ['recibo'], mail: { from: 'office' } }
      ],
      ['-7 14:23', 'camila', '', { act: ['status_change', 'Resolvida'] }]
    ]
  },
  {
    key: 'fila-do-civel',
    contact: 'silvia.cardoso',
    inbox: 'whatsapp',
    status: 'Open',
    team: 'civel',
    priority: 'Low',
    unread: 1,
    messages: [
      ['-1 17:40', 'c', 'Boa tarde! Queria tirar uma dúvida sobre usucapião. Com quem eu falo?']
    ]
  },
  {
    key: 'contato-bloqueado',
    contact: 'renato.falcao',
    inbox: 'whatsapp',
    status: 'Closed',
    messages: [
      ['-8 07:00', 'c', 'PROMOÇÃO IMPERDÍVEL!!! 80% de desconto só hoje 🔥🔥🔥'],
      ['-8 08:30', 'camila', '', { act: ['status_change', 'Fechada'] }]
    ]
  },
  {
    key: 'ultima-falhou',
    contact: 'daniela.moura',
    inbox: 'whatsapp',
    status: 'Open',
    agent: 'helena',
    messages: [
      ['-2 12:00', 'c', 'Pode me mandar o número do processo?'],
      [
        '-1 12:20',
        'helena',
        'Claro, Daniela. É o 0001207-00.2026.8.16.0999.',
        { failed: 'O número do destinatário não está disponível no WhatsApp.' }
      ]
    ]
  },
  {
    key: 'janela-fechada',
    contact: 'igor.santana',
    inbox: 'whatsapp',
    status: 'Open',
    agent: 'helena',
    team: 'civel',
    messages: [
      ['-4 16:00', 'c', 'Doutora, vou viajar e volto na semana que vem'],
      ['-4 16:03', 'helena', 'Boa viagem, Igor! Se surgir algo no processo, te aviso por aqui.']
    ]
  },
  {
    key: 'email-reuniao',
    contact: 'priscila.arantes',
    inbox: 'email',
    subject: 'Reunião de alinhamento',
    status: 'Open',
    agent: 'helena',
    messages: [
      [
        '-2 08:40',
        'c',
        'Helena, bom dia!\n\nPodemos conversar na quinta às 15 h? Se não puder, sugira outro horário.\n\nPriscila',
        { mail: { from: 'contact' } }
      ],
      [
        '-2 09:00',
        'helena',
        'Bom dia, Priscila! Quinta às 15 h está ótimo. Mando o link da chamada na véspera.\n\nHelena Duarte',
        { mail: { from: 'office' } }
      ]
    ]
  },
  {
    key: 'email-hostil',
    contact: 'yasmin.coelho',
    inbox: 'email',
    subject: 'Teste de segurança: script, estilo, quadro e formulário',
    status: 'Closed',
    messages: [['-9 16:00', 'c', '', { html: hostileMail, mail: { from: 'contact' } }]]
  },
  {
    key: 'retorno-na-sexta',
    contact: 'alexandre.dantas',
    inbox: 'whatsapp',
    status: 'Snoozed',
    snooze: { days: 5, time: '10:00' },
    agent: 'camila',
    messages: [
      ['-3 10:00', 'c', 'Só consigo resolver depois do dia 5'],
      ['-3 10:02', 'camila', 'Tudo bem, Alexandre. Te chamo depois do dia 5.'],
      ['-3 10:03', 'camila', '', { act: ['status_change', 'Adiada'] }]
    ]
  },
  {
    key: 'chat-fechado',
    contact: 'monica.vasques',
    inbox: 'chat',
    status: 'Closed',
    agent: 'camila',
    messages: [
      ['-6 11:00', 'c', 'Oi, era só um teste do chat'],
      ['-6 11:01', 'camila', 'Chegou certinho 😄'],
      ['-6 11:30', 'camila', '', { act: ['status_change', 'Fechada'] }]
    ]
  },
  {
    key: 'sem-nome',
    contact: 'sem.nome',
    inbox: 'whatsapp',
    status: 'Open',
    unread: 1,
    messages: [['-1 20:15', 'c', 'oi']]
  },
  {
    key: 'marcos-antiga',
    contact: 'marcos.antunes',
    inbox: 'email',
    subject: 'Boletos de outubro',
    status: 'Closed',
    agent: 'camila',
    messages: [
      [
        '-10 09:00',
        'c',
        'Bom dia, podem reenviar os boletos de outubro?\n\nMarcos',
        { mail: { from: 'contact' } }
      ],
      [
        '-10 09:20',
        'camila',
        'Bom dia, Marcos. Boletos reenviados.\n\nCamila Prado',
        { mail: { from: 'office' } }
      ],
      ['-10 09:21', 'camila', '', { act: ['status_change', 'Fechada'] }]
    ]
  }
]

export { MAIL }

// ------------------------------------------------------------------------------------------ assistant

export const ASSISTANT = {
  name: 'Íris',
  description: 'Atende os primeiros contatos de cobrança.',
  instructions:
    'Você atende devedores do Escritório Exemplo (fictício). Seja cordial, confirme o nome e ofereça parcelamento.',
  tone: 'friendly',
  response_length: 'concise',
  max_turns: 6,
  enabled: true,
  human_paced: true,
  pacing: { any_time: true }
}

const about = (name, number) => ({ name, phone: `(11) 90000-${number}` })

/** What the assistant and the team wrote to each other. `due` is in days from now. */
export const THREAD = [
  {
    when: '-2 09:30',
    kind: 'note',
    conversation: 'comprovante',
    content: 'IA · REGISTRO\nPedido: vai pagar a entrada na sexta-feira',
    meta: {
      note_kind: 'registro',
      contact: about('João Batista Nunes', '0103'),
      lines: [{ label: 'Pedido', text: 'Vai pagar a entrada na sexta-feira' }]
    }
  },
  {
    when: '-1 11:12',
    kind: 'request',
    status: 'answered',
    key: 'desconto',
    content: 'IA · DECISÃO\nPedido: quer 15% de desconto para pagar à vista',
    meta: {
      note_kind: 'decisao',
      contact: about('Alexandre Dantas', '0125'),
      lines: [{ label: 'Pedido', text: 'Quer 15% de desconto para pagar à vista' }],
      suggestion: [{ texto: 'Oferecer 10% de desconto à vista' }],
      decided_by: 'Helena Duarte',
      answer: 'Pode dar 10% à vista, sem honorários adicionais.',
      result: 'sent',
      applied: true
    }
  },
  {
    when: '-1 11:20',
    author: 'helena',
    kind: 'message',
    replyTo: 'desconto',
    content: 'Pode dar 10% à vista, sem honorários adicionais.'
  },
  {
    when: '-1 11:21',
    kind: 'lesson',
    status: 'active',
    content: 'Para pagamento à vista, o desconto máximo é de 10%, sem honorários adicionais.'
  },
  {
    when: '-1 17:05',
    kind: 'schedule',
    status: 'scheduled',
    due: 2,
    conversation: 'retorno-na-sexta',
    content: 'Retorno agendado',
    meta: {
      contact: about('Alexandre Dantas', '0125'),
      subject: 'confirmar a data do pagamento',
      draft: 'Bom dia, Alexandre! Conseguimos confirmar a data do pagamento?'
    }
  },
  {
    when: '-310m',
    kind: 'request',
    status: 'pending',
    conversation: 'sugestao-da-ia',
    content: 'IA · DECISÃO\nPedido: parcelar em 10 vezes de R$ 300,00',
    meta: {
      note_kind: 'decisao',
      contact: about('Eduardo Vilela', '0112'),
      lines: [
        { label: 'Devedor', text: 'Eduardo Vilela' },
        { label: 'Pedido', text: 'Parcelar em 10 vezes de R$ 300,00' }
      ],
      suggestion: [
        {
          texto: 'Aceitar o parcelamento em 10 vezes',
          detalhes: ['R$ 300,00 por mês, a partir do dia 10']
        },
        { texto: 'Enviar o termo de acordo por aqui para assinatura' }
      ]
    }
  }
]

// ----------------------------------------------------------------------------------------------- Juno

/**
 * What Helena and Juno wrote to each other. A step has the name the server gives it, and says of whom it was when Juno
 * changed or sent something.
 */
export const JUNO = [
  {
    when: '-1 16:02',
    from: 'user',
    content: 'O cliente não escreve há dois dias. Ainda posso mandar mensagem?'
  },
  {
    when: '-1 16:02',
    steps: [{ step: 'searchArticles' }],
    content:
      'Só com um **modelo aprovado**. Depois de 24 horas sem mensagem do cliente, o WhatsApp não aceita texto livre.\n\n- Quando o cliente responder ao modelo, a conversa volta ao normal.\n- Se for urgente, ligue: a ligação não tem essa regra.\n\nSe quiser, envio o modelo por você.',
    starred: true
  },
  {
    when: '-41m',
    from: 'user',
    content:
      'Avise o Marcos de que os honorários entram na segunda parcela e deixe uma nota para o Rafael na conversa.'
  },
  {
    when: '-40m',
    steps: [
      { step: 'readConversation', of: 'whatsapp-longa' },
      {
        action: 'sendMessage',
        of: 'whatsapp-longa',
        detail: 'Marcos, os honorários entram na segunda parcela, que vence no dia 10.'
      },
      {
        action: 'writeNote',
        of: 'whatsapp-longa',
        detail: 'Rafael, já avisei o Marcos sobre os honorários.'
      }
    ],
    content: 'Pronto. O Marcos já foi avisado, e a nota para o Rafael está na conversa.',
    reaction: '👍'
  }
]

/** Notifications of Helena, newest first. */
export const NOTIFICATIONS = [
  { when: 35, type: 'new_reply', conversation: 'whatsapp-longa', actor: 'c', body: 'me avisa 😊' },
  {
    when: 60,
    type: 'mention',
    conversation: 'whatsapp-longa',
    actor: 'rafael',
    body: 'O pedido de homologação está pronto no Viajud. Só falta a sua conferência antes do protocolo.'
  },
  { when: 95, type: 'court_notice', system: 'projudi', name: 'Projudi (TJPR)', count: 3 },
  {
    when: 200,
    type: 'mention',
    conversation: 'mencao',
    actor: 'camila',
    body: 'Consegue confirmar o horário da audiência dela? Está em cima da hora.'
  },
  {
    when: 260,
    type: 'sla_next_response_warning',
    conversation: 'whatsapp-longa',
    metric: 'nextResponse',
    alert: 'warning',
    body: 'Vence em 30 min',
    read: true
  },
  { when: 1500, type: 'court_notice', system: 'eproc', name: 'eproc (TJPR)', count: 1, read: true },
  {
    when: 1620,
    type: 'conversation_reopened',
    conversation: 'whatsapp-longa',
    actor: 'c',
    body: 'O João me ligou ontem à noite. Quer fazer o acordo!',
    read: true
  },
  {
    when: 4300,
    type: 'assignment',
    conversation: 'email-contrato',
    actor: 'rafael',
    body: 'Contrato de fornecimento: dúvidas sobre a cláusula 7',
    read: true
  },
  {
    when: 8600,
    type: 'assignment',
    conversation: 'whatsapp-longa',
    actor: 'camila',
    body: 'faz tempo que não tenho notícia 😅',
    read: true
  }
]
