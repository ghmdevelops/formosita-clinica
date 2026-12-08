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
  procedures?: Record<string, { name: string; category?: string; durationMin: number; price: number; description?: string }>;
  professionals?: Record<string, { name: string; jobTitle?: string }>;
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
  joinedAt: number;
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
  /** Comissao do profissional em centavos, gravada na conclusao. */
  commission?: number;
  createdBy: string;
  createdAt: number;
  completedAt?: number;
}

export type TransactionType = "receita" | "despesa";
export type TransactionStatus = "pago" | "pendente";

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

/** Quem recebe um aviso: so a equipe, so os clientes (portal) ou os dois. */
export type NoticeAudience = "equipe" | "clientes" | "todos";

export const AUDIENCE_LABEL: Record<NoticeAudience, string> = {
  equipe: "Toda a equipe",
  clientes: "Todos os clientes",
  todos: "Equipe e clientes",
};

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
  notes?: string;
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
}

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
