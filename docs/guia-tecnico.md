# Guia técnico da plataforma Formosita

Instalação, publicação e manutenção do sistema (site, agendamento online, painel da cliente e gestão da clínica, instalável no celular como PWA). A apresentação da empresa e da plataforma está no [README](../README.md).

**Tecnologias:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Firebase (Authentication e Realtime Database).

## Como rodar

```bash
npm install --before=AAAA-MM-DD   # use uma data de uns 7 dias atrás (o registro da empresa bloqueia pacotes muito novos)
cp .env.example .env.local        # preencha com os dados do seu projeto Firebase
npm run dev                       # http://localhost:3100
```

No console do Firebase:

1. **Authentication:** ative E-mail/senha (e Google, para o login dos clientes). Em **Configurações → Domínios autorizados**, inclua o endereço do site: é para ele que o botão do e-mail de confirmação traz a pessoa de volta.
2. **Realtime Database → Regras:** cole o conteúdo de `database.rules.json` e publique. **Publique de novo sempre que esse arquivo mudar**, junto com a nova versão do sistema.

**Primeira instalação (banco vazio):** abra `/cadastro?instalacao=1`, crie a clínica (você vira o administrador e o dono) e, no Início, use **Carregar dados de exemplo**. Só funciona uma vez: com a clínica criada, as regras do banco recusam criar outra, e o `/cadastro` passa a servir só para quem recebeu **convite** da equipe.

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run dev` / `npm run build` / `npm start` | desenvolver, compilar e rodar a versão compilada (porta 3100). O `build` carimba a versão da publicação (`scripts/stamp-build.mjs`) |
| `npm run lint` / `npm run typecheck` | conferir o código |
| `npm test` | testes automáticos (regras do banco e cálculos) |
| `npm run icons` | gerar de novo os ícones do app e as telas de abertura do iPhone/iPad |

## O que o sistema faz

- **Agenda:** horários por profissional (também de 15 em 15 minutos), bloqueios, retornos, termo de consentimento assinado na tela, lembretes e confirmação do cliente. O site recebe pedidos de agendamento e, **fora do expediente** (por exemplo, das 20:00 às 08:00), já **marca na hora**.
- **Clientes:** ficha completa (dados, endereço, responsável legal, saúde), pacotes e sessões, orçamentos, avaliações e portal do cliente.
- **Estoque e compras:** produtos em ml, g ou unidade, com embalagem (ex.: vidro de 10 ml), consumo padrão por procedimento, controle de uso, pedidos de compra com resposta do administrador e **fornecedores** (contato, compras e histórico de preços pagos).
- **Financeiro:** pagamentos e caixa do dia, caixa e compromissos, contas da empresa, comissões e salários, fechamento do mês e o **resumo do mês para o dono** (faturamento, ticket médio, faltas e estoque baixo, por WhatsApp ou e-mail).
- **Equipe:** convites, ficha do funcionário, avisos, pendências e auditoria.

## Quem acessa o quê

O administrador acessa tudo. Gerente, recepção, profissional e apoio começam **só com o básico** (agenda, extrato, avisos, pendências e perfil); o administrador libera o resto em **Configurações → Permissões por função**. Dinheiro, estoque, procedimentos, configurações e dados de saúde também são protegidos pelas regras do banco, não só pelas telas.

- **Donos e sócios:** em **Equipe**, na coluna "Acesso", um dono ou sócio marca quem mais é dono(a) ou sócio(a) (pode haver vários). Quem criou a clínica já é dono. Quem é marcado passa a ter o acesso Administrador e recebe o resumo mensal do dono, e só outro dono ou sócio muda o acesso deles, desativa ou exclui (as regras do banco conferem).
- **Equipe só por convite:** não existe "criar clínica" nas telas. Quem vai trabalhar na clínica entra pelo convite que o administrador envia em Equipe.
- **Clientes:** criam a conta com Google (entram direto e completam celular e nascimento no painel) ou com e-mail e senha. Conta com senha só abre depois de **confirmar o e-mail** pelo link enviado (reenviado a cada entrada); contas da equipe criadas antes dessa regra veem só um aviso.

## Variáveis de ambiente

Estão comentadas em `.env.example`. As do Firebase são obrigatórias; `NEXT_PUBLIC_APP_URL` (endereço do site, com https) vale para os links enviados por SMS, para o cartão de compartilhamento e para o Google. Na Vercel ela pode ficar vazia: o sistema usa o endereço do próprio projeto (`next.config.ts`), e fora da Vercel, sem ela, o cartão de compartilhamento aponta para `localhost` e não aparece no WhatsApp; as de automação, de exclusão de login (LGPD), de e-mail e de verificação do Google Search Console são opcionais. Na Vercel, configure no painel do projeto.

## Rotinas automáticas (opcional)

- **E-mail do sistema:** crie uma conta no [Resend](https://resend.com), gere uma chave e coloque em `RESEND_API_KEY`. Sem domínio próprio, o remetente padrão entrega só para o e-mail da sua conta no Resend, o que basta para o resumo do dono.
- **Marcação na hora pelo site (fora do expediente):** ligue em **Configurações → Receber pedidos de agendamento pela internet → Marcar na hora**, escolha a hora em que começa e termina (padrão: 20:00 até a abertura) e, se quiser, marque procedimentos como **só por pedido** (em Procedimentos). Dentro da faixa, quem agendar já fica com o horário marcado, nos dias e horários livres; no resto do dia continua sendo pedido para a recepção confirmar. Precisa de acesso do servidor aos dados da clínica: `FIREBASE_SERVICE_ACCOUNT` (ou o login de automação do `.env.example`). Sem isso, o site segue recebendo pedidos normalmente e Configurações avisa.
- **Resumo mensal do dono:** ligue em **Configurações → Resumo mensal do dono**. O envio sai no dia 1, de manhã, pelo agendador do `vercel.json`, que precisa de `CRON_SECRET` na hospedagem e de acesso do servidor aos dados da clínica: configure `FIREBASE_SERVICE_ACCOUNT` (ou o login de automação do `.env.example`). O botão "Enviar o do mês passado agora" testa o e-mail.
- **Aviso de falhas:** com `RESEND_API_KEY` e `ALERT_EMAIL`, uma tela que quebrar manda um e-mail ao responsável. Sem e-mail, o erro continua nos logs da Vercel (procure por `[falha]`).

## Compartilhar o link (WhatsApp, Instagram...)

O link do site, do agendamento (`/agendar`) e de cada procedimento aparece com uma imagem de anúncio (marca, frase e um "pedaço" do agendamento; no procedimento, o valor e a duração). O desenho está em `src/lib/og.tsx` e as imagens em `opengraph-image.tsx` (site, `/agendar` e `/servicos/[slug]`); as fontes ficam em `src/assets/fonts`. O WhatsApp guarda a prévia de cada link: depois de mudar a imagem, envie o link com `?v=2` no final (ou outro número) para ele buscar de novo. No Facebook e no Instagram, use o "Depurador de compartilhamento" da Meta.

## App instalado (PWA)

- **Abertura:** ao abrir como aplicativo, uma tela da marca (o ícone com a flor girando) cobre o carregamento e esmaece quando o login e os dados da clínica estão prontos (`src/components/boot-splash.tsx`). No navegador comum ela não aparece. No iPhone e no iPad, a abertura do sistema usa as imagens de `public/splash`: para mudar a marca ou incluir um aparelho novo, edite `src/lib/splash-screens.ts` e rode `npm run icons`.
- **Velocidade:** `public/sw.js` guarda no aparelho os arquivos do sistema (da 2ª abertura em diante quase nada é baixado) e abre a última cópia da tela se a internet estiver lenta. Os gráficos só carregam depois que a tela abre.
- **Atualização automática:** ninguém precisa limpar cache nem reinstalar. Cada `npm run build` carimba a versão em `public/version.json` e dentro do `public/sw.js` (por isso esses dois arquivos mudam a cada build; o `version.json` não vai para o Git). Com o app aberto, a tela confere a versão no ar ao abrir, ao voltar para a tela e a cada 10 minutos, e **recarrega sozinha** na primeira hora boa (app em segundo plano, troca de tela ou alguns segundos parada); com a pessoa digitando ou com uma janela aberta, espera e oferece "Atualizar agora". Quem ainda está numa versão antiga é recarregado pelo service worker novo assim que ele assume. A lógica está em `src/lib/app-update.ts` e `src/components/pwa-register.tsx`. O `VERSION` do `sw.js` só precisa mudar para descartar de vez os arquivos guardados.
- **Convite para instalar:** no celular, quem abre o site pelo navegador e ainda não tem o app vê o convite (`src/components/install-prompt.tsx`): botão "Instalar" no Android, passo a passo no iPhone e aviso para abrir no navegador quando o site está dentro do Instagram ou do Facebook. "Agora não" adia por 30 dias.
- **Sem internet:** as telas já visitadas abrem da cópia; as outras mostram `public/offline.html`, que recarrega sozinha quando a internet volta.

## Cookies (LGPD)

O aviso de cookies (`src/components/cookie-consent.tsx`) segue o Guia de Cookies da ANPD: "Aceitar todos" e "Recusar opcionais" com o mesmo destaque, nada opcional ligado antes da escolha, o site funciona sem aceitar e a escolha pode ser revista em **Preferências de cookies** (rodapé, telas de entrar, perfil, painel do cliente e Política de Privacidade). O site só tem cookies necessários e os de preferências; **não usa estatística nem publicidade**. A lista do que é guardado fica em `src/lib/cookie-consent.ts` e aparece sozinha na janela e na Política. Para incluir uma ferramenta nova (ex.: Google Analytics): crie a categoria nesse arquivo, só carregue a ferramenta com `hasConsent(...)` e mude `COOKIE_POLICY_VERSION`, que faz o aviso voltar para todo mundo.

## Pastas

- `src/app`: telas (área da equipe, site, login e portal do cliente)
- `src/components`: componentes de tela
- `src/lib`: regras de negócio e acesso ao banco (`actions.ts`)
- `database.rules.json`: regras de segurança do banco
- `tests` e `src/**/*.test.ts`: testes
