/**
 * Operacoes de dominio. Tudo que mexe em mais de um no usa `update()` multi-caminho,
 * que o Realtime Database aplica de forma atomica: ou grava tudo, ou nada.
 */
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { equalTo, get, increment, orderByChild, push, query, ref, remove, serverTimestamp, set, update } from "firebase/database";
import type { Session } from "@/components/auth-provider";
import { amountDue, commissionFor, installmentsError, type Installments } from "./finance";
import { firebase } from "./firebase";
import { formatMoney, toISODate } from "./format";
import { addMinutes, lockKeys, toMinutes } from "./schedule";
import { defaultAttends } from "./types";
import type {
  Account,
  AppNotification,
  Appointment,
  AppointmentStatus,
  BookingStatus,
  CashDay,
  Client,
  ClientNotice,
  ClientPackage,
  Clinic,
  ConfirmLink,
  IntakeLink,
  Invite,
  Member,
  MovementType,
  Notice,
  NoticeAudience,
  NoticePriority,
  PaymentMethod,
  Pending,
  PendingPriority,
  PortalAppointment,
  PrivacyRequest,
  Procedure,
  Product,
  PublicReview,
  Purchase,
  PurchaseItem,
  ReviewLink,
  Role,
  ServicePackage,
  StockMovement,
  Transaction,
  Urgency,
  UserProfile,
  WithId,
} from "./types";

type Updates = Record<string, unknown>;

const db = () => firebase().db;
const newKey = (path: string) => push(ref(db(), path)).key as string;

/** O Realtime Database rejeita `undefined`; removemos campos opcionais vazios antes de gravar. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== "")) as T;
}

/* ---------------------------------- CRUD generico ---------------------------------- */

export async function saveItem<T extends object>(path: string, id: string | null, data: T): Promise<string> {
  const key = id ?? newKey(path);
  await set(ref(db(), `${path}/${key}`), compact(data));
  return key;
}

/** Atualiza so os campos informados; `null` apaga o campo. */
export async function patchItem(path: string, data: Record<string, unknown>): Promise<void> {
  await update(ref(db(), path), data);
}

export async function removeItem(path: string): Promise<void> {
  await remove(ref(db(), path));
}

/** Cadastro rapido de cliente, usado pelo formulario da agenda e pelo chat. `uid` liga a ficha a uma conta do portal. */
export async function createClient(
  session: Session,
  name: string,
  phone: string,
  uid?: string,
  extra: { birthDate?: string; source?: string } = {},
): Promise<WithId<Client>> {
  const client: Client = {
    name,
    phone,
    ...(uid ? { uid } : {}),
    ...(extra.birthDate ? { birthDate: extra.birthDate } : {}),
    ...(extra.source ? { source: extra.source } : {}),
    createdAt: Date.now(),
  };
  const id = await saveItem(`${session.base}/clients`, null, client);
  if (uid) await patchItem(`${session.base}/accounts/${uid}`, { clientId: id });
  return { ...client, id };
}

/* ------------------- Portal do cliente: espelho dos atendimentos dele ------------------- */

/** Recorte do atendimento que o cliente pode ver (sem comissao nem observacoes internas). */
function portalFields(a: Pick<Appointment, "date" | "start" | "end" | "procedureName" | "professionalName" | "price" | "status" | "deposit" | "depositPaid">): PortalAppointment {
  return {
    date: a.date,
    start: a.start,
    end: a.end,
    procedureName: a.procedureName,
    professionalName: a.professionalName,
    price: a.price,
    status: a.status,
    ...(a.deposit ? { deposit: a.deposit, depositPaid: !!a.depositPaid } : {}),
  };
}

/** Acrescenta ao `update()` a copia do campo alterado em portal/{uid}, quando o atendimento pertence a uma conta. */
function mirror(updates: Updates, clientUid: string | undefined, appointmentId: string, fields: Record<string, unknown>) {
  if (!clientUid) return;
  for (const [key, value] of Object.entries(fields)) updates[`portal/${clientUid}/appointments/${appointmentId}/${key}`] = value;
}

/**
 * Vincula a conta de um cliente (portal) a uma ficha: a partir dai os atendimentos dele aparecem no portal.
 * Tambem traz para o portal os atendimentos antigos dessa ficha.
 */
export async function linkAccountToClient(session: Session, accountId: string, client: WithId<Client>) {
  const updates: Updates = {
    [`clients/${client.id}/uid`]: accountId,
    [`accounts/${accountId}/clientId`]: client.id,
  };
  const past = await get(query(ref(db(), `${session.base}/appointments`), orderByChild("clientId"), equalTo(client.id)));
  for (const [id, appointment] of Object.entries((past.val() ?? {}) as Record<string, Appointment>)) {
    updates[`appointments/${id}/clientUid`] = accountId;
    updates[`portal/${accountId}/appointments/${id}`] = portalFields(appointment);
  }
  await update(ref(db(), session.base), updates);
}

/* --------------------------- Contas de clientes e liberacao --------------------------- */

export interface ClientSignup {
  name: string;
  phone?: string;
  clinicId: string;
  provider: Account["provider"];
  photoUrl?: string;
  /** "yyyy-MM-dd" (obrigatorio no cadastro). */
  birthDate: string;
  /** Versao da politica de privacidade aceita (LGPD). */
  consentVersion: string;
  /** "Como nos conheceu?" */
  source?: string;
}

/** Cria o cadastro do cliente: perfil (users) + conta na clinica (accounts). Sem acesso a dados da clinica. */
export async function registerClient(user: { uid: string; email: string }, input: ClientSignup) {
  const account = {
    name: input.name.trim(),
    email: user.email,
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    provider: input.provider,
    ...(input.photoUrl ? { photoUrl: input.photoUrl } : {}),
    birthDate: input.birthDate,
    consentVersion: input.consentVersion,
    ...(input.source ? { source: input.source } : {}),
    createdAt: serverTimestamp(),
  };
  const profile: UserProfile = { name: account.name, email: user.email, clinicId: input.clinicId };
  await update(ref(db()), {
    [`users/${user.uid}`]: profile,
    [`clinics/${input.clinicId}/accounts/${user.uid}`]: account,
  });
}

/**
 * Entrar com a conta Google. No primeiro acesso o cadastro NAO e criado sozinho: a pessoa vai para "Concluir cadastro"
 * (/conta) informar celular e data de nascimento (obrigatorios) e aceitar a politica de privacidade.
 */
export async function continueWithGoogle(): Promise<"entrou" | "precisa-cadastro"> {
  const { auth } = firebase();
  const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
  return (await get(ref(db(), `users/${user.uid}`))).exists() ? "entrou" : "precisa-cadastro";
}

