/** Nivel de acesso ao sistema. O cargo exibido (Doutor(a), Faxineira...) e separado: ver `jobTitle`. */
/** `admin` libera pessoas e muda acessos; `gerente` tem acesso a todo o sistema, menos essas liberacoes. */
export type Role = "admin" | "gerente" | "profissional" | "recepcao" | "apoio";

/** Acesso a todo o sistema (financeiro, procedimentos, configuracoes...). Liberar pessoas e so do `admin`. */
export const hasFullAccess = (role: Role): boolean => role === "admin" || role === "gerente";

export type WithId<T> = T & { id: string };

export interface UserProfile {
  name: string;
  email: string;
  clinicId: string;
}

export interface Clinic {
  name: string;
  ownerId: string;
  /** "HH:mm" */
  openTime: string;
  closeTime: string;
  /** Intervalo da grade da agenda, multiplo de 15. */
  slotMinutes: number;
  /** 0 = domingo ... 6 = sabado */
  workDays: number[];
  /** Aceita pedidos de agendamento pela pagina publica (/agendar). */
  publicBooking?: boolean;
  /** Sinal exigido para reservar, em % do valor do procedimento (0 = sem sinal). */
  depositPct?: number;
  /** Sinal (%) exigido de clientes que ja faltaram, mesmo quando o sinal geral e 0. */
  noShowDepositPct?: number;
  /** Meta de receita do mes, em centavos. */
  monthlyGoal?: number;
  /** Chave Pix para cobrar sinal e saldo por QR Code / copia e cola. */
  pixKey?: string;
  pixName?: string;
  pixCity?: string;
  /** Taxas da maquininha (% sobre o valor): debito, credito a vista e credito em 2-6x e 7-12x. */
  cardFees?: { debito?: number; credito1?: number; credito2a6?: number; credito7a12?: number };
  /** Dias para o debito cair na conta (padrao 1). */
  cardDebitDays?: number;
  /** Dias entre as parcelas do credito, a partir do pagamento (padrao 30). */
  cardCreditDays?: number;
  createdAt: number;
}

/** Copia publica (legivel sem login) do que o cliente precisa para pedir um horario. Mantida pelo admin. */
export interface PublicBooking {
  enabled: boolean;
  name: string;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  workDays?: number[];
  depositPct?: number;
  pixKey?: string;
  pixName?: string;
  pixCity?: string;
  procedures?: Record<string, { name: string; category?: string; durationMin: number; price: number; description?: string; resourceIds?: string[]; photoUrl?: string; beforeAfterUrl?: string }>;
  professionals?: Record<string, { name: string; jobTitle?: string }>;
  /** Bloqueios de agenda que ainda valem (sem o motivo, que e interno). */
  timeOff?: { professionalId: string; startDate: string; endDate?: string; start?: string; end?: string; weekdays?: number[] }[];
}

export interface Member {
  name: string;
  email: string;
  /** Celular para receber SMS (agenda do dia, avisos). */
  phone?: string;
  /** "yyyy-MM-dd" (obrigatoria no cadastro de novos funcionarios). */
  birthDate?: string;
  role: Role;
  /** Cargo livre exibido na equipe e na agenda (ex.: "Doutor(a)", "Faxineira"). */
  jobTitle?: string;
  /** Aparece na agenda e recebe agendamentos. Quando ausente, vale o padrao do acesso (ver `attends`). */
  attends?: boolean;
  /** Pode enviar pendencias para outras pessoas da equipe. O admin sempre pode; os demais so se ele liberar. */
  canAssign?: boolean;
  active: boolean;
  /** Percentual de comissao sobre procedimentos concluidos (0-100). */
  commissionPct: number;
  inviteCode?: string;
  /** Cadastrado direto pelo administrador, sem login no sistema (aparece na agenda, comissoes e SMS). */
  noLogin?: boolean;
  /** Id do cadastro sem login que esta pessoa substitui (veio pelo convite de acesso); o administrador une os dois. */
  replaces?: string;
  /** Desenho escolhido como avatar (ver `avatars.ts`). A foto, quando existe, fica em `memberPhotos/{uid}` e vale mais. */
  avatar?: string;
  /** Endereco (editado pela propria pessoa em "Meu perfil"). */
  address?: Address;
  /** Contato de emergencia. */
  emergency?: { name?: string; phone?: string; relation?: string };
  /** Chave Pix para receber a comissao. */
  pixKey?: string;
  /** Registro no conselho profissional (ex.: "CRBM 12345"). */
  registry?: string;
  /** Apresentacao curta e especialidades. */
  bio?: string;
  profileUpdatedAt?: number;
  joinedAt: number;
}

