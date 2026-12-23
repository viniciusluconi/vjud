# App do Vjud para iPhone: plano

App nativo em React Native, com Expo e TypeScript, feito do zero nesta pasta. A referência de telas, regras e
visual é o app web deste repositório. Nesta etapa é só iOS; o Android vem depois.

- Como rodar e as convenções do código: [LEIA-ME.md](LEIA-ME.md)
- O que o servidor ganhou para o app: [docs/app-movel.md](../docs/app-movel.md)

## O que entra

| Área | No app |
|---|---|
| Viajud | Início, Intimações por tribunal, Processos, página do processo (Análise, Peça, Petições, Intimações e Autos), protocolo e renúncia no Projudi e no eproc, Cálculo e Aprendizado |
| Atendimento | Caixas de entrada, equipes, visualizações, busca, conversa com mensagens, anexos, notas privadas e respostas prontas, nova conversa, contatos |
| Conta | Notificações, perfil, disponibilidade, tema, aparelhos conectados, Face ID e sair |

Fica de fora: administração (`/admin`), relatórios e o que só existe para teclado (paleta de comandos e atalhos).

## Navegação

Cinco abas do próprio iOS. Quem não tem `viajud:read` vê só Conversas e Mais; quem não lê conversas não vê Conversas.

| Aba | O que abre | No web |
|---|---|---|
| Início | números do dia, prazos, erros e listas dos tribunais | `/viajud/inicio` |
| Intimações | a lista de um tribunal; os outros ficam no topo | `/viajud/intimacoes/:tribunal` |
| Processos | busca e lista de processos | `/viajud/processos` |
| Conversas | listas, equipes e visualizações | `/inboxes/…` |
| Mais | conta, contatos, cálculo, aprendizado, tema e sair | menu lateral e menu do usuário |

O processo, a conversa, o contato e os outros detalhes entram por cima das abas, com o gesto de voltar. Formulários
abrem em folha. Protocolo, renúncia e arquivos abrem em tela cheia e só fecham pelo botão.

O web mostra hoje uma lista única de conversas: as rotas de equipes e de visualizações levam a ela. O servidor
continua atendendo essas listas, e o app as oferece, como pedido.

## Decisões

1. **Nada de site dentro do app.** As telas são nativas. O único navegador embutido mostra o corpo de e-mails em
   HTML, sem scripts e sem acesso à sessão.
2. **Cores, medidas e ícones vêm do web.** `scripts/gerar-tema.js` lê o SCSS e o Tailwind; um teste acusa diferença.
   O lint recusa cor solta nas telas.
3. **Textos** vêm de `i18n/pt-BR.json`. O que só o app diz fica em `src/i18n/textos/`, e um teste impede repetição.
4. **Regras** são as do web, importadas direto por `src/shared/viajud.ts` e `src/shared/atendimento.ts`, que dão os
   tipos. Os testes delas rodam também aqui. Muda-se no web, nunca no app.
   - Viajud: situação, prazo, cálculo, protocolo e textos (`features/viajud/lib`).
   - Atendimento: remetente e destinatários de e-mail (`utils/email-sender.js` e `email-recipients.js`), conversa com a
     IA (`features/aiThread/aiThread.js`), cor de quem não tem foto (`shared-ui/utils/avatar.js`) e, de
     `features/conversation`, janela de 24 horas, aparelho bloqueado e modelos do WhatsApp, respostas prontas, busca na
     lista, anexos, entrega, transcrição, sugestão da IA, mídia compartilhada e gravação de voz.

   O que não dá para importar tem uma segunda versão no app, e o que mudar numa precisa mudar na outra:
   - o que a página do processo diz (aba que abre, avisos, datas e partes) está, no web, dentro do Vue: `CaseView.vue`,
     `CaseHeader.vue`, `CaseAlerts.vue`, `FilingHistory.vue` e `useNoticeRow.js`. No app está em
     `features/viajud/case/page.ts` e `notices/rows.ts`;
   - a formatação do WhatsApp (`features/conversation/message/whatsappFormat.js`) devolve HTML, e o app precisa dos
     pedaços de texto para desenhar. Um teste compara as duas;
   - o que se pode fazer com uma mensagem (`features/conversation/message/messageActions.js`) lê o HTML com o navegador.
5. **Servidor** é uma configuração: a pessoa escreve o endereço na primeira entrada. Só HTTPS.
6. **Sessão** própria do app, que dura 30 dias sem uso e pode ser encerrada em Mais › Aparelhos conectados. Num
   servidor ainda sem essas rotas, o app usa a sessão do web, de 9 horas.
7. **Credencial** no Keychain, só neste aparelho. A senha nunca é guardada. O Face ID é opcional e protege o próprio
   item do Keychain.
8. **Dados do servidor ficam só na memória.** O cache de rede do iOS é desligado. Os arquivos abertos, e os PDFs e áudios que aparecem numa
   conversa, ficam no cache do app enquanto ele está em uso e são apagados ao abrir de novo e ao sair. A exceção é o rascunho de uma conversa
   nova, que fica no aparelho, como no navegador, e também é apagado ao sair.
