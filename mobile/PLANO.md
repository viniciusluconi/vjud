# App do VJud para iPhone: plano

App nativo em React Native, com Expo e TypeScript, feito do zero nesta pasta. A referência de telas, regras e
cores é o app web deste repositório; o desenho é o do WhatsApp Business para iPhone. Nesta etapa é só iOS; o
Android vem depois.

- Como rodar e as convenções do código: [LEIA-ME.md](LEIA-ME.md)
- O que o servidor ganhou para o app: [docs/app-movel.md](../docs/app-movel.md)

## O que entra

| Área        | No app                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Viajud      | Início, Intimações por tribunal, Processos, página do processo (Análise, Peça, Petições, Intimações e Autos), protocolo e renúncia no Projudi e no eproc, Cálculo e Aprendizado                                                                  |
| Atendimento | Caixas de entrada, equipes, visualizações, busca geral e dentro de uma conversa, conversa com mensagens, anexos, notas privadas e respostas prontas, nova conversa (pelo celular conectado ou por modelo, também com PDF no cabeçalho), contatos |
| Juno        | A conversa com o assistente do escritório: perguntas, pedidos de ação com confirmação, voz, fotos e documentos, favoritas, busca, arquivos e exportação                                                                                          |
| Mídia       | As fotos, os documentos e os links de todas as conversas, com busca, ordem, quem enviou e ações em vários de uma vez                                                                                                                             |
| Conta       | Notificações, perfil, disponibilidade, tema, aparelhos conectados, Face ID e sair                                                                                                                                                                |

Fica de fora: administração (`/admin`), relatórios e o que só existe para teclado (paleta de comandos e atalhos).

## Navegação

Quatro abas do próprio iOS. Quem não tem `viajud:read` vê só Conversas e Mais; quem não lê conversas não vê Conversas.

| Aba        | O que abre                                                                                                              | No web                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Início     | só os próximos prazos, por escolha do escritório; os números, o gráfico, os erros, os tribunais e a equipe ficam no web | `/viajud/inicio`               |
| Intimações | a lista de um tribunal; os outros ficam no topo                                                                         | `/viajud/intimacoes/:tribunal` |
| Conversas  | listas, equipes e visualizações; o Juno, no botão sobre a lista e, depois da primeira mensagem, numa linha dela         | `/inboxes/…`                   |
| Mais       | Juno, Mídia, conta, contatos, cálculo, aprendizado, tema e sair                                                         | menu lateral e menu do usuário |

A lista de processos não está nas abas nem no menu, por escolha do escritório: abre só por link.
O processo, a conversa, o contato e os outros detalhes entram por cima das abas, com o gesto de voltar. Formulários
abrem em folha. Protocolo, renúncia e arquivos abrem em tela cheia e só fecham pelo botão.

O web mostra hoje uma lista única de conversas: as rotas de equipes e de visualizações levam a ela. O servidor
continua atendendo essas listas, e o app as oferece, como pedido.

## Decisões

1. **Nada de site dentro do app.** As telas são nativas. O único navegador embutido mostra o corpo de e-mails em
   HTML, sem scripts e sem acesso à sessão.
2. **O desenho é o do WhatsApp Business para iPhone, e as cores são as do web**, que usa a paleta do WhatsApp Web.
   `scripts/gerar-tema.js` lê o SCSS e o Tailwind e só troca o que no iPhone é diferente: o preto do tema escuro, as
   linhas, o fundo das páginas com blocos e o cinza do que está escolhido. Um teste acusa diferença, e o lint recusa cor
   solta nas telas. Do sistema são a letra (San Francisco), o teclado de emoji, as abas, as folhas, os menus, as
   perguntas, os interruptores e o vidro (Liquid Glass, a partir do iOS 26; antes dele, os mesmos componentes pintados).
   O vidro fica só no que flutua sobre o conteúdo, como a Apple pede.
   - A referência é a versão da App Store. O que o WhatsApp ainda experimenta, como a barra de escrever numa peça só e as
     abas sem nome, fica de fora.
   - O verde é do botão principal, de enviar e gravar, do contador de não lidas e do que se toca num texto. A aba, o
     filtro e o segmento escolhidos são cinza.
   - Lista: título grande, botões redondos de vidro, foto de 56 pontos e a linha que começa no nome.
   - Conversa: o cabeçalho e a barra de escrever são peças de vidro soltas, e as mensagens somem na cor do fundo ao
     passar por elas. Os balões têm cantos de 14 pontos e a ponta embaixo, no último de cada sequência; as fotos não têm
     moldura. Segurar uma mensagem escurece a conversa e mostra as reações sobre ela e o menu embaixo.
   - Nada do WhatsApp foi copiado além de medidas, cores e gestos: o fundo, os ícones e os textos são nossos, do Phosphor
     ou do sistema.
   - Os botões principais são de vidro. Os pequenos, que se repetem em listas, e os de dentro de uma folha, que já é de vidro,
     são pintados.