export interface Address {
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  /** UF, duas letras. */
  state?: string;
}

export interface Invite {
  clinicId: string;
  clinicName: string;
  role: Role;
  jobTitle?: string;
  /** Dados da pessoa convidada, usados para preencher o cadastro e enviar o SMS. */
  name?: string;
  email?: string;
  phone?: string;
  /** Funcionario ja cadastrado sem login que este convite vai transformar em acesso ao sistema. */
  memberId?: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
}

export interface Client {
  name: string;
  /** uid da conta do cliente (portal) vinculada a esta ficha. */
  uid?: string;
  phone: string;
  email?: string;
  birthDate?: string;
  /** "Como nos conheceu?" (Instagram, indicacao, Google...). */
  source?: string;
  notes?: string;
  createdAt: number;
}

export interface Procedure {
  name: string;
  category: string;
  durationMin: number;
  /** Centavos. */
  price: number;
  /** productId -> quantidade consumida por atendimento. */
  materials?: Record<string, number>;
  /** Texto publico da pagina do procedimento (o que e, para quem serve, o que esperar). */
  description?: string;
  /** Salas/equipamentos (resources/{id}) que o atendimento ocupa: dois atendimentos nao usam o mesmo recurso ao mesmo tempo. */
  resourceIds?: string[];
  /** Foto do procedimento (link https de uma imagem) mostrada nos cartoes do agendamento online. */
  photoUrl?: string;
  /** Imagem de antes e depois (link https), mostrada ao escolher o procedimento no agendamento online. */
  beforeAfterUrl?: string;
  active: boolean;
}

export interface Product {
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  /** Custo unitario em centavos. */
  cost: number;
  supplier?: string;
  /** Grupo do estoque (ex.: "Descartáveis e EPI", "Facial", "Limpeza e copa"). */
  category?: string;
  /** Codigo de barras (leitura pela camera). */
  barcode?: string;
  /** Lote e validade ("yyyy-MM-dd") para alertar produtos perto de vencer. */
  lot?: string;
  expiryDate?: string;
}

export type MovementType = "entrada" | "saida" | "ajuste";

export interface StockMovement {
  productId: string;
  productName: string;
  type: MovementType;
  /** Sempre positivo para entrada/saida; em ajuste e o novo saldo. */
  quantity: number;
  reason: string;
  appointmentId?: string;
  purchaseId?: string;
  userId: string;
  userName: string;
  createdAt: number;
}

export type AppointmentStatus = "agendado" | "confirmado" | "concluido" | "cancelado" | "faltou";

export type PaymentMethod = "pix" | "credito" | "debito" | "dinheiro";