9. **Nada é repetido sozinho.** Uma leitura pode ser refeita; o que muda alguma coisa, nunca.

## Protocolo e renúncia

Não têm volta. As telas seguem `features/viajud/filing` do web passo a passo:

- a prévia vem do servidor e mostra tudo que será enviado; nada fica marcado de antemão;
- o envio só sai pelo último botão, depois da confirmação, e nenhum gesto o dispara nem fecha a tela;
- o pedido sai uma vez. Se a conexão cair depois disso, o app não repete: mostra a situação e leva à conferência. A situação só mostra o
  registro deste pedido, nunca o de uma tentativa anterior;
- no eproc, cada processo de um lote é um pedido. Se a tela fechar, o app sair da frente ou a sessão mudar, os que faltam não são enviados e
  esperam uma nova conferência;
- os testes usam só tribunais simulados e dados inventados (`testes/ficticio`).

## O que ficou diferente do web

Tudo o que está em "O que entra" foi feito. Isto não é igual:

| Onde | No app | Por quê |
|---|---|---|
| Conversa e e-mail novo | negrito, itálico e riscado aparecem como marcas (`*assim*`) enquanto se escreve; sublinhado, cor e tabela não se criam | o campo do iPhone guarda texto simples; o que é enviado sai formatado |
| E-mail | imagens vão como anexo, não no meio do texto | idem |
| Câmera | só fotos; vídeos vêm da biblioteca | o iPhone grava em MOV, que o WhatsApp não aceita, e o app não converte |
| Respostas prontas | não se criam nem se administram | fica na administração do web |
| Certificado e acesso ao tribunal | o app diz onde se cadastra | idem |
| Detalhes da conversa | a transcrição sai em texto, não em PDF | não há gerador de PDF no app |
| Foto e documento abertos | reagir, encaminhar e ir para a mensagem ficam no menu da mensagem, não no visualizador | o visualizador não conhece a mensagem |
| Nota de contato | campo simples, sem barra de formatação | idem conversa |
| Perfil | a foto vem da biblioteca, e o app diz sempre “foto”, nunca “avatar” | – |
| Senha nova | o link do e-mail abre a página do web no navegador | é a mesma página para todos |
| Ausência | o app não marca “ausente” depois de cinco minutos parado | fora da tela ele já encerra a conexão |
| Conversas | equipes, Minha caixa, Menções, Não atribuídas e visualizações | o web as esconde; o servidor atende, e o pedido as inclui |

O app faz a mais: Face ID, capa de privacidade, avisos no iPhone, aparelhos conectados, seleção de todos os processos
de um tribunal, busca de contatos junto com a das conversas e pergunta antes de apagar ou trocar o que foi escrito.

## Material reaproveitado e licença

O repositório é AGPL-3.0, do LibreDesk. O código do app foi escrito do zero. Isto veio de fora dele:

| O quê | De onde | Licença |
|---|---|---|
| Textos em português | `i18n/pt-BR.json` (LibreDesk e tradutores, mais os do Viajud) | AGPL-3.0 |
| Regras do Viajud | `frontend/apps/main/src/features/viajud/lib` (escritas neste repositório) | AGPL-3.0, com autoria do dono do repositório |
| Regras do atendimento | os arquivos da decisão 4. São do LibreDesk `email-recipients.js`, `email-sender.js`, `whatsappTemplate.js` e `messageDeliveryStatus.js`; os outros foram escritos neste repositório | AGPL-3.0 |
| Cores, medidas e curvas de animação | `frontend/shared-ui/assets/styles/main.scss` e `frontend/tailwind.config.cjs` | AGPL-3.0 |
| Fonte Inter | rsms/inter | SIL OFL 1.1 (`assets/fonts/Inter-OFL.txt`) |
| Ícones Material Symbols | Google, pelo pacote `@iconify-json/material-symbols` | Apache-2.0 |
| Marca do WhatsApp | `frontend/apps/main/src/components/icons/WhatsAppIcon.vue` | marca da Meta: usada só para dizer de que canal é a conversa |
| Códigos dos países | `internal/countries/countries.json` (LibreDesk), com os nomes em português do CLDR | AGPL-3.0 e Unicode-3.0 |
| Emojis e seus nomes em português | emojibase-data 18, com os nomes do CLDR | MIT e Unicode-3.0 |
| Bibliotecas de `package.json` | npm | MIT, Apache-2.0 e BSD |

**Antes de publicar na App Store.** Os termos da loja limitam cópia e uso de um jeito que a AGPL não permite impor
a terceiros, e por isso apps com código GPL de outras pessoas já foram retirados de lá. O TestFlight interno serve
para o escritório testar; para publicar, é preciso uma destas saídas:

1. autorização escrita dos autores do LibreDesk para distribuir na App Store o que é deles (textos, valores do tema e
   quatro arquivos de regras do atendimento); ou
2. trocar por textos, valores e regras próprios o que veio do LibreDesk, deixando no app só material do dono do
   repositório.

Nos dois casos: manter o código-fonte da versão publicada acessível, com link no app, e incluir os avisos da Inter e
dos Material Symbols. Vale confirmar com quem cuida de propriedade intelectual no escritório.
