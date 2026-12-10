# Formosita - Centro de Estética

Sistema SaaS de gestão para clínicas e lojas de estética: agenda, chat de agendamento, estoque integrado aos procedimentos, compras com justificativa, financeiro, avisos para a equipe e notificações. É um PWA (instalável em celular, tablet e computador).

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Radix) · Firebase Authentication + Realtime Database.

## Como rodar

```bash
npm install --before=2026-11-29   # ver "Registro corporativo" abaixo
cp .env.example .env.local        # preencha com a configuração do seu projeto Firebase
npm run dev                       # http://localhost:3100 (porta 3100 para não colidir com outros projetos na 3000)
```

No console do Firebase:

1. **Authentication → Método de login:** ative **E-mail/senha** e, para o login dos clientes, **Google**.
2. **Realtime Database → Regras:** cole o conteúdo de `database.rules.json` e publique. Sem isso o banco fica aberto para qualquer pessoa e as consultas ficam sem índice. **Republique sempre que o arquivo mudar.**

Depois acesse `/cadastro`, crie a clínica (você vira administrador) e, no Início, use **Carregar dados de exemplo**. Em **Configurações**, ligue “Receber pedidos de agendamento pela internet” para abrir a página pública.

## Site público, SEO e PWA

- **Página inicial (`/`)** com conteúdo de venda e dúvidas frequentes (indexável); quem já está logado vai direto ao painel. **`/agendar`, `/login` e `/conta`** também são indexáveis; a área logada, o portal, as fichas e as APIs ficam fora dos buscadores (`robots.txt`, `noindex`).
- **Compartilhamento do link** (WhatsApp, Instagram, Facebook, LinkedIn...): título, descrição e imagem 1200x630 geradas em `src/app/opengraph-image.tsx`; os textos ficam em `src/lib/brand.ts`. **Defina `NEXT_PUBLIC_APP_URL` com o endereço https de produção**: sem isso o link de preview aponta para `localhost` e as redes sociais não mostram a imagem.
- **SEO técnico:** `sitemap.xml`, `robots.txt`, dados estruturados schema.org (`BeautySalon` com ação de reservar e `FAQPage`), título/descrição/canônico por página (`src/lib/seo.ts`).
- **Ícone do site:** `favicon.ico`, `icon.png` e `apple-icon.png` são gerados por `npm run icons` a partir do mesmo desenho do app.
- **PWA:** manifesto com atalhos (agendar, painel, agenda, pagamentos), ícones comuns e "maskable", botão **Instalar aplicativo** (login, página inicial e Configurações; no iPhone mostra o passo no Safari), service worker com cache dos arquivos estáticos e tela offline.
- **Desempenho e segurança:** cabeçalhos de segurança (HSTS, Permissions-Policy com câmera só para o próprio site, nosniff, frame deny), cache de ícones, pré-conexão com o login do Firebase e fontes com `display: swap`.

## Recursos de gestão e relacionamento

| Recurso | Onde | O que faz |
| --- | --- | --- |
| Lembrete com confirmação de 1 toque | Agenda → SMS do dia → "Lembrar clientes de amanhã"; também no cron diário | Envia ao cliente um link (`/confirmar`) para confirmar, remarcar ou cancelar. Quem tem o sistema aberto aplica a resposta na agenda sozinho (`ConfirmationSync`) |
| Lista de espera | `/agendar` (cliente) e `/espera` (equipe) | Quando o dia não tem horário livre, o cliente entra na lista; a equipe avisa por SMS quando abrir vaga |
| Sinal dinâmico + Pix | Configurações e Agenda | Sugere sinal (padrão 30%) para quem já faltou; gera QR Code e "copia e cola" Pix com o valor certo (chave em Configurações) |
| Fluxo de caixa projetado | Financeiro → Fluxo de caixa | Parcelas do cartão que ainda vão cair (D+30 por parcela), a receber e a pagar, 6 meses |
| Caixa do dia | Pagamentos → Caixa do dia | Abre com troco, soma por forma de pagamento e confere o dinheiro da gaveta no fechamento |
| Metas, ranking e extrato | Início, `/extrato` | Meta de receita com barra de progresso, ranking de profissionais e extrato de ganhos em PDF (imprimir) |
| Relatório do contador | Financeiro | DRE simples do mês em Excel (CSV) e PDF |
| Estoque | Estoque | Lote e validade (alerta 30 dias antes), código de barras pela câmera e "gerar compra sugerida" |
| Relacionamento | `/relacionamento` | Aniversariantes do mês e clientes sumidos (60/90 dias) com mensagem pronta (WhatsApp/SMS) |
| Avaliações | Atendimento concluído → "Pedir avaliação por SMS"; `/avaliacoes` | Nota de 1 a 5 e comentário; alerta de nota baixa; depoimentos autorizados podem ser publicados na página inicial |
| Pacotes e sessões | `/pacotes` | Venda de pacote (com recibo), saldo de sessões e uso da sessão ao agendar (sem nova cobrança) |
| Auditoria | `/auditoria` (administrador) | Quem alterou preço, acesso da equipe e excluiu lançamentos; registros não editáveis |
| LGPD | `/privacidade`, portal "Meus dados", Configurações | Política de privacidade, consentimento registrado (versão), cópia dos dados do cliente, pedido de exclusão e backup JSON |
| Procedimentos no site | `/servicos`, `/servicos/[procedimento]` | Páginas públicas por procedimento (descrição editável em Procedimentos), com dados estruturados para o Google |