export interface Appointment {
  /** "yyyy-MM-dd" */
  date: string;
  /** "HH:mm" */
  start: string;
  end: string;
  clientId: string;
  clientName: string;
  procedureId: string;
  procedureName: string;
  professionalId: string;
  professionalName: string;
  /** Centavos. */
  price: number;
  status: AppointmentStatus;
  notes?: string;
  paymentMethod?: PaymentMethod;
  /**
   * Situacao do pagamento do atendimento concluido: "pendente" = falta receber (aparece em Pagamentos e alerta o admin).
   * Atendimentos antigos nao tem o campo e sao tratados como pagos.
   */
  paymentStatus?: "pago" | "pendente";
  /** Parcelamento no cartao de credito usado no pagamento (ver `Transaction.installments`). */
  paymentInstallments?: number;
  paymentInstallmentValue?: number;
  /** Quanto ja foi recebido do valor devido (centavos, sem contar o sinal). */
  paidAmount?: number;
  paidAt?: number;
  /** Sessao de um pacote do cliente (clientPackages/{id}): o pagamento foi feito na venda do pacote. */
  packageId?: string;
  /** A equipe ja pediu a avaliacao do atendimento ao cliente. */
  reviewRequested?: boolean;
  /** Dia ("yyyy-MM-dd") do atendimento para o qual o lembrete com link de confirmacao ja foi enviado ao cliente. */
  reminderDate?: string;
  /** Ultimo dia ("yyyy-MM-dd") em que a equipe foi avisada por SMS de que este pagamento esta em aberto. */
  overdueSmsDate?: string;
  /** Conta do cliente (portal) dona deste atendimento; quando existe, o atendimento e espelhado em `portal/{uid}`. */
  clientUid?: string;
  /** Sinal combinado para reservar (centavos). Descontado do pagamento no dia do procedimento. */
  deposit?: number;
  depositPaid?: boolean;
  /** Pedido de agendamento (pagina publica) que originou este atendimento. */
  requestId?: string;
  /** Horario anterior ("yyyy-MM-dd HH:mm") quando o atendimento foi reagendado. */
  rescheduledFrom?: string;
  /** Salas/equipamentos reservados para o atendimento (copiados do procedimento ao agendar). */
  resourceIds?: string[];
  /** Sessao de uma serie (mesmo horario repetido): id do primeiro atendimento da serie. */
  seriesId?: string;
  /** Quando a pessoa chegou na clinica (marcado pela recepcao, em milissegundos). */
  arrivedAt?: number;
  /** Quando o atendimento comecou de fato (milissegundos). */
  startedAt?: number;
  /** Desconto dado no pagamento (centavos) e o motivo. */
  discount?: number;
  discountReason?: string;
  /** Comissao do profissional em centavos, gravada na conclusao. */
  commission?: number;
  createdBy: string;
  createdAt: number;
  completedAt?: number;
}

export type TransactionType = "receita" | "despesa";
export type TransactionStatus = "pago" | "pendente" | "estornado";

export interface Transaction {
  type: TransactionType;
  category: string;
  description: string;
  /** Centavos, sempre positivo. */
  amount: number;
  /** "yyyy-MM-dd" */
  date: string;
  status: TransactionStatus;
  method?: PaymentMethod;
  appointmentId?: string;
  purchaseId?: string;
  /** Tem foto do recibo guardada em `receipts/{id}` (obrigatoria ao registrar dinheiro recebido). */
  receipt?: boolean;
  /** Cartao de credito parcelado: em quantas vezes (2 ou mais) e o valor de cada parcela, em centavos. Ausente = a vista. */
  installments?: number;
  installmentValue?: number;
  /** Taxa da maquininha descontada deste recebimento no cartao, em centavos (calculada pelas taxas das Configuracoes). */
  fee?: number;
  /** Estorno (status "estornado"): quem, quando e por que. O lancamento fica no historico, mas nao conta nos totais. */
  reversal?: { at: number; by: string; byName: string; reason: string };
  createdBy: string;
  createdAt: number;
}