/** O admin libera uma pessoa cadastrada para a equipe: cria o membro com o cargo e o acesso escolhidos. */
export async function releaseAccount(session: Session, account: WithId<Account>, input: { role: Role; jobTitle: string }) {
  const title = input.jobTitle.trim();
  const member: Member = {
    name: account.name,
    email: account.email,
    ...(account.phone ? { phone: account.phone } : {}),
    role: input.role,
    ...(title ? { jobTitle: title } : {}),
    attends: defaultAttends(input.role),
    active: true,
    commissionPct: 0,
    joinedAt: Date.now(),
  };
  await set(ref(db(), `${session.base}/members/${account.id}`), member);
}

/* ------------------------------------ Conversas ------------------------------------ */

export type ChatViewer = "cliente" | "equipe";

/** Envia uma mensagem e atualiza o resumo da conversa (ultima mensagem, nao lidas) na mesma gravacao. */
export async function sendChatMessage(
  base: string,
  threadUid: string,
  viewer: ChatViewer,
  author: { uid: string; name: string },
  clientName: string,
  text: string,
) {
  const clean = text.trim().slice(0, 1000);
  if (!clean) return;
  const id = newKey(`${base}/chatMessages/${threadUid}`);
  await update(ref(db()), {
    [`${base}/chatMessages/${threadUid}/${id}`]: {
      from: viewer,
      authorId: author.uid,
      authorName: author.name,
      text: clean,
      createdAt: serverTimestamp(),
    },
    [`${base}/chats/${threadUid}/clientName`]: clientName,
    [`${base}/chats/${threadUid}/lastText`]: clean.slice(0, 300),
    [`${base}/chats/${threadUid}/lastAt`]: serverTimestamp(),
    [`${base}/chats/${threadUid}/${viewer === "cliente" ? "unreadStaff" : "unreadClient"}`]: increment(1),
  });
}

export async function markChatRead(base: string, threadUid: string, viewer: ChatViewer) {
  await patchItem(`${base}/chats/${threadUid}`, { [viewer === "cliente" ? "unreadClient" : "unreadStaff"]: 0 });
}

/* ------------------------------ Cadastro, clinica e equipe ------------------------------ */

const DEFAULT_CLINIC = { openTime: "08:00", closeTime: "19:00", slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] };

export async function registerClinic(user: { uid: string; email: string }, name: string, clinicName: string, phone = "", birthDate = "") {
  const clinicId = newKey("clinics");
  const now = Date.now();
  const clinic: Clinic = { ...DEFAULT_CLINIC, name: clinicName, ownerId: user.uid, createdAt: now };
  const member: Member = {
    name,
    email: user.email,
    ...(phone ? { phone } : {}),
    ...(birthDate ? { birthDate } : {}),
    role: "admin",
    attends: true,
    active: true,
    commissionPct: 0,
    joinedAt: now,
  };
  const profile: UserProfile = { name, email: user.email, clinicId };
  await update(ref(db()), {
    [`clinics/${clinicId}/info`]: clinic,
    [`clinics/${clinicId}/members/${user.uid}`]: member,
    [`users/${user.uid}`]: profile,
  });
}

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function joinClinic(user: { uid: string; email: string }, name: string, rawCode: string, phone = "", birthDate = "") {
  const code = normalizeInviteCode(rawCode);
  if (!/^[A-Z0-9-]{6,20}$/.test(code)) throw new Error("Código de convite inválido.");
  const snap = await get(ref(db(), `invites/${code}`));
  const invite = snap.val() as Invite | null;
  if (!invite) throw new Error("Convite não encontrado. Confira o código com o administrador.");
  if (invite.expiresAt < Date.now()) throw new Error("Este convite expirou. Peça um novo ao administrador.");
  const contact = phone || invite.phone;
  const member: Member = {
    name,
    email: user.email,
    ...(contact ? { phone: contact } : {}),
    ...(birthDate ? { birthDate } : {}),
    role: invite.role,
    ...(invite.jobTitle ? { jobTitle: invite.jobTitle } : {}),
    attends: defaultAttends(invite.role),
    active: true,
    commissionPct: 0,
    inviteCode: code,
    joinedAt: Date.now(),
  };
  const profile: UserProfile = { name, email: user.email, clinicId: invite.clinicId };
  await update(ref(db()), {
    [`clinics/${invite.clinicId}/members/${user.uid}`]: member,
    [`users/${user.uid}`]: profile,
  });
}

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_DAYS = 7;

export interface InvitePrefill {
  name?: string;
  email?: string;
  phone?: string;
}