**Cadastros:** a data de nascimento é obrigatória para clientes (cadastro, ficha, conta) e para a equipe. O login com Google não cria o cadastro sozinho: leva a "Concluir cadastro" (celular, nascimento e aceite da política).

**Importante ao atualizar:** republique o `database.rules.json` (novos nós: `confirmLinks`, `reviewLinks`, `waitlist`, `cashDays`, `packages`, `clientPackages`, `audit`, `privacyRequests`, `publicReviews` e campos novos) e rode `npm install` (nova dependência: `qrcode`).

## Clientes: página pública, ficha por SMS e portal

| Fluxo | Como funciona |
| --- | --- |
| **Agendar sem login** (`/agendar`, aba “Agendar consulta” do login) | O cliente escolhe procedimento, dia e vê só os horários livres. Envia o pedido; a equipe vê em **Solicitações**, responde por SMS/WhatsApp/ligação e transforma em agendamento. O sinal de reserva (% configurável) é exibido ao cliente e **descontado no pagamento do dia**. |
| **Ficha de cadastro por SMS** (Clientes → Enviar ficha por SMS) | Você informa nome e celular; a pessoa recebe um link, preenche os próprios dados e eles voltam em “Fichas recebidas” para você revisar e cadastrar. Também existe o cadastro manual. |
| **Convite de profissional** (Equipe) | Nome, celular, e-mail e cargo preenchem o link enviado por SMS; a pessoa só cria a senha. |
| **Conta de cliente** (`/conta`, Google ou e-mail) | Quem se cadastra sozinho **não acessa dados da clínica**: vê só o portal (`/portal`) com os próprios agendamentos, histórico e uma conversa com a clínica. Em **Equipe → Pessoas cadastradas** o admin **libera para a equipe** quem deve usar o sistema e vincula cada cliente à sua ficha. Quem o admin convida mantém o acesso que ele definiu. |
| **Conversas** | A equipe responde em tempo real as mensagens dos clientes com conta. |

**Uma clínica só (por enquanto):** as telas sem login não pedem código. Quando o administrador liga a página pública em Configurações, a clínica é gravada em `defaultClinic` (nó público no banco) e `/agendar` e `/conta` abrem direto nela. Desligar a página pública libera o ponteiro. Para atender várias clínicas no futuro, bastará usar links com `?c=<id da clínica>`, que continuam funcionando.

### SMS