/** Foto do recibo de um pagamento (JPEG em data URL), guardada a parte para nao pesar a lista de lancamentos. */
export interface Receipt {
  image: string;
  transactionId: string;
  /** Centavos informados no pagamento. */
  amount: number;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

export type NoticePriority = "info" | "importante" | "urgente";

export interface Notice {
  title: string;
  body: string;
  priority: NoticePriority;
  pinned: boolean;
  authorId: string;
  authorName: string;
  createdAt: number;
  /** uid -> timestamp da leitura */
  readBy?: Record<string, number>;
  /** Quando o aviso e para funcionarios escolhidos: uid -> true. Ausente = toda a equipe. */
  recipients?: Record<string, true>;
}

export interface PurchaseItem {
  /** Ausente quando o item ainda nao existe no estoque. */
  productId?: string;
  name: string;
  quantity: number;
  /** Centavos. */
  unitCost: number;
}

export type PurchaseStatus = "pendente" | "aprovada" | "rejeitada" | "recebida";
export type Urgency = "baixa" | "media" | "alta";

export interface Purchase {
  items: PurchaseItem[];
  justification: string;
  urgency: Urgency;
  status: PurchaseStatus;
  /** Centavos. */
  total: number;
  requestedBy: string;
  requestedByName: string;
  createdAt: number;
  decidedByName?: string;
  decidedAt?: number;
  decisionNote?: string;
  receivedAt?: number;
}

export type BookingStatus = "novo" | "contatado" | "confirmado" | "recusado";

/** Pedido de horario enviado pelo proprio cliente na pagina publica. A recepcao confirma por contato. */
export interface BookingRequest {
  name: string;
  /** Preenchido quando o pedido vem de um cliente logado no portal. */
  clientUid?: string;
  phone: string;
  email?: string;
  notes?: string;
  /** "Como nos conheceu?" */
  source?: string;
  /** Versao da politica de privacidade aceita (LGPD). */
  consentVersion?: string;
  procedureId: string;
  procedureName: string;
  durationMin: number;
  /** Centavos, conforme o preco publicado (a recepcao confere ao confirmar). */
  price: number;
  professionalId?: string;
  professionalName?: string;
  date: string;
  start: string;
  end: string;
  depositPct?: number;
  depositAmount?: number;
  status: BookingStatus;
  createdAt: number;
  appointmentId?: string;
  handledByName?: string;
  handledAt?: number;
  staffNote?: string;
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  novo: "Novo",
  contatado: "Em contato",
  confirmado: "Confirmado",
  recusado: "Recusado",
};

export type IntakeStatus = "enviado" | "preenchido" | "cadastrado";

export interface IntakeResponse {
  name: string;
  phone: string;
  email?: string;
  birthDate?: string;
  notes?: string;
  consent: true;
  consentVersion?: string;
  filledAt: number;
}

/** Ficha de pre-cadastro enviada por SMS. O token na URL e o "segredo" que da acesso a esta ficha. */
export interface IntakeLink {
  name: string;
  phone: string;
  email?: string;
  clinicName: string;
  status: IntakeStatus;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  clientId?: string;
  response?: IntakeResponse;
}

/** Cadastro feito pelo proprio cliente (Google ou e-mail). Sem liberacao do admin, so ve o portal dele. */
export interface Account {
  name: string;
  email: string;
  phone?: string;
  provider: "google" | "senha";
  photoUrl?: string;
  /** Ficha de cliente (clients/{id}) vinculada pela equipe. */
  clientId?: string;
  /** "yyyy-MM-dd" */
  birthDate?: string;
  /** Versao da politica de privacidade aceita no cadastro (LGPD). */
  consentVersion?: string;
  /** "Como nos conheceu?" */
  source?: string;
  createdAt: number;
}

/** Recorte de um atendimento que o cliente pode ver (sem comissao nem observacoes internas). */
export interface PortalAppointment {
  date: string;
  start: string;
  end: string;
  procedureName: string;
  professionalName: string;
  price: number;
  status: AppointmentStatus;
  deposit?: number;
  depositPaid?: boolean;
}

export interface ChatThread {
  clientName: string;
  lastText: string;
  lastAt: number;
  unreadStaff?: number;
  unreadClient?: number;
}

export interface ChatMessage {
  from: "cliente" | "equipe";
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

/** Primeira tela de cada acesso ao entrar: recepcao e profissionais comecam pela agenda; a gestao pelo Inicio. */
export function homeFor(role: Role): string {
  return role === "recepcao" ? "/balcao" : role === "profissional" ? "/agenda" : "/dashboard";
}

/** Quem recebe um aviso: toda a equipe, funcionarios escolhidos, so os clientes (portal) ou equipe e clientes. */
export type NoticeAudience = "equipe" | "selecionados" | "clientes" | "todos";

export const AUDIENCE_LABEL: Record<NoticeAudience, string> = {
  equipe: "Toda a equipe",
  selecionados: "Funcionários específicos",
  clientes: "Todos os clientes",
  todos: "Equipe e clientes",
};

/**
 * Um aviso com destinatarios escolhidos so aparece para eles, para quem publicou e para a gestao (que precisa acompanhar).
 * E uma regra de exibicao: nao esconde o dado de quem tem acesso total ao banco.
 */
/** O aviso e dirigido a esta pessoa (sem destinatarios escolhidos = toda a equipe)? Usado nos SMS e nos contadores. */
export function noticeIsFor(notice: { recipients?: Record<string, true> }, uid: string): boolean {
  return !notice.recipients || notice.recipients[uid] === true;
}

export function noticeVisible(notice: { recipients?: Record<string, true>; authorId?: string }, uid: string, manages: boolean): boolean {
  return !notice.recipients || manages || notice.authorId === uid || notice.recipients[uid] === true;
}

/** Aviso publicado para os clientes: aparece no portal deles. */
export interface ClientNotice {
  title: string;
  body: string;
  priority: NoticePriority;
  pinned: boolean;
  authorName: string;
  createdAt: number;
}

export type PendingPriority = "normal" | "urgente";

/**
 * Pendencia: mensagem dirigida a UMA pessoa da equipe, que precisa confirmar com "Estou ciente".
 * `seenAt` (visualizou) e `ackAt` (ciente) sao gravados no banco com a hora do servidor.
 */
export interface Pending {
  title: string;
  body: string;
  priority: PendingPriority;
  fromUid: string;
  fromName: string;
  createdAt: number;
  seenAt?: number;
  ackAt?: number;
}

export type NotificationType = "agenda" | "aviso" | "compra" | "estoque" | "pendencia" | "pagamento";

export interface AppNotification {
  title: string;
  body: string;
  type: NotificationType;
  href: string;
  createdAt: number;
  read: boolean;
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  profissional: "Profissional",
  recepcao: "Recepção",
  apoio: "Apoio",
};

export const ROLE_HELP: Record<Role, string> = {
  admin: "Acesso total, inclusive liberar pessoas para a equipe e definir os acessos de cada um.",
  gerente: "Acesso a todo o sistema (financeiro, procedimentos, configurações), exceto liberar pessoas e mudar acessos: isso só o administrador faz.",
  profissional: "Atende clientes: agenda, clientes, estoque, compras e avisos.",
  recepcao: "Agenda, chat, clientes, estoque, compras e avisos.",
  apoio: "Só avisos e solicitação de compras. Não vê clientes nem agenda.",
};

/** Cargos sugeridos. O campo aceita qualquer texto; ao escolher um destes, o acesso sugerido e aplicado. */
export const JOB_TITLES: { title: string; role: Role }[] = [
  { title: "Doutor(a)", role: "profissional" },
  { title: "Esteticista", role: "profissional" },
  { title: "Biomédico(a)", role: "profissional" },
  { title: "Dermatologista", role: "profissional" },
  { title: "Fisioterapeuta", role: "profissional" },
  { title: "Massoterapeuta", role: "profissional" },
  { title: "Cabeleireiro(a)", role: "profissional" },
  { title: "Manicure", role: "profissional" },
  { title: "Depilador(a)", role: "profissional" },
  { title: "Técnico(a) de enfermagem", role: "profissional" },
  { title: "Recepcionista", role: "recepcao" },
  { title: "Auxiliar administrativo", role: "recepcao" },
  { title: "Gerente", role: "gerente" },
  { title: "Faxineira", role: "apoio" },
  { title: "Auxiliar de serviços gerais", role: "apoio" },
  { title: "Copeira", role: "apoio" },
  { title: "Estoquista", role: "apoio" },
];

export function jobPreset(title: string) {
  const wanted = title.trim().toLowerCase();
  return JOB_TITLES.find((item) => item.title.toLowerCase() === wanted);
}

/** Padrao de "aparece na agenda" para um acesso recem-definido. */
export function defaultAttends(role: Role): boolean {
  return role === "profissional";
}

/** Registros antigos nao tem `attends`: administradores e profissionais atendiam. */
export function attends(member: Pick<Member, "role" | "attends">): boolean {
  return member.attends ?? (member.role === "admin" || member.role === "profissional");
}

export function memberTitle(member: Pick<Member, "role" | "jobTitle">): string {
  return member.jobTitle || ROLE_LABEL[member.role];
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  concluido: "Concluído",
  cancelado: "Cancelado",
  faltou: "Faltou",
};

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  pix: "Pix",
  credito: "Cartão de crédito",
  debito: "Cartão de débito",
  dinheiro: "Dinheiro",
};

export const PURCHASE_STATUS_LABEL: Record<PurchaseStatus, string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
  recebida: "Recebida",
};