3. **Textos** vêm de `i18n/pt-BR.json`. O que só o app diz fica em `src/i18n/textos/`, e um teste impede repetição.
4. **Regras** são as do web, importadas direto por `src/shared/viajud.ts` e `src/shared/atendimento.ts`, que dão os
   tipos. Os testes delas rodam também aqui. Muda-se no web, nunca no app.
   - Viajud: situação, prazo, cálculo, protocolo e textos (`features/viajud/lib`).
   - Atendimento: remetente e destinatários de e-mail (`utils/email-sender.js` e `email-recipients.js`), conversa com a
     IA (`features/aiThread/aiThread.js`), cor de quem não tem foto (`shared-ui/utils/avatar.js`) e, de
     `features/conversation`, janela de 24 horas, aparelho bloqueado e modelos do WhatsApp, número digitado, respostas
     prontas, busca na lista, anexos, entrega, transcrição, sugestão da IA, mídia compartilhada e gravação de voz.
   - Mídia: o que cada item aceita e as datas (`features/mediaHub/hubItems.js` e `sentDates.js`).

   O que não dá para importar tem uma segunda versão no app, e o que mudar numa precisa mudar na outra:
   - o que a página do processo diz (aba que abre, avisos, datas e partes) está, no web, dentro do Vue: `CaseView.vue`,
     `CaseHeader.vue`, `CaseAlerts.vue`, `FilingHistory.vue` e `useNoticeRow.js`. No app está em
     `features/viajud/case/page.ts` e `notices/rows.ts`;
   - a formatação do WhatsApp (`features/conversation/message/whatsappFormat.js`) devolve HTML, e o app precisa dos
     pedaços de texto para desenhar. Um teste compara as duas;
   - o que se pode fazer com uma mensagem (`features/conversation/message/messageActions.js`) lê o HTML com o navegador;
   - as mensagens do Juno (`features/juno/junoMessages.js`) usam textos e endereços do web. No app estão em
     `features/juno/messages.ts`;
   - para onde vai quem é escolhido em "Nova conversa" (`features/conversation/newChat/useStartChat.js` e
     `useTypedNumberChat.js`) depende das lojas do Vue. No app está em `features/atendimento/nova/newChat.ts` e
     `busca/TypedNumber.tsx`.

5. **Servidor** é uma configuração. O build do TestFlight já vem com o do escritório (`EXPO_PUBLIC_SERVIDOR`, em
   `testflight.yml`), e a tela de entrada permite trocar. Só HTTPS.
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

| Onde                                 | No app                                                                                                                 | Por quê                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Conversa e e-mail novo               | negrito, itálico e riscado aparecem como marcas (`*assim*`) enquanto se escreve; sublinhado, cor e tabela não se criam | o campo do iPhone guarda texto simples; o que é enviado sai formatado  |
| E-mail                               | imagens vão como anexo, não no meio do texto                                                                           | idem                                                                   |
| Câmera                               | só fotos; vídeos vêm da biblioteca                                                                                     | o iPhone grava em MOV, que o WhatsApp não aceita, e o app não converte |
| Respostas prontas                    | não se criam nem se administram                                                                                        | fica na administração do web                                           |
| Certificado e acesso ao tribunal     | o app diz onde se cadastra                                                                                             | idem                                                                   |
| Detalhes da conversa                 | a transcrição sai em texto, não em PDF                                                                                 | não há gerador de PDF no app                                           |
| Foto e documento abertos             | reagir, encaminhar e ir para a mensagem ficam no menu da mensagem, não no visualizador                                 | o visualizador não conhece a mensagem                                  |
| Nota de contato                      | campo simples, sem barra de formatação                                                                                 | idem conversa                                                          |
| Perfil                               | a foto vem da biblioteca, e o app diz sempre “foto”, nunca “avatar”                                                    | –                                                                      |
| Senha nova                           | o link do e-mail abre a página do web no navegador                                                                     | é a mesma página para todos                                            |
| Ausência                             | o app não marca “ausente” depois de cinco minutos parado                                                               | fora da tela ele já encerra a conexão                                  |
| Conversas                            | equipes, Minha caixa, Menções, Não atribuídas e visualizações                                                          | o web as esconde; o servidor atende, e o pedido as inclui              |
| Lista de conversas                   | confirmações de entregue e lida, tipo do arquivo e nota privada na linha                                               | é o layout do WhatsApp; precisam da rota nova do servidor              |
| Busca                                | os resultados não escrevem a prioridade, a caixa nem os nomes do responsável e das etiquetas                           | seguem a linha da lista, como no WhatsApp                              |
| Emojis                               | vêm do teclado do próprio iPhone, também nas reações                                                                   | é como no WhatsApp                                                     |
| Resposta a uma foto                  | a citação sobre o campo mostra a miniatura                                                                             | é como no WhatsApp para iPhone; o do navegador não mostra              |
| Nova conversa pelo celular conectado | o modelo continua à mão no “+” da conversa vazia, e um rascunho por modelo abre no formulário                          | no app não há outro caminho até ele                                    |
| Mídia                                | vários documentos são compartilhados um depois do outro; as fotos vão juntas para a fototeca                           | a folha do iPhone recebe um arquivo do app por vez                     |
| Notificações desligadas              | o aviso sobre as conversas fala do iPhone e leva aos Ajustes; fechado, volta em uma semana                             | o do web fala do navegador                                             |
| Cálculo                              | os juros ficam logo abaixo do critério que os pede                                                                     | no celular, um campo por linha                                         |