- Sem provedor configurado, os botões abrem o **app de mensagens do aparelho** com o texto pronto (só tocar em enviar).
- Com **Twilio** (`TWILIO_*` no `.env.local`), o envio é feito pelo servidor (`/api/sms`): exige login, confere a clínica e o acesso (convites e avisos em lote só para admin) e limita envios por hora. Os textos saem sem acentos para caber em 160 caracteres.
- **Agenda do dia** (botão “SMS do dia” na Agenda) e **avisos** (opção ao publicar e botão “SMS dos avisos de hoje”) usam o celular cadastrado em Equipe.
- **Automático toda manhã:** agende uma chamada `GET /api/cron/daily` com `Authorization: Bearer <CRON_SECRET>` (cron-job.org, GitHub Actions, Vercel Cron...). O servidor entra como um usuário administrador de automação (`AUTOMATION_*`) e envia a cada profissional a própria agenda, a todos os avisos do dia e **o aviso de pagamentos em aberto** (ver abaixo). Sem isso, os envios são manuais.
- **Inadimplência por SMS:** atendimento concluído em dia anterior sem pagamento registrado gera um SMS por dia ("falta o pagamento do dia 12/05 - Maria (Limpeza de pele, R$ 150,00). Verifique com a equipe.") para administração, gerência, recepção e o profissional do atendimento. Dois gatilhos usam o mesmo marcador (`overdueSmsDate`), então ninguém recebe em duplicidade: a chamada diária acima e, sem agendador, qualquer administrador/gerente que abra o sistema. Exige o provedor de SMS (`TWILIO_*`) e o celular da equipe em **Equipe**.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção (o service worker só é registrado em produção) |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm test` | Testes unitários (agenda, financeiro) e das regras de segurança, em Node puro |
| `npm run test:integration` | Fluxo completo contra o Firebase real do `.env.local`; cria e apaga uma clínica descartável |
| `npm run icons` | Regera os ícones do PWA |
| `node --use-system-ca scripts/shadcn-add.mjs <componente>` | Adiciona componentes do shadcn/ui |

## Módulos e permissões

| Tela | Quem acessa | Destaques |
| --- | --- | --- |
| Início | todos | Indicadores, agenda do dia, avisos não lidos; gráficos financeiros para o admin |
| Agenda | todos | Grade por profissional, horários ocupados/livres, confirmar, concluir, cancelar, falta, **reagendar**. A **Lista do dia** (também no Início) tem **Veio** (conclui e baixa o estoque dos materiais do procedimento), **Faltou** e **Reagendar** em cada atendimento |
| Agendar por chat | todos | Assistente guiado que mostra os horários reservados e os disponíveis do dia |
| Clientes | equipe (menos apoio) | Cadastro manual, ficha por SMS, histórico, WhatsApp, exportação |
| Solicitações | equipe (menos apoio) | Pedidos de agendamento feitos pelos clientes; responder e agendar |
| Conversas | equipe (menos apoio) | Chat em tempo real com clientes que têm conta |
| Procedimentos | admin | Preço, duração e ficha de materiais consumidos |
| Estoque | equipe (menos apoio; edição: admin) | Saldo, mínimo, movimentações. **Alerta por procedimento:** mostra em quais procedimentos cada produto é usado e prevê, pelos atendimentos marcados nos próximos 30 dias, o que vai faltar (e avisa ao agendar um procedimento cujo material está no fim) |
| Compras | todos (decisão: admin) | Solicitação com justificativa → aprovação → recebimento |
| Financeiro | admin e gerente | **Painel** (12 meses, receita por dia, formas de pagamento, despesas por categoria, ticket médio, taxa de faltas), **avisos** (mês superado, recorde, semana acima/abaixo da anterior, perdas da semana, pagamentos em aberto, baixas de estoque), lançamentos com foto do recibo, comissões e aba **Perdas e estoque**; exportação CSV |
| Pagamentos | recepção, gerente e admin | Registrar pagamento recebido (de um atendimento ou manual). **No cartão de crédito o sistema pergunta se foi parcelado, em quantas vezes (2 a 12) e o valor de cada parcela** (editável, para casos com juros); o parcelamento aparece em Pagamentos, no Financeiro (e no CSV) e no atendimento. **A foto do recibo é obrigatória e precisa estar nítida**: o app confere foco, luz e resolução no aparelho e recusa foto borrada. Lista "A receber" e "Recebidos" |
| Inadimplências | admin e gerente | Atendimentos concluídos sem pagamento ("falta o pagamento do dia tal — verifique com a equipe"), com aviso por SMS à equipe, cobrança ao cliente (WhatsApp/SMS) e registro do pagamento |
| Avisos | todos (publicar: admin) | Comunicados com confirmação de leitura. O admin escolhe quem recebe: **equipe**, **clientes** (aba “Avisos” do portal) ou **os dois** |
| Pendências | todos (enviar: admin e quem ele liberar) | Recado dirigido a uma pessoa (ou à equipe toda), com alerta no menu e no topo até ela tocar em **“Estou ciente”**. Ficam gravados quando visualizou e quando confirmou (`pendings/{uid}`) |
| Equipe / Configurações | admin | Convites, funções, comissões, horário de funcionamento |

Funcionários entram por convite gerado em **Equipe**. Cada um tem um **cargo** livre (Doutor(a), Esteticista, Faxineira, Gerente... qualquer texto, com sugestões) e um **acesso** ao sistema:

| Acesso | O que enxerga |
| --- | --- |
| `admin` | Tudo, inclusive **liberar pessoas** para a equipe, convidar e definir os acessos de cada um (só o administrador faz isso) |
| `gerente` | Todo o sistema (financeiro, procedimentos, configurações, inadimplências, avisos), **menos as liberações**: não vê Equipe, não convida e não muda acessos |
| `profissional` | Agenda, chat, clientes, estoque, compras e avisos (aparece na agenda) |
| `recepcao` | Igual ao profissional, sem aparecer na agenda por padrão |
| `apoio` | Só avisos e solicitação de compras (ex.: faxineira); sem acesso a clientes e agenda |

O interruptor **Na agenda** define quem recebe agendamentos e **Envia pendências** libera outras pessoas a enviar pendências (por padrão, só o admin). Ao digitar um cargo conhecido, o acesso sugerido é aplicado automaticamente.

## Arquitetura

```
src/
  app/(auth)/            login, cadastro de clínica/convite, /conta (cliente), /agendar e /ficha (públicas)
  app/(app)/             área da equipe: uma pasta por módulo
  app/(portal)/          portal do cliente (/portal)
  app/api/               /api/sms (envio) e /api/cron/daily (SMS automático)
  components/            auth-provider (sessão), app-shell (navegação), ui/ (shadcn)
  hooks/use-realtime.ts  assinaturas em tempo real (useList / useValue)
  lib/actions.ts         operações de domínio (gravações multi-caminho atômicas)
  lib/schedule.ts        regras puras da agenda        ┐ testadas em
  lib/finance.ts         cálculos financeiros puros     ┘ *.test.ts