/** Opcoes de "Como nos conheceu?" (cadastro de clientes, pedido de agendamento e QR Code). */
export const SOURCE_OPTIONS = ["Instagram", "Google", "Indicação de amiga(o)", "Facebook", "Passei em frente à clínica", "WhatsApp", "QR Code", "Outro"] as const;

export type ConfirmChoice = "confirmar" | "remarcar" | "cancelar";

/** Link de 1 toque enviado ao cliente (lembrete) para confirmar, remarcar ou cancelar. O token na URL e o "segredo". */
export interface ConfirmLink {
  appointmentId: string;
  clinicName: string;
  clientName: string;
  procedureName: string;
  professionalName: string;
  date: string;
  start: string;
  /** enviado -> o cliente respondeu (respondido) -> a equipe aplicou no atendimento (aplicado). */
  status: "enviado" | "respondido" | "aplicado";
  response?: { choice: ConfirmChoice; at: number };
  createdBy: string;
  createdAt: number;
  expiresAt: number;
}

/** Pedido de vaga quando nao havia horario livre; a equipe avisa quando abrir. */
export interface WaitlistEntry {
  name: string;
  phone: string;
  procedureId: string;
  procedureName: string;
  /** Dia que o cliente queria ("yyyy-MM-dd"). */
  desiredDate?: string;
  notes?: string;
  status: "aguardando" | "avisado" | "agendado" | "removido";
  consentVersion?: string;
  createdAt: number;
}