O app faz a mais: Face ID, capa de privacidade, avisos no iPhone, aparelhos conectados, seleção de todos os processos
de um tribunal, busca de contatos junto com a das conversas, conversas recentes na busca, bloqueio do contato pela conversa
e pergunta antes de apagar ou trocar o que foi escrito.

## Material reaproveitado e licença

O repositório é AGPL-3.0, do LibreDesk. O código do app foi escrito do zero. Isto veio de fora dele:

| O quê                                                      | De onde                                                                                                                                                                             | Licença                                                                             |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Textos em português                                        | `i18n/pt-BR.json` (LibreDesk e tradutores, mais os do Viajud)                                                                                                                       | AGPL-3.0                                                                            |
| Regras do Viajud                                           | `frontend/apps/main/src/features/viajud/lib` (escritas neste repositório)                                                                                                           | AGPL-3.0, com autoria do dono do repositório                                        |
| Regras do atendimento                                      | os arquivos da decisão 4. São do LibreDesk `email-recipients.js`, `email-sender.js`, `whatsappTemplate.js` e `messageDeliveryStatus.js`; os outros foram escritos neste repositório | AGPL-3.0                                                                            |
| Cores, raios e curvas de animação                          | `frontend/shared-ui/assets/styles/main.scss` e `frontend/tailwind.config.cjs`                                                                                                       | AGPL-3.0                                                                            |
| Ícones do app                                              | Phosphor, pelo pacote `@iconify-json/ph`: o conjunto aberto mais próximo dos ícones do WhatsApp, que são da Meta e não podem ser copiados                                           | MIT                                                                                 |
| Ícones SF Symbols                                          | só nos menus do sistema: o próprio iPhone os desenha, e nenhum arquivo deles vai no app                                                                                             | licença da Apple: só em apps para sistemas dela, e não no ícone nem na marca do app |
| Martelo do ícone do app e contornos do fundo das conversas | Material Symbols, do Google, pelo pacote `@iconify-json/material-symbols`                                                                                                           | Apache-2.0                                                                          |
| Fonte Inter e ícones Material Symbols                      | só na prévia do navegador, usada no desenvolvimento: não vão no app                                                                                                                 | SIL OFL 1.1 e Apache-2.0                                                            |
| Marca do WhatsApp                                          | `frontend/apps/main/src/components/icons/WhatsAppIcon.vue`                                                                                                                          | marca da Meta: usada só para dizer de que canal é a conversa                        |
| Códigos dos países                                         | `internal/countries/countries.json` (LibreDesk), com os nomes em português do CLDR                                                                                                  | AGPL-3.0 e Unicode-3.0                                                              |
| Bibliotecas de `package.json`                              | npm                                                                                                                                                                                 | MIT, Apache-2.0 e BSD                                                               |

**No app.** Mais › Licenças mostra a AGPL-3.0, a autoria do LibreDesk, a ausência de garantia, o link para o código do
mesmo commit do build e o texto da licença de cada biblioteca e material. `npm run licencas` refaz a lista, e um teste
acusa a biblioteca que faltar. O link só cumpre a AGPL enquanto o repositório estiver aberto a quem recebe o app.

**Antes de publicar na App Store.** Os termos da loja limitam cópia e uso de um jeito que a AGPL não permite impor
a terceiros, e por isso apps com código GPL de outras pessoas já foram retirados de lá. O TestFlight interno serve
para o escritório testar; para publicar, é preciso uma destas saídas:

1. autorização escrita dos autores do LibreDesk para distribuir na App Store o que é deles (textos, valores do tema e
   quatro arquivos de regras do atendimento); ou
2. trocar por textos, valores e regras próprios o que veio do LibreDesk, deixando no app só material do dono do
   repositório.

Nos dois casos, manter acessível o código-fonte da versão publicada, a que o app já leva. Vale confirmar com quem cuida de propriedade intelectual no escritório.

A versão para Android usa os mesmos ícones; só os SF Symbols dos menus são exclusivos dos sistemas da Apple.