/** Convite para a equipe. Nome, e-mail e celular sao opcionais e preenchem o cadastro de quem recebe o link. */
export async function createInvite(session: Session, role: Role, jobTitle = "", prefill: InvitePrefill = {}): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]);
  const code = `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
  const now = Date.now();
  const title = jobTitle.trim();
  const who = {
    ...(title ? { jobTitle: title } : {}),
    ...(prefill.name?.trim() ? { name: prefill.name.trim() } : {}),
    ...(prefill.email?.trim() ? { email: prefill.email.trim() } : {}),
    ...(prefill.phone?.trim() ? { phone: prefill.phone.trim() } : {}),
  };
  const expiresAt = now + INVITE_DAYS * 24 * 60 * 60 * 1000;
  const invite: Invite = {
    clinicId: session.clinicId,
    clinicName: session.clinic.name,
    role,
    ...who,
    createdBy: session.uid,
    createdAt: now,
    expiresAt,
  };
  await update(ref(db()), {
    [`invites/${code}`]: invite,
    [`${session.base}/invites/${code}`]: { role, ...who, createdAt: now, expiresAt },
  });
  return code;
}

export async function revokeInvite(session: Session, code: string) {
  await update(ref(db()), { [`invites/${code}`]: null, [`${session.base}/invites/${code}`]: null });
}

/* ----------------------------------- Notificacoes ----------------------------------- */

type NotificationInput = Pick<AppNotification, "title" | "body" | "type" | "href">;

/** Notificacao e efeito colateral: falhar aqui nunca deve desfazer a operacao principal. */
export async function notify(session: Session, uids: string[], input: NotificationInput, includeSelf = false) {
  const targets = [...new Set(uids)].filter((uid) => includeSelf || uid !== session.uid);
  if (!targets.length) return;
  const updates: Updates = {};
  for (const uid of targets) {
    const notification: AppNotification = { ...input, createdAt: Date.now(), read: false };
    updates[`notifications/${uid}/${newKey(`${session.base}/notifications/${uid}`)}`] = notification;
  }
  try {
    await update(ref(db(), session.base), updates);
  } catch (error) {
    console.warn("Falha ao enviar notificações", error);
  }
}

/* -------------------------------------- Agenda -------------------------------------- */

export interface AppointmentInput {
  date: string;
  start: string;
  client: WithId<Client>;
  procedure: WithId<Procedure>;
  professional: WithId<Member>;
  notes?: string;
  /** Sinal combinado (centavos). Descontado do pagamento ao concluir o atendimento. */
  deposit?: number;
  /** Pedido da pagina publica que esta sendo confirmado: e marcado como confirmado na mesma gravacao. */
  requestId?: string;
  /** Conta do cliente que fez o pedido (portal): o atendimento passa a aparecer para ele. */
  requestClientUid?: string;
  /** Usa uma sessao deste pacote do cliente (clientPackages/{id}); o saldo baixa ao concluir. */
  packageId?: string;
}

export class SlotTakenError extends Error {
  constructor() {
    super("Este horário acabou de ser reservado. Escolha outro horário.");
  }
}

export async function createAppointment(session: Session, input: AppointmentInput): Promise<string> {
  const { date, start, client, procedure, professional } = input;
  const end = addMinutes(start, procedure.durationMin);
  const keys = lockKeys({ start, end });
  const locksPath = `${session.base}/slots/${date}/${professional.id}`;

  const taken = (await get(ref(db(), locksPath))).val() as Record<string, string> | null;
  if (taken && keys.some((key) => key in taken)) throw new SlotTakenError();

  // Pedido de um cliente logado: liga a conta dele a esta ficha (e traz o historico antigo para o portal).
  if (input.requestClientUid && !client.uid) await linkAccountToClient(session, input.requestClientUid, client);
  const clientUid = client.uid ?? input.requestClientUid;

  const id = newKey(`${session.base}/appointments`);
  const appointment: Appointment = compact({
    date,
    start,
    end,
    clientId: client.id,
    clientName: client.name,
    procedureId: procedure.id,
    procedureName: procedure.name,
    professionalId: professional.id,
    professionalName: professional.name,
    price: procedure.price,
    status: "agendado",
    notes: input.notes,
    ...(input.deposit && input.deposit > 0 ? { deposit: input.deposit, depositPaid: false } : {}),
    requestId: input.requestId,
    ...(input.packageId ? { packageId: input.packageId } : {}),
    clientUid,
    createdBy: session.uid,
    createdAt: Date.now(),
  });
  const updates: Updates = { [`appointments/${id}`]: appointment };
  if (clientUid) updates[`portal/${clientUid}/appointments/${id}`] = portalFields(appointment);
  if (input.requestId) {
    updates[`bookingRequests/${input.requestId}/status`] = "confirmado";
    updates[`bookingRequests/${input.requestId}/appointmentId`] = id;
    updates[`bookingRequests/${input.requestId}/handledByName`] = session.name;
    updates[`bookingRequests/${input.requestId}/handledAt`] = Date.now();
  }
  // As regras do banco recusam sobrescrever uma trava existente: se duas pessoas
  // reservarem o mesmo horario ao mesmo tempo, so a primeira gravacao e aceita.
  for (const key of keys) updates[`slots/${date}/${professional.id}/${key}`] = id;

  try {
    await update(ref(db(), session.base), updates);
  } catch (error) {
    if (/permission[_ ]denied/i.test(String((error as Error).message))) throw new SlotTakenError();
    throw error;
  }

  await notify(session, [professional.id], {
    title: "Novo agendamento",
    body: `${procedure.name} com ${client.name} em ${date.split("-").reverse().join("/")} às ${start}`,
    type: "agenda",
    href: `/agenda?data=${date}`,
  });
  return id;
}

/** Confirmar, cancelar ou marcar falta. Cancelamento e falta liberam o horario. */
export async function setAppointmentStatus(
  session: Session,
  appointment: WithId<Appointment>,
  status: Exclude<AppointmentStatus, "concluido">,
) {
  const updates: Updates = { [`appointments/${appointment.id}/status`]: status };
  mirror(updates, appointment.clientUid, appointment.id, { status });
  if (status === "cancelado" || status === "faltou") {
    for (const key of lockKeys(appointment)) {
      updates[`slots/${appointment.date}/${appointment.professionalId}/${key}`] = null;
    }
  }
  await update(ref(db(), session.base), updates);
}

/**
 * Reagenda um atendimento (nova data, horario e/ou profissional) em uma unica gravacao: libera as travas
 * antigas e reserva as novas. Falha com SlotTakenError se alguem ocupar o horario no meio do caminho.
 * O atendimento volta para "agendado" (o cliente precisa confirmar de novo). Concluidos nao podem ser reagendados.
 */
export async function rescheduleAppointment(
  session: Session,
  appointment: WithId<Appointment>,
  input: { date: string; start: string; professional: { id: string; name: string } },
) {
  if (appointment.status === "concluido") throw new Error("Atendimento já concluído não pode ser reagendado.");
  const end = addMinutes(input.start, toMinutes(appointment.end) - toMinutes(appointment.start));
  const newKeys = lockKeys({ start: input.start, end });

  const taken = (await get(ref(db(), `${session.base}/slots/${input.date}/${input.professional.id}`))).val() as Record<string, string> | null;
  if (taken && newKeys.some((key) => taken[key] && taken[key] !== appointment.id)) throw new SlotTakenError();

  const path = `appointments/${appointment.id}`;
  const updates: Updates = {};
  // Antigas primeiro, novas depois: se os intervalos se sobrepoem, a trava volta ao mesmo valor (aceito pelas regras).
  for (const key of lockKeys(appointment)) updates[`slots/${appointment.date}/${appointment.professionalId}/${key}`] = null;
  for (const key of newKeys) updates[`slots/${input.date}/${input.professional.id}/${key}`] = appointment.id;
  Object.assign(updates, {
    [`${path}/date`]: input.date,
    [`${path}/start`]: input.start,
    [`${path}/end`]: end,
    [`${path}/professionalId`]: input.professional.id,
    [`${path}/professionalName`]: input.professional.name,
    [`${path}/status`]: "agendado",
    [`${path}/rescheduledFrom`]: `${appointment.date} ${appointment.start}`,
  });
  mirror(updates, appointment.clientUid, appointment.id, {
    date: input.date,
    start: input.start,
    end,
    professionalName: input.professional.name,
    status: "agendado",
  });

  try {
    await update(ref(db(), session.base), updates);
  } catch (error) {
    if (/permission[_ ]denied/i.test(String((error as Error).message))) throw new SlotTakenError();
    throw error;
  }

  const when = `${input.date.split("-").reverse().join("/")} às ${input.start}`;
  await notify(session, [input.professional.id], {
    title: "Atendimento reagendado",
    body: `${appointment.procedureName} com ${appointment.clientName} agora em ${when}`,
    type: "agenda",
    href: `/agenda?data=${input.date}`,
  });
  if (appointment.professionalId !== input.professional.id) {
    await notify(session, [appointment.professionalId], {
      title: "Atendimento saiu da sua agenda",
      body: `${appointment.procedureName} com ${appointment.clientName} foi passado para ${input.professional.name}`,
      type: "agenda",
      href: `/agenda?data=${appointment.date}`,
    });
  }
  // Cliente com conta: o aviso entra na conversa dele (o horario novo tambem aparece no painel).
  if (appointment.clientUid) {
    await sendChatMessage(
      session.base,
      appointment.clientUid,
      "equipe",
      { uid: session.uid, name: session.name },
      appointment.clientName,
      `Seu horário de ${appointment.procedureName} foi reagendado para ${when}. Responda aqui para confirmar.`,
    ).catch(() => undefined);
  }
}

const RECEIPT_PREFIX = "data:image/jpeg;base64,";

/** Garante que ha foto de recibo (JPEG em data URL) antes de registrar dinheiro recebido. */
function requireReceipt(receipt: string | undefined): string {
  if (!receipt?.startsWith(RECEIPT_PREFIX)) throw new Error("Anexe a foto do recibo (nítida, com o valor visível) para registrar o pagamento.");
  return receipt;
}

/** Foto do recibo, gravada em `receipts/{transactionId}` junto com o lancamento (mesma gravacao atomica). */
function receiptEntry(session: Session, transactionId: string, amount: number, image: string) {
  return { image, transactionId, amount, createdBy: session.uid, createdByName: session.name, createdAt: serverTimestamp() };
}

/** Marca (ou, com `null`, desmarca) o dia em que a equipe foi avisada por SMS de pagamentos em aberto. */
export async function markOverdueSms(session: Session, appointmentIds: string[], date: string | null) {
  if (appointmentIds.length === 0) return;
  const updates: Updates = {};
  for (const id of appointmentIds) updates[`appointments/${id}/overdueSmsDate`] = date;
  await update(ref(db(), session.base), updates);
}

/** Campos de parcelamento gravados no lancamento: so existem para cartao de credito parcelado. */
function installmentFields(method: PaymentMethod, installments?: Installments | null) {
  return method === "credito" && installments ? { installments: installments.count, installmentValue: installments.value } : {};
}

export interface CompletionInput {
  method: PaymentMethod;
  /** Cartao de credito parcelado (em quantas vezes e valor da parcela). Ausente = a vista. */
  installments?: Installments | null;
  paid: boolean;
  /** Foto nitida do recibo. Obrigatoria quando `paid` e ha valor a receber. */
  receipt?: string;
  /** Materiais do procedimento no momento da conclusao. */
  materials: Record<string, number>;
  products: Map<string, WithId<Product>>;
  commissionPct: number;
  adminIds: string[];
}

/**
 * Conclui o atendimento em uma unica gravacao atomica:
 * status + comissao, baixa de estoque dos materiais, movimentacoes e lancamento financeiro.
 */
export async function completeAppointment(session: Session, appointment: WithId<Appointment>, input: CompletionInput) {
  const now = Date.now();
  const receipt = input.paid && amountDue(appointment) > 0 ? requireReceipt(input.receipt) : undefined;
  if (receipt && input.method === "credito") {
    const problem = installmentsError(amountDue(appointment), input.installments ?? null);
    if (problem) throw new Error(problem);
  }
  const path = `appointments/${appointment.id}`;
  const updates: Updates = {
    [`${path}/status`]: "concluido",
    [`${path}/paymentMethod`]: input.method,
    [`${path}/commission`]: commissionFor(appointment.price, input.commissionPct),
    [`${path}/completedAt`]: now,
  };
  mirror(updates, appointment.clientUid, appointment.id, { status: "concluido" });

  const lowStock: string[] = [];
  for (const [productId, quantity] of Object.entries(input.materials)) {
    const product = input.products.get(productId);
    if (!product) continue;
    // increment() e resolvido no servidor: duas baixas simultaneas nao se sobrescrevem.
    updates[`products/${productId}/quantity`] = increment(-quantity);
    const movement: StockMovement = {
      productId,
      productName: product.name,
      type: "saida",
      quantity,
      reason: `Atendimento: ${appointment.procedureName} (${appointment.clientName})`,
      appointmentId: appointment.id,
      userId: session.uid,
      userName: session.name,
      createdAt: now,
    };
    updates[`stockMovements/${newKey(`${session.base}/stockMovements`)}`] = movement;
    if (product.quantity > product.minQuantity && product.quantity - quantity <= product.minQuantity) {
      lowStock.push(product.name);
    }
  }

  // Sinal ja recebido vira credito: so o restante entra como receita do atendimento (o sinal foi lancado ao ser recebido).
  const due = amountDue(appointment);
  const credit = appointment.price - due;
  // Pagamento nao recebido NAO vira lancamento: o atendimento fica "pendente" (aparece em Pagamentos e alerta o admin)
  // e a receita entra no caixa quando alguem registrar o pagamento.
  const settled = input.paid || due <= 0;
  updates[`${path}/paymentStatus`] = settled ? "pago" : "pendente";
  updates[`${path}/paidAmount`] = settled ? due : 0;
  if (settled) updates[`${path}/paidAt`] = now;
  if (appointment.packageId) updates[`clientPackages/${appointment.packageId}/used`] = increment(1);
  if (receipt && input.method === "credito" && input.installments) {
    updates[`${path}/paymentInstallments`] = input.installments.count;
    updates[`${path}/paymentInstallmentValue`] = input.installments.value;
  }
  if (due > 0 && input.paid) {
    const transaction: Transaction = {
      type: "receita",
      category: "Procedimentos",
      description: `${appointment.procedureName} — ${appointment.clientName}${credit ? ` (sinal de ${formatMoney(credit)} já recebido)` : ""}`,
      amount: due,
      date: toISODate(new Date()),
      status: "pago",
      method: input.method,
      appointmentId: appointment.id,
      ...(receipt ? { receipt: true } : {}),
      ...installmentFields(input.method, input.installments),
      createdBy: session.uid,
      createdAt: now,
    };
    const transactionId = newKey(`${session.base}/transactions`);
    updates[`transactions/${transactionId}`] = transaction;
    if (receipt) updates[`receipts/${transactionId}`] = receiptEntry(session, transactionId, due, receipt);
  }

  await update(ref(db(), session.base), updates);

  if (lowStock.length) {
    const alert = { title: "Estoque baixo", body: `${lowStock.join(", ")} atingiu o estoque mínimo.` };
    await notify(session, input.adminIds, { ...alert, type: "estoque", href: "/estoque" }, true);
  }
  if (!settled) {
    await notify(session, input.adminIds, {
      title: "Pagamento não registrado",
      body: `${appointment.clientName} — ${appointment.procedureName} (${appointment.date.split("-").reverse().slice(0, 2).join("/")}): falta receber ${formatMoney(due)}. Verifique com a equipe.`,
      type: "pagamento",
      href: "/pagamentos",
    });
  }
}

export interface PaymentInput {
  /** Centavos. */
  amount: number;
  method: PaymentMethod;
  /** Cartao de credito parcelado (em quantas vezes e valor da parcela). Ausente = a vista. */
  installments?: Installments | null;
  /** "yyyy-MM-dd" */
  date: string;
  description: string;
  /** Foto nitida do recibo com o valor (obrigatoria). */
  receipt: string;
  /** Atendimento concluido que esta sendo pago (total ou parcialmente). Sem ele, e um pagamento avulso. */
  appointment?: WithId<Appointment>;
}

/**
 * Registra um pagamento manualmente (recepcao ou administracao). Lanca a receita no financeiro e, quando e de um
 * atendimento, soma ao valor recebido; quando cobre o que faltava, o atendimento sai da lista de pendentes.
 */
export async function registerPayment(session: Session, input: PaymentInput) {
  const { appointment } = input;
  const receipt = requireReceipt(input.receipt);
  if (input.method === "credito") {
    const problem = installmentsError(input.amount, input.installments ?? null);
    if (problem) throw new Error(problem);
  }
  const now = Date.now();
  const description =
    input.description.trim() || (appointment ? `${appointment.procedureName} — ${appointment.clientName}` : "Pagamento recebido");
  const transaction: Transaction = {
    type: "receita",
    category: appointment ? "Procedimentos" : "Outras receitas",
    description,
    amount: input.amount,
    date: input.date,
    status: "pago",
    method: input.method,
    ...(appointment ? { appointmentId: appointment.id } : {}),
    receipt: true,
    ...installmentFields(input.method, input.installments),
    createdBy: session.uid,
    createdAt: now,
  };
  const transactionId = newKey(`${session.base}/transactions`);
  const updates: Updates = {
    [`transactions/${transactionId}`]: transaction,
    [`receipts/${transactionId}`]: receiptEntry(session, transactionId, input.amount, receipt),
  };
  if (appointment) {
    const path = `appointments/${appointment.id}`;
    const paidTotal = (appointment.paidAmount ?? 0) + input.amount;
    const settled = paidTotal >= amountDue(appointment);
    updates[`${path}/paidAmount`] = paidTotal;
    updates[`${path}/paymentStatus`] = settled ? "pago" : "pendente";
    updates[`${path}/paymentMethod`] = input.method;
    if (settled) updates[`${path}/paidAt`] = now;
    if (input.method === "credito" && input.installments) {
      updates[`${path}/paymentInstallments`] = input.installments.count;
      updates[`${path}/paymentInstallmentValue`] = input.installments.value;
    }
  }
  await update(ref(db(), session.base), updates);
}

/** Registra o recebimento do sinal: lanca a receita agora e marca o atendimento para descontar no pagamento final. */
export async function receiveDeposit(
  session: Session,
  appointment: WithId<Appointment>,
  method: PaymentMethod,
  receiptPhoto: string,
  installments?: Installments | null,
) {
  const amount = appointment.deposit ?? 0;
  if (amount <= 0) return;
  const receipt = requireReceipt(receiptPhoto);
  if (method === "credito") {
    const problem = installmentsError(amount, installments ?? null);
    if (problem) throw new Error(problem);
  }
  const transaction: Transaction = {
    type: "receita",
    category: "Sinais de reserva",
    description: `Sinal — ${appointment.procedureName} — ${appointment.clientName}`,
    amount,
    date: toISODate(new Date()),
    status: "pago",
    method,
    appointmentId: appointment.id,
    receipt: true,
    ...installmentFields(method, installments),
    createdBy: session.uid,
    createdAt: Date.now(),
  };
  const transactionId = newKey(`${session.base}/transactions`);
  const updates: Updates = {
    [`appointments/${appointment.id}/depositPaid`]: true,
    [`transactions/${transactionId}`]: transaction,
    [`receipts/${transactionId}`]: receiptEntry(session, transactionId, amount, receipt),
  };
  mirror(updates, appointment.clientUid, appointment.id, { depositPaid: true });
  await update(ref(db(), session.base), updates);
}

/* ------------------------- Pedidos de agendamento e fichas ------------------------- */

/** Atualiza o andamento de um pedido da pagina publica (contatado, recusado...). */
export async function updateBookingRequest(session: Session, id: string, data: { status: BookingStatus; staffNote?: string }) {
  await patchItem(`${session.base}/bookingRequests/${id}`, {
    status: data.status,
    handledByName: session.name,
    handledAt: Date.now(),
    ...(data.staffNote ? { staffNote: data.staffNote } : {}),
  });
}

const TOKEN_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const INTAKE_DAYS = 7;

/** Cria uma ficha de pre-cadastro e devolve o token (24 caracteres, ~120 bits) que vai no link enviado por SMS. */
export async function createIntakeLink(session: Session, input: { name: string; phone: string; email?: string }): Promise<string> {
  const token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join("");
  const now = Date.now();
  const email = input.email?.trim();
  const link: IntakeLink = {
    name: input.name.trim(),
    phone: input.phone.trim(),
    ...(email ? { email } : {}),
    clinicName: session.clinic.name,
    status: "enviado",
    createdBy: session.uid,
    createdAt: now,
    expiresAt: now + INTAKE_DAYS * 24 * 60 * 60 * 1000,
  };
  await set(ref(db(), `${session.base}/intakeLinks/${token}`), link);
  return token;
}

/* -------------------------------------- Estoque -------------------------------------- */

export async function moveStock(
  session: Session,
  product: WithId<Product>,
  type: MovementType,
  quantity: number,
  reason: string,
) {
  const movement: StockMovement = {
    productId: product.id,
    productName: product.name,
    type,
    quantity,
    reason,
    userId: session.uid,
    userName: session.name,
    createdAt: Date.now(),
  };
  const value = type === "ajuste" ? quantity : increment(type === "entrada" ? quantity : -quantity);
  await update(ref(db(), session.base), {
    [`products/${product.id}/quantity`]: value,
    [`stockMovements/${newKey(`${session.base}/stockMovements`)}`]: movement,
  });
}

/* -------------------------------------- Compras -------------------------------------- */

export interface PurchaseInput {
  items: PurchaseItem[];
  justification: string;
  urgency: Urgency;
}

export function purchaseTotal(items: PurchaseItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
}

export async function createPurchase(session: Session, input: PurchaseInput, adminIds: string[]) {
  const total = purchaseTotal(input.items);
  const purchase: Purchase = {
    items: input.items.map(compact),
    justification: input.justification,
    urgency: input.urgency,
    status: "pendente",
    total,
    requestedBy: session.uid,
    requestedByName: session.name,
    createdAt: Date.now(),
  };
  await saveItem(`${session.base}/purchases`, null, purchase);
  await notify(session, adminIds, {
    title: "Nova solicitação de compra",
    body: `${session.name} solicitou ${input.items.length} item(ns). Motivo: ${input.justification.slice(0, 80)}`,
    type: "compra",
    href: "/compras",
  });
}

export async function decidePurchase(session: Session, purchase: WithId<Purchase>, approved: boolean, note: string) {
  await update(ref(db(), `${session.base}/purchases/${purchase.id}`), {
    status: approved ? "aprovada" : "rejeitada",
    decidedByName: session.name,
    decidedAt: Date.now(),
    decisionNote: note || null,
  });
  await notify(session, [purchase.requestedBy], {
    title: approved ? "Compra aprovada" : "Compra rejeitada",
    body: note || (approved ? "Sua solicitação foi aprovada." : "Sua solicitação foi rejeitada."),
    type: "compra",
    href: "/compras",
  });
}

/** Recebimento: entra no estoque (criando o produto se for novo) e lanca a despesa. */
export async function receivePurchase(session: Session, purchase: WithId<Purchase>) {
  const now = Date.now();
  const updates: Updates = {
    [`purchases/${purchase.id}/status`]: "recebida",
    [`purchases/${purchase.id}/receivedAt`]: now,
  };
  for (const item of purchase.items) {
    const productId = item.productId ?? newKey(`${session.base}/products`);
    if (item.productId) {
      updates[`products/${productId}/quantity`] = increment(item.quantity);
      updates[`products/${productId}/cost`] = item.unitCost;
    } else {
      const product: Product = { name: item.name, unit: "un", quantity: item.quantity, minQuantity: 0, cost: item.unitCost };
      updates[`products/${productId}`] = product;
    }
    const movement: StockMovement = {
      productId,
      productName: item.name,
      type: "entrada",
      quantity: item.quantity,
      reason: "Compra recebida",
      purchaseId: purchase.id,
      userId: session.uid,
      userName: session.name,
      createdAt: now,
    };
    updates[`stockMovements/${newKey(`${session.base}/stockMovements`)}`] = movement;
  }
  const transaction: Transaction = {
    type: "despesa",
    category: "Compra de material",
    description: purchase.items.map((item) => `${item.quantity}x ${item.name}`).join(", "),
    amount: purchase.total,
    date: toISODate(new Date()),
    status: "pago",
    purchaseId: purchase.id,
    createdBy: session.uid,
    createdAt: now,
  };
  updates[`transactions/${newKey(`${session.base}/transactions`)}`] = transaction;
  await update(ref(db(), session.base), updates);
  await notify(session, [purchase.requestedBy], {
    title: "Compra recebida",
    body: "Os itens que você solicitou já estão no estoque.",
    type: "compra",
    href: "/estoque",
  });
}

/* --------------------------------------- Avisos --------------------------------------- */

export interface NoticeInput {
  title: string;
  body: string;
  priority: NoticePriority;
  pinned: boolean;
  /** Quem recebe: so a equipe (padrao), so os clientes (portal) ou os dois, na mesma publicacao. */
  audience?: NoticeAudience;
}

export async function publishNotice(session: Session, input: NoticeInput, memberIds: string[]) {
  const { audience = "equipe", ...content } = input;
  const id = newKey(`${session.base}/notices`);
  const now = Date.now();
  const updates: Updates = {};
  if (audience !== "clientes") {
    const notice: Notice = { ...content, authorId: session.uid, authorName: session.name, createdAt: now };
    updates[`notices/${id}`] = notice;
  }
  if (audience !== "equipe") {
    const clientNotice: ClientNotice = { ...content, authorName: session.name, createdAt: now };
    updates[`clientNotices/${id}`] = clientNotice;
  }
  await update(ref(db(), session.base), updates);
  if (audience !== "clientes") {
    await notify(session, memberIds, {
      title: input.priority === "urgente" ? `URGENTE: ${input.title}` : `Novo aviso: ${input.title}`,
      body: input.body.slice(0, 120),
      type: "aviso",
      href: "/avisos",
    });
  }
}

/* ------------------------------------- Pendencias ------------------------------------- */

export interface PendingInput {
  recipients: string[];
  title: string;
  body: string;
  priority: PendingPriority;
}

/** Envia a mesma pendencia para cada destinatario (cada um confirma a sua) e avisa pelo sino. */
export async function sendPending(session: Session, input: PendingInput) {
  const title = input.title.trim();
  const body = input.body.trim();
  const recipients = [...new Set(input.recipients)];
  const updates: Updates = {};
  for (const uid of recipients) {
    const pending = { title, body, priority: input.priority, fromUid: session.uid, fromName: session.name, createdAt: serverTimestamp() };
    updates[`pendings/${uid}/${newKey(`${session.base}/pendings/${uid}`)}`] = pending;
  }
  await update(ref(db(), session.base), updates);
  await notify(session, recipients, {
    title: input.priority === "urgente" ? `URGENTE — pendência: ${title}` : `Nova pendência: ${title}`,
    body: body.slice(0, 120) || "Abra Pendências e confirme que está ciente.",
    type: "pendencia",
    href: "/pendencias",
  });
}

/** O destinatario abriu a pendencia (gravado uma unica vez, com a hora do servidor). */
export async function markPendingSeen(session: Session, pendingId: string) {
  await set(ref(db(), `${session.base}/pendings/${session.uid}/${pendingId}/seenAt`), serverTimestamp());
}

/** "Estou ciente": grava a confirmacao (uma vez) e avisa quem enviou. */
export async function acknowledgePending(session: Session, pending: WithId<Pending>) {
  await set(ref(db(), `${session.base}/pendings/${session.uid}/${pending.id}/ackAt`), serverTimestamp());
  await notify(session, [pending.fromUid], {
    title: `${session.name} está ciente`,
    body: pending.title,
    type: "pendencia",
    href: "/pendencias",
  });
}

export async function markNoticeRead(session: Session, noticeId: string) {
  await set(ref(db(), `${session.base}/notices/${noticeId}/readBy/${session.uid}`), Date.now());
}

/* ---------------------------------- Dados de exemplo ---------------------------------- */

export async function seedDemoData(session: Session) {
  const updates: Updates = {};
  const productIds: Record<string, string> = {};
  const products: Product[] = [
    { name: "Ácido hialurônico 1ml", unit: "seringa", quantity: 12, minQuantity: 4, cost: 38000 },
    { name: "Toxina botulínica 100U", unit: "frasco", quantity: 6, minQuantity: 2, cost: 65000 },
    { name: "Máscara facial calmante", unit: "un", quantity: 40, minQuantity: 10, cost: 900 },
    { name: "Luvas descartáveis", unit: "par", quantity: 200, minQuantity: 50, cost: 60 },
    { name: "Gel condutor 250g", unit: "frasco", quantity: 8, minQuantity: 3, cost: 2200 },
  ];
  for (const product of products) {
    const id = newKey(`${session.base}/products`);
    productIds[product.name] = id;
    updates[`products/${id}`] = product;
  }
  const gloves = productIds["Luvas descartáveis"];
  const procedures: Procedure[] = [
    {
      name: "Limpeza de pele",
      category: "Facial",
      durationMin: 60,
      price: 18000,
      active: true,
      materials: { [productIds["Máscara facial calmante"]]: 1, [gloves]: 1 },
    },
    {
      name: "Preenchimento labial",
      category: "Injetáveis",
      durationMin: 45,
      price: 120000,
      active: true,
      materials: { [productIds["Ácido hialurônico 1ml"]]: 1, [gloves]: 1 },
    },
    {
      name: "Aplicação de toxina botulínica",
      category: "Injetáveis",
      durationMin: 30,
      price: 95000,
      active: true,
      materials: { [productIds["Toxina botulínica 100U"]]: 0.5, [gloves]: 1 },
    },
    {
      name: "Drenagem linfática",
      category: "Corporal",
      durationMin: 60,
      price: 15000,
      active: true,
      materials: { [productIds["Gel condutor 250g"]]: 0.25 },
    },
    { name: "Avaliação", category: "Consulta", durationMin: 30, price: 0, active: true },
  ];
  for (const procedure of procedures) updates[`procedures/${newKey(`${session.base}/procedures`)}`] = procedure;
  const clients: Omit<Client, "createdAt">[] = [
    { name: "Ana Souza", phone: "(11) 91234-5678", email: "ana@example.com" },
    { name: "Beatriz Lima", phone: "(11) 99876-5432" },
    { name: "Carla Mendes", phone: "(21) 98765-4321" },
    { name: "Daniel Rocha", phone: "(31) 97654-3210" },
  ];
  for (const client of clients) {
    updates[`clients/${newKey(`${session.base}/clients`)}`] = { ...client, createdAt: Date.now() };
  }
  await update(ref(db(), session.base), updates);
}

/* -------------------- Lembrete com confirmacao de 1 toque (cliente) -------------------- */

const randomToken = (length = 24): string =>
  [...crypto.getRandomValues(new Uint8Array(length))].map((b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join("");

/** Cria o link de confirmacao do atendimento e devolve o token que vai na URL do SMS. Vale ate a noite do dia seguinte ao atendimento. */
export async function createConfirmLink(session: Session, appointment: WithId<Appointment>): Promise<string> {
  const token = randomToken();
  const link: ConfirmLink = {
    appointmentId: appointment.id,
    clinicName: session.clinic.name,
    clientName: appointment.clientName,
    procedureName: appointment.procedureName,
    professionalName: appointment.professionalName,
    date: appointment.date,
    start: appointment.start,
    status: "enviado",
    createdBy: session.uid,
    createdAt: Date.now(),
    expiresAt: Date.parse(`${appointment.date}T23:59:59`) + 24 * 60 * 60 * 1000,
  };
  await set(ref(db(), `${session.base}/confirmLinks/${token}`), link);
  return token;
}

/**
 * Aplica no atendimento a resposta que o cliente deu no link (confirmar, cancelar ou pedir para remarcar).
 * Quem tem o sistema aberto executa isso sozinho (ConfirmationSync); o cliente nao tem acesso a agenda.
 */
export async function applyConfirmation(session: Session, token: string, link: ConfirmLink, notifyIds: string[]) {
  const choice = link.response?.choice;
  const snap = await get(ref(db(), `${session.base}/appointments/${link.appointmentId}`));
  const appointment = snap.val() as Appointment | null;
  const open = appointment && (appointment.status === "agendado" || appointment.status === "confirmado");
  if (open && choice === "confirmar") await setAppointmentStatus(session, { ...appointment, id: link.appointmentId }, "confirmado");
  if (open && choice === "cancelar") await setAppointmentStatus(session, { ...appointment, id: link.appointmentId }, "cancelado");
  const when = `${link.date.split("-").reverse().slice(0, 2).join("/")} às ${link.start}`;
  const text: Record<string, string> = {
    confirmar: `${link.clientName} confirmou presença: ${link.procedureName} em ${when}.`,
    cancelar: `${link.clientName} cancelou pelo link: ${link.procedureName} em ${when}. O horário foi liberado.`,
    remarcar: `${link.clientName} pediu para remarcar: ${link.procedureName} (${when}). Entre em contato.`,
  };
  if (choice) {
    await notify(
      session,
      [...new Set([...notifyIds, ...(appointment ? [appointment.professionalId] : [])])],
      { title: choice === "confirmar" ? "Presença confirmada" : choice === "cancelar" ? "Cliente cancelou" : "Cliente quer remarcar", body: text[choice], type: "agenda", href: `/agenda?data=${link.date}` },
      true,
    );
  }
  await patchItem(`${session.base}/confirmLinks/${token}`, { status: "aplicado" });
}

/* ------------------------------------- Caixa do dia ------------------------------------- */

export const cashDayKey = (date: string, uid: string): string => `${date}_${uid}`;

export async function openCashDay(session: Session, date: string, openingFloat: number) {
  const day: Omit<CashDay, "openedAt"> & { openedAt: unknown } = {
    openedBy: session.uid,
    openedByName: session.name,
    openedAt: serverTimestamp(),
    openingFloat,
  };
  await set(ref(db(), `${session.base}/cashDays/${cashDayKey(date, session.uid)}`), day);
}

export async function closeCashDay(session: Session, date: string, input: { expectedCash: number; countedCash: number; notes?: string }) {
  await update(ref(db(), `${session.base}/cashDays/${cashDayKey(date, session.uid)}`), {
    closedAt: serverTimestamp(),
    closedByName: session.name,
    expectedCash: input.expectedCash,
    countedCash: input.countedCash,
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  });
}

/* ------------------------------- Avaliacao pos-atendimento ------------------------------- */

/** Cria o link de avaliacao de um atendimento concluido e marca o atendimento como "avaliacao pedida". */
export async function createReviewLink(session: Session, appointment: WithId<Appointment>): Promise<string> {
  const token = randomToken();
  const link: ReviewLink = {
    appointmentId: appointment.id,
    clinicName: session.clinic.name,
    clientName: appointment.clientName,
    procedureName: appointment.procedureName,
    professionalName: appointment.professionalName,
    date: appointment.date,
    status: "enviado",
    createdBy: session.uid,
    createdAt: Date.now(),
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  await set(ref(db(), `${session.base}/reviewLinks/${token}`), link);
  await patchItem(`${session.base}/appointments/${appointment.id}`, { reviewRequested: true });
  return token;
}

/** Publica (ou oculta, com `null`) uma avaliacao autorizada no site: grava so o primeiro nome, a nota e o comentario. */
export async function publishReview(session: Session, token: string, link: ReviewLink | null) {
  const updates: Updates = {};
  if (link?.response) {
    const [first, ...rest] = link.clientName.trim().split(/\s+/);
    const initial = rest.length ? ` ${rest[rest.length - 1][0]?.toUpperCase()}.` : "";
    const review: PublicReview = {
      name: `${first}${initial}`,
      rating: link.response.rating,
      ...(link.response.comment ? { comment: link.response.comment } : {}),
      procedureName: link.procedureName,
      createdAt: link.response.at,
    };
    updates[`publicReviews/${session.clinicId}/${token}`] = review;
    updates[`${session.base}/reviewLinks/${token}/published`] = true;
  } else {
    updates[`publicReviews/${session.clinicId}/${token}`] = null;
    updates[`${session.base}/reviewLinks/${token}/published`] = false;
  }
  await update(ref(db()), updates);
}

/* ------------------------------------ Pacotes de sessoes ------------------------------------ */

export interface SellPackageInput {
  pkg: WithId<ServicePackage>;
  client: WithId<Client>;
  /** Centavos (padrao: preco do pacote). */
  price: number;
  method: PaymentMethod;
  installments?: Installments | null;
  /** Foto nitida do recibo (obrigatoria). */
  receipt: string;
}

/** Vende um pacote: cria o saldo de sessoes do cliente e lanca a receita com a foto do recibo, na mesma gravacao. */
export async function sellPackage(session: Session, input: SellPackageInput) {
  const receipt = requireReceipt(input.receipt);
  if (input.method === "credito") {
    const problem = installmentsError(input.price, input.installments ?? null);
    if (problem) throw new Error(problem);
  }
  const now = Date.now();
  const clientPackage: ClientPackage = {
    clientId: input.client.id,
    clientName: input.client.name,
    packageName: input.pkg.name,
    procedureId: input.pkg.procedureId,
    procedureName: input.pkg.procedureName,
    total: input.pkg.sessions,
    used: 0,
    price: input.price,
    soldAt: now,
    expiresAt: now + input.pkg.validityDays * 86_400_000,
    soldBy: session.uid,
  };
  const transaction: Transaction = {
    type: "receita",
    category: "Pacotes",
    description: `Pacote ${input.pkg.name} - ${input.client.name}`,
    amount: input.price,
    date: toISODate(new Date()),
    status: "pago",
    method: input.method,
    receipt: true,
    ...installmentFields(input.method, input.installments),
    createdBy: session.uid,
    createdAt: now,
  };
  const transactionId = newKey(`${session.base}/transactions`);
  await update(ref(db(), session.base), {
    [`clientPackages/${newKey(`${session.base}/clientPackages`)}`]: clientPackage,
    [`transactions/${transactionId}`]: transaction,
    [`receipts/${transactionId}`]: receiptEntry(session, transactionId, input.price, receipt),
  });
}

/* ---------------------------------- Auditoria e LGPD ---------------------------------- */

/** Registra uma alteracao importante (preco, acesso, exclusao...). Nao deve travar a acao principal: erros sao ignorados. */
export function logAudit(session: Session, entry: { action: string; target: string; detail?: string }): void {
  const data = {
    at: serverTimestamp(),
    userId: session.uid,
    userName: session.name,
    action: entry.action,
    target: entry.target,
    ...(entry.detail ? { detail: entry.detail.slice(0, 300) } : {}),
  };
  void set(push(ref(db(), `${session.base}/audit`)), data).catch(() => undefined);
}

/** Dados do portal do cliente (LGPD: acesso e portabilidade): conta, atendimentos e conversa com a clinica. */
export async function exportMyData(owner: { base: string; uid: string }) {
  const read = async (path: string) => (await get(ref(db(), `${owner.base}/${path}`))).val();
  const [account, appointments, messages] = await Promise.all([
    read(`accounts/${owner.uid}`),
    read(`portal/${owner.uid}/appointments`),
    read(`chatMessages/${owner.uid}`),
  ]);
  return { exportadoEm: new Date().toISOString(), conta: account, atendimentos: appointments, conversaComAClinica: messages };
}

/** Pedido de privacidade (exclusao, correcao ou copia dos dados) que a administracao acompanha em Configuracoes. */
export async function requestPrivacy(owner: { base: string; uid: string; name: string; email: string }, type: PrivacyRequest["type"], note?: string) {
  const request = {
    uid: owner.uid,
    name: owner.name,
    email: owner.email,
    type,
    ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}),
    status: "aberto",
    createdAt: serverTimestamp(),
  };
  await set(push(ref(db(), `${owner.base}/privacyRequests`)), request);
}

const BACKUP_NODES = [
  "info",
  "members",
  "clients",
  "procedures",
  "products",
  "stockMovements",
  "appointments",
  "transactions",
  "purchases",
  "notices",
  "bookingRequests",
  "accounts",
  "packages",
  "clientPackages",
  "waitlist",
  "cashDays",
  "audit",
  "privacyRequests",
] as const;

/** Copia de seguranca da clinica em JSON (so administrador). Nao inclui as fotos de recibo (pesadas) nem as conversas. */
export async function exportBackup(session: Session) {
  const entries = await Promise.all(
    BACKUP_NODES.map(async (node) => [node, (await get(ref(db(), `${session.base}/${node}`))).val()] as const),
  );
  return { exportadoEm: new Date().toISOString(), clinica: session.clinic.name, dados: Object.fromEntries(entries) };
}

/** Todos os dados de um cliente (LGPD: acesso e portabilidade): ficha, atendimentos e pacotes. */
export async function exportClientData(session: Session, client: WithId<Client>) {
  const byClient = async (node: string) =>
    (await get(query(ref(db(), `${session.base}/${node}`), orderByChild("clientId"), equalTo(client.id)))).val();
  const [appointments, packages] = await Promise.all([byClient("appointments"), byClient("clientPackages")]);
  return { exportadoEm: new Date().toISOString(), cliente: client, atendimentos: appointments, pacotes: packages };
}