/** Caixa do dia de uma pessoa (recepcao): abertura com troco, fechamento com a contagem do dinheiro. Chave: "yyyy-MM-dd_uid". */
export interface CashDay {
  openedBy: string;
  openedByName: string;
  openedAt: number;
  /** Troco inicial na gaveta, em centavos. */
  openingFloat: number;
  closedAt?: number;
  closedByName?: string;
  /** Centavos que deveriam estar na gaveta (troco + dinheiro recebido). */
  expectedCash?: number;
  /** Centavos contados no fechamento. */
  countedCash?: number;
  /** Contado menos esperado (centavos): negativo = falta, positivo = sobra. */
  difference?: number;
  /** Explicacao obrigatoria quando ha diferenca. */
  justification?: string;
  /** Quantas vezes a pessoa recontou o dinheiro depois de ver a diferenca. */
  recounts?: number;
  notes?: string;
  /** Sangrias (dinheiro tirado da gaveta) e suprimentos (dinheiro colocado), com motivo. */
  movements?: Record<string, CashMovement>;
}

export interface CashMovement {
  type: "sangria" | "suprimento";
  /** Centavos, sempre positivo. */
  amount: number;
  reason: string;
  at: number;
  by: string;
  byName?: string;
}

/** Passo do ciclo de um atendimento (linha do tempo / dossie). */
export interface AppointmentEvent {
  at: number;
  by: string;
  byName: string;
  /** agendado, confirmado, confirmado_link, chegou, chegada_desfeita, iniciado, reagendado, concluido, pagamento, sinal, estoque, estorno, cancelado, faltou... */
  type: string;
  detail?: string;
  /** Lancamento financeiro ligado ao passo (para abrir o recibo). */
  txId?: string;
}

/** Item enviado para a lixeira em vez de ser apagado de vez. Guarda o registro inteiro para restaurar. */
export interface TrashItem {
  collection: string;
  itemId: string;
  label?: string;
  deletedAt: number;
  deletedBy: string;
  deletedByName?: string;
  reason?: string;
  data: Record<string, unknown>;
}

export type BillCategory = "luz" | "agua" | "internet" | "telefone" | "aluguel" | "salario" | "impostos" | "outros";

export const BILL_CATEGORY_LABEL: Record<BillCategory, string> = {
  luz: "Luz",
  agua: "Água",
  internet: "Internet",
  telefone: "Telefone",
  aluguel: "Aluguel",
  salario: "Salário",
  impostos: "Impostos",
  outros: "Outros",
};

/** Conta da empresa (fixa ou avulsa): luz, agua, aluguel, salario de alguem da equipe... */
export interface Bill {
  name: string;
  category: BillCategory;
  /** Valor previsto, em centavos. */
  amount: number;
  /** "yyyy-MM-dd": 1o vencimento (ou o unico, se nao se repete). */
  startDate: string;
  endDate?: string;
  recurrence?: "none" | "monthly";
  /** Dia do mes do vencimento (1-31) nas contas mensais. */
  dueDay?: number;
  /** Salario: a pessoa da equipe. */
  memberId?: string;
  memberName?: string;
  notes?: string;
  active: boolean;
  createdBy?: string;
  createdAt?: number;
}

/** Pagamento de uma conta num mes. Chave: `${billId}_${yyyy-MM}`. */
export interface BillPayment {
  billId: string;
  month: string;
  dueDate?: string;
  amount: number;
  paidAt: number;
  paidDate?: string;
  paidBy: string;
  paidByName?: string;
  method?: string;
  note?: string;
  transactionId?: string;
}