database.rules.json      regras de segurança + índices
public/sw.js             service worker (cache e clique em notificações)
tests/                   simulador e testes das regras; teste de integração
```

Modelo de dados (multi-clínica): tudo de uma clínica fica em `clinics/{clinicId}/…` (`info`, `members`, `clients`, `procedures`, `products`, `stockMovements`, `appointments`, `slots`, `transactions`, `purchases`, `notices`, `notifications`, `accounts`, `portal`, `chats`, `chatMessages`, `bookingRequests`, `intakeLinks`). `users/{uid}` aponta para a clínica do usuário, `invites/{code}` guarda os convites e `publicBooking/{clinicId}` é a cópia pública (procedimentos, profissionais, horário) que alimenta a página de agendamento.

Quem é quem: com `members/{uid}` ativo o usuário é **equipe**; só com `users/{uid}` (e `accounts/{uid}`) é **cliente** e cai em `/portal`. O que o cliente vê dos próprios atendimentos é um espelho (`portal/{uid}/appointments`) gravado pela equipe, sem comissão nem observações internas.

Ideias centrais para estudar:

- **Sem reserva dupla:** cada agendamento grava travas de 15 min em `slots/{data}/{profissional}/{HHmm}` na mesma gravação atômica; as regras recusam sobrescrever uma trava existente.
- **Estoque integrado:** concluir um atendimento baixa os materiais (`increment`), registra as movimentações, calcula a comissão e lança a receita — tudo em um único `update()`.
- **Dinheiro em centavos (inteiros)** para evitar erros de ponto flutuante.
- **Permissões no banco, não só na tela:** `database.rules.json` isola clínicas e funções; `tests/rules.test.ts` cobre os cenários.

## Limitações conhecidas

- Notificações aparecem em tempo real com o app aberto. Push com o app fechado exige Firebase Cloud Messaging e um servidor (ex.: Cloud Functions).
- O Realtime Database na web não persiste dados em disco: offline, o app abre e enfileira gravações apenas enquanto a aba estiver aberta.
- Profissionais leem toda a agenda da clínica (inclusive valores). Restringir por profissional exigiria separar esses dados nas regras.
- A página pública grava no banco sem login (pedido de agendamento). As regras validam cada campo e há um campo-armadilha contra robôs, mas **não há limite de taxa**: antes de divulgar amplamente, ative o **Firebase App Check** (reCAPTCHA).
- A cópia pública (`publicBooking`) é atualizada enquanto um administrador está com o sistema aberto; se ninguém abrir o sistema, procedimentos/profissionais novos demoram a aparecer na página pública.
- O pedido feito por um cliente sem conta só aparece para ele depois que a equipe cria o agendamento; com conta, o pedido também aparece na conversa dele.
- As fotos de recibo ficam no próprio Realtime Database (JPEG reduzido, em `receipts/{lançamento}`), sem exigir o Firebase Storage. Cada foto pesa cerca de 100–300 KB; com muito volume (centenas por mês) vale migrar para o Firebase Storage. A conferência de nitidez roda no aparelho e é heurística: ela barra foto muito borrada, escura ou pequena, mas não garante que o valor esteja legível.
- O sinal é registrado e descontado no financeiro, mas o recebimento em si (Pix etc.) é combinado fora do sistema. Não há política automática para sinal em caso de cancelamento.

## Registro corporativo (Artifactory)

O registro npm bloqueia pacotes publicados há poucos dias. Instale sempre com `--before=<data de ~1 semana atrás>` para resolver versões já liberadas. Para scripts Node que acessam a internet atrás do proxy, use `node --use-system-ca`.

## Novidades: agenda, financeiro e automações

- **Bloqueios de agenda** (Agenda → Bloqueios): folga, almoço/intervalo (ex.: 12h–13h de segunda a sexta, sem fim), férias e bloqueio pontual, por profissional ou para a clínica toda. Somem dos horários livres da agenda, do chat e da página pública.
- **Sessões em série**: no novo agendamento, "Repetir" (toda semana, a cada 2/3/4 semanas) cria as próximas sessões e avisa os dias que estavam ocupados.
- **Arrastar para remarcar**: na grade, arraste o atendimento para outro horário ou profissional (no computador).
- **Salas e equipamentos** (Procedimentos → Salas e equipamentos): ligados ao procedimento, impedem dois atendimentos ao mesmo tempo no mesmo recurso (travas em `resourceSlots`).
- **Taxas da maquininha** (Configurações): cada recebimento no cartão grava a taxa; o lucro sai líquido e o fluxo de caixa usa os prazos de débito e crédito da clínica.
- **Rentabilidade** (Financeiro → Rentabilidade): lucro e margem por procedimento (receita − material − comissão − taxa).
- **Confirmação no servidor** (`/api/confirm`): com as variáveis `AUTOMATION_*`, a resposta do cliente ao lembrete é aplicada na hora. Sem elas, a equipe aplica ao abrir o sistema.
- **Lista de espera automática**: num cancelamento, as 3 primeiras pessoas que querem o mesmo procedimento recebem o link por SMS (se o SMS estiver ativado); senão, a recepção é avisada pelo sino.
- **Exclusão LGPD completa** (Configurações → Privacidade → Excluir dados): apaga conta, portal, conversa, lista de espera e pedidos, anonimiza a ficha e os atendimentos e, com `FIREBASE_SERVICE_ACCOUNT`, apaga o login.
- **Avisos para funcionários específicos**: em "Quem recebe", escolha "Funcionários específicos" e marque as pessoas.

Depois de atualizar, publique de novo o `database.rules.json` (novos nós: `timeOff`, `resources`, `resourceSlots`, índice `clients.uid` e exclusão de conversa pelo administrador).

## Perfil, avatar e auditoria

- **Meu perfil** (menu do avatar → Meu perfil): foto (tirar na hora, escolher da galeria) ou um desenho pronto; celular, nascimento, endereço (CEP preenche sozinho), contato de emergência, chave Pix da comissão, registro profissional e apresentação. Cargo, acesso e comissão continuam só com o administrador. A aba **Minha atividade** mostra, por mês, os procedimentos feitos e a comissão, os pacotes que a pessoa fechou e os pagamentos que registrou.
- A foto é recortada e reduzida (JPEG pequeno) e guardada em `memberPhotos/{uid}`, fora do cadastro, para não pesar a lista da equipe.
- **Auditoria** (só administrador): nada carrega ao abrir. Escolha o período e clique em **Listar** (uma leitura só, até 1.000 registros, do mais recente ao mais antigo); filtre por área e pessoa, busque no resultado e baixe o CSV. Registra cadastros e alterações de clientes, agenda (agendar, confirmar, cancelar, falta, reagendar, concluir), financeiro (pagamentos, sinais, pacotes, lançamentos), estoque, compras, procedimentos, configurações, avisos, equipe e perfis.

Depois de atualizar, publique de novo o `database.rules.json` (novos nós: `memberPhotos`, campos de perfil em `members`, `audit.area` e o índice `audit.at`, índice `clientPackages.soldBy`).

## Recepção, contas e rastreabilidade

- **Balcão** (`/balcao`, página inicial da recepção): quatro colunas (Chegando, Na espera, Em atendimento, Para pagar) com o tempo de cada pessoa. "Chegou" avisa o profissional pelo sino; "Iniciar" e "Concluir" andam com o cliente pelas colunas; "Receber" abre o pagamento. Em cima, a **Rotina do dia** (abrir o caixa, não confirmados, estoque, pedidos do site; e no fim pagamentos, faltas, amanhã e fechar o caixa), que se completa sozinha e também pode ser marcada à mão.
- **Dossiê do atendimento**: no atendimento aberto, "Dossiê do atendimento" mostra o ciclo todo (agendado, confirmado, chegou, iniciado, concluído, pagamento com recibo, baixa de estoque, estorno), quem fez cada passo e a hora. Os registros (`appointmentEvents`) entram na mesma gravação da alteração. Atendimentos antigos mostram só o que o cadastro guardava ("registro antigo").
- **Lixeira e estorno**: cliente, produto, procedimento, pacote, compra e aviso excluídos vão para a **Lixeira** (a gestão restaura ou apaga de vez). Lançamentos financeiros **nunca são apagados** (as regras do banco bloqueiam): são **estornados** com motivo obrigatório e deixam de contar nos totais.
- **Fichas repetidas**: aviso ao cadastrar o mesmo telefone ou nome e botão "Fichas repetidas" em Clientes para **unir** (atendimentos e pacotes passam para a ficha que fica; a outra vai para a Lixeira).
- **Contas da empresa** (`/contas`): luz, água, internet, aluguel, salários (escolhendo a pessoa da equipe) e outras, com vencimento e repetição mensal. "Pagar" grava o pagamento e lança a despesa no Financeiro; selo no menu para atrasadas e a vencer em 3 dias.
- **Orçamentos** (`/orcamentos`): proposta com validade e link para o cliente aprovar (com Pix do sinal). Aprovado, a recepção agenda cada procedimento com o cliente e o sinal já preenchidos.
- **Caixa**: sangria e suprimento com motivo, conferência cega (conta antes de ver o esperado), diferença com justificativa obrigatória; depois de fechado, só a gestão altera.
- **Integridade** (`/integridade`): diferença de caixa, desconto fora da curva (orçamentos), exclusões em sequência, alterações fora do horário, atendimento concluído sem pagamento e pagamento sem atendimento. Só busca ao clicar em Verificar.
- **Acessos** (`/acessos`, administrador): aparelhos conectados (navegador, sistema, lugar aproximado) com "Encerrar" (o aparelho sai sozinho), registro de entradas e de quem abriu a ficha de cada cliente (consulta por período). Cada pessoa vê os próprios aparelhos em Meu perfil. O lugar vem dos cabeçalhos da Vercel (`/api/whoami`) e o IP é guardado sem o final.
- **QR Code** do link de agendamento ao lado do link, em Configurações.

**Importante:** publique o `database.rules.json` ANTES de (ou junto com) o deploy. Sem as regras novas, os registros da linha do tempo não são gravados (o agendar/concluir/receber continua funcionando), e lixeira, contas, orçamentos, acessos e o caixa novo não funcionam.