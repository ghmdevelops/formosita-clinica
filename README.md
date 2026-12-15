# Formosita - Centro de Estética

Sistema de gestão para clínicas de estética, instalável no celular (PWA): agenda, clientes, estoque, compras, financeiro e equipe, mais uma página para o cliente agendar online.

**Tecnologias:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Firebase (Authentication e Realtime Database).

## Como rodar

```bash
npm install --before=AAAA-MM-DD   # use uma data de uns 7 dias atrás (o registro da empresa bloqueia pacotes muito novos)
cp .env.example .env.local        # preencha com os dados do seu projeto Firebase
npm run dev                       # http://localhost:3100
```

No console do Firebase:

1. **Authentication:** ative E-mail/senha (e Google, para o login dos clientes).
2. **Realtime Database → Regras:** cole o conteúdo de `database.rules.json` e publique. **Publique de novo sempre que esse arquivo mudar**, junto com a nova versão do sistema.

Depois abra `/cadastro`, crie a clínica (você vira o administrador) e, no Início, use **Carregar dados de exemplo**.

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run dev` / `npm run build` / `npm start` | desenvolver, compilar e rodar a versão compilada (porta 3100) |
| `npm run lint` / `npm run typecheck` | conferir o código |
| `npm test` | testes automáticos (regras do banco e cálculos) |
| `npm run icons` | gerar de novo os ícones do app |

## O que o sistema faz

- **Agenda:** horários por profissional (também de 15 em 15 minutos), bloqueios, retornos, termo de consentimento assinado na tela, lembretes e confirmação do cliente. O site recebe pedidos de agendamento e, **fora do expediente** (por exemplo, das 20:00 às 08:00), já **marca na hora**.
- **Clientes:** ficha completa (dados, endereço, responsável legal, saúde), pacotes e sessões, orçamentos, avaliações e portal do cliente.
- **Estoque e compras:** produtos em ml, g ou unidade, com embalagem (ex.: vidro de 10 ml), consumo padrão por procedimento, controle de uso, pedidos de compra com resposta do administrador e **fornecedores** (contato, compras e histórico de preços pagos).
- **Financeiro:** pagamentos e caixa do dia, caixa e compromissos, contas da empresa, comissões e salários, fechamento do mês e o **resumo do mês para o dono** (faturamento, ticket médio, faltas e estoque baixo, por WhatsApp ou e-mail).
- **Equipe:** convites, ficha do funcionário, avisos, pendências e auditoria.

## Quem acessa o quê

O administrador acessa tudo. Gerente, recepção, profissional e apoio começam **só com o básico** (agenda, extrato, avisos, pendências e perfil); o administrador libera o resto em **Configurações → Permissões por função**. Dinheiro, estoque, procedimentos, configurações e dados de saúde também são protegidos pelas regras do banco, não só pelas telas.

## Variáveis de ambiente

Estão comentadas em `.env.example`. As do Firebase são obrigatórias; `NEXT_PUBLIC_APP_URL` (endereço do site, com https) vale para os links enviados por SMS, para o cartão de compartilhamento e para o Google; as de automação, de exclusão de login (LGPD), de e-mail e de verificação do Google Search Console são opcionais. Na Vercel, configure no painel do projeto.

## Rotinas automáticas (opcional)

- **E-mail do sistema:** crie uma conta no [Resend](https://resend.com), gere uma chave e coloque em `RESEND_API_KEY`. Sem domínio próprio, o remetente padrão entrega só para o e-mail da sua conta no Resend, o que basta para o resumo do dono.
- **Marcação na hora pelo site (fora do expediente):** ligue em **Configurações → Receber pedidos de agendamento pela internet → Marcar na hora**, escolha a hora em que começa e termina (padrão: 20:00 até a abertura) e, se quiser, marque procedimentos como **só por pedido** (em Procedimentos). Dentro da faixa, quem agendar já fica com o horário marcado, nos dias e horários livres; no resto do dia continua sendo pedido para a recepção confirmar. Precisa de acesso do servidor aos dados da clínica: `FIREBASE_SERVICE_ACCOUNT` (ou o login de automação do `.env.example`). Sem isso, o site segue recebendo pedidos normalmente e Configurações avisa.
- **Resumo mensal do dono:** ligue em **Configurações → Resumo mensal do dono**. O envio sai no dia 1, de manhã, pelo agendador do `vercel.json`, que precisa de `CRON_SECRET` na hospedagem e de acesso do servidor aos dados da clínica: configure `FIREBASE_SERVICE_ACCOUNT` (ou o login de automação do `.env.example`). O botão "Enviar o do mês passado agora" testa o e-mail.
- **Aviso de falhas:** com `RESEND_API_KEY` e `ALERT_EMAIL`, uma tela que quebrar manda um e-mail ao responsável. Sem e-mail, o erro continua nos logs da Vercel (procure por `[falha]`).

## Pastas

- `src/app`: telas (área da equipe, site, login e portal do cliente)
- `src/components`: componentes de tela
- `src/lib`: regras de negócio e acesso ao banco (`actions.ts`)
- `database.rules.json`: regras de segurança do banco
- `tests` e `src/**/*.test.ts`: testes