export interface QuoteItem {
  procedureId: string;
  name: string;
  durationMin: number;
  /** Centavos. */
  price: number;
}

/** Orcamento enviado ao cliente por link. Se aprovado, a recepcao agenda com o sinal. */
export interface Quote {
  clinicName: string;
  clientId?: string;
  clientName: string;
  phone?: string;
  items: QuoteItem[];
  /** Centavos (soma dos itens menos o desconto). */
  total: number;
  discount?: number;
  /** Sinal combinado para reservar o horario, em centavos. */
  depositAmount?: number;
  validUntil: number;
  status: "enviado" | "aprovado" | "recusado" | "agendado" | "cancelado";
  notes?: string;
  response?: { choice: "aprovar" | "recusar"; at: number; note?: string };
  /** procedureId -> id do atendimento criado. */
  scheduled?: Record<string, string>;
  createdBy: string;
  createdByName?: string;
  createdAt: number;
}

/** Entrada no registro de acessos (so o administrador le). */
export interface AccessEntry {
  at: number;
  userId: string;
  userName: string;
  kind: "login" | "ficha";
  target?: string;
  clientId?: string;
  device?: string;
  location?: string;
  ip?: string;
  sessionId?: string;
}

/** Sessao (aparelho) de um funcionario. `revokedAt` derruba a sessao na hora. */
export interface SessionRecord {
  startedAt: number;
  lastSeenAt: number;
  device: string;
  location?: string;
  ip?: string;
  revokedAt?: number;
  revokedBy?: string;
  revokedByName?: string;
}

/** Item da rotina do dia marcado como feito. */
export interface DayTask {
  by: string;
  byName: string;
  at: number;
}

/** Pedido de avaliacao enviado ao cliente depois do atendimento. O token na URL e o "segredo". */
export interface ReviewLink {
  appointmentId: string;
  clinicName: string;
  clientName: string;
  procedureName: string;
  professionalName: string;
  date: string;
  status: "enviado" | "respondido";
  response?: {
    /** 1 a 5 estrelas. */
    rating: number;
    comment?: string;
    /** O cliente autorizou exibir a avaliacao (so o primeiro nome) no site. */
    publicOk: boolean;
    at: number;
  };
  /** Ja publicada no site pela administracao. */
  published?: boolean;
  /** A equipe ja tratou uma avaliacao baixa. */
  handled?: boolean;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
}

/** Depoimento exibido no site (publico). Gravado pela administracao a partir de uma avaliacao autorizada pelo cliente. */
export interface PublicReview {
  name: string;
  rating: number;
  comment?: string;
  procedureName: string;
  createdAt: number;
}

/** Pacote de sessoes a venda (ex.: 10 sessoes de depilacao). Gerenciado pela administracao. */
export interface ServicePackage {
  name: string;
  procedureId: string;
  procedureName: string;
  sessions: number;
  /** Centavos, valor do pacote inteiro. */
  price: number;
  validityDays: number;
  active: boolean;
}

/** Pacote vendido a um cliente, com o saldo de sessoes. */
export interface ClientPackage {
  clientId: string;
  clientName: string;
  packageName: string;
  procedureId: string;
  procedureName: string;
  total: number;
  used: number;
  price: number;
  soldAt: number;
  expiresAt: number;
  soldBy: string;
}

/** Registro de auditoria: quem fez o que (alteracoes importantes). So administracao le; ninguem edita nem apaga. */
export interface AuditEntry {
  at: number;
  userId: string;
  userName: string;
  action: string;
  target: string;
  detail?: string;
  /** Area do sistema (Clientes, Financeiro, Agenda...), para filtrar a consulta. */
  area?: string;
}

/** Areas da auditoria, na ordem do filtro. */
export const AUDIT_AREAS = ["Clientes", "Agenda", "Financeiro", "Estoque", "Equipe", "Configurações", "Privacidade", "Comunicação", "Outros"] as const;

/** Pedido de privacidade (LGPD) feito pelo cliente no portal. */
export interface PrivacyRequest {
  uid: string;
  name: string;
  email: string;
  type: "exclusao" | "correcao" | "acesso";
  note?: string;
  status: "aberto" | "atendido";
  createdAt: number;
  handledByName?: string;
  handledAt?: number;
}
