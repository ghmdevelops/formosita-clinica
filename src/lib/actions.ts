/**
 * Operacoes de dominio. Tudo que mexe em mais de um no usa `update()` multi-caminho,
 * que o Realtime Database aplica de forma atomica: ou grava tudo, ou nada.
 */
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { endAt, equalTo, get, increment, limitToLast, orderByChild, orderByKey, push, query, ref, remove, serverTimestamp, set, startAt, update } from "firebase/database";
import type { Session } from "@/components/auth-provider";
import { accountNeedsSync, accountRecordRemoved, noPhone, sameEmailRecord } from "./account-sync";
import { CATALOG_PRODUCTS, CATALOG_PROCEDURES, catalogKey, planCatalogRemoval, type RemovalPlan } from "./catalog";
import { APPROVAL_LABEL, approvalNeeded } from "./approvals";
import { amountDue, cardFee, commissionFor, installmentsError, summarize, type Installments } from "./finance";
import { firebase } from "./firebase";
import { formatMoney, formatPhone, monthLabel, monthRange, toISODate } from "./format";
import { idleLabel, idleLimitMinutes } from "./idle";
import { describeSecurityChange, ledgerDigest, maskKey, sha256Hex, type SecuritySettingsValues } from "./security";
import { findSalaryBill, salaryChange, type SalaryInput } from "./payroll";
import { managesOwners, ownersOf, ownerValue, type Ownership } from "./owners";
import { describePermissionChange, NEW_AREAS, normalizePermissions, storedPermissions, type Permissions } from "./permissions";
import { healthToRecord, type HealthValues } from "./client-record";
import { formatQty } from "./units";
import { chargeableValue, QTY_EPSILON, round3, type CountLine } from "./stock-control";
import { consentDigest, deviceSummary, isValidCpf, cpfDigits } from "./consent";
import { planReturnContact, type ReturnContactInput, type ReturnPlan } from "./returns";
import { addMinutes, lockKeys, toMinutes } from "./schedule";
import { beginSignup } from "./signup-state";
import { digitsOnly, isValidPhone, samePhone } from "./sms";
import { waitlistMatches } from "./waitlist";
import { timeOffConflict, type Resource, type TimeOff } from "./agenda-rules";
import { attends, defaultAttends, hasFullAccess, PURCHASE_CATEGORIES } from "./types";
import { billPaymentKey } from "./bills";
import { bookedMessage, cancelledMessage, confirmedMessage, requestDeclinedMessage, rescheduledMessage } from "./client-messages";
import type {
  AccessEntry,
  Account,
  Address,
  Approval,
  ApprovalType,
  Bill,
  BillPayment,
  Quote,
  QuoteItem,
  SessionRecord,
  TrashItem,
  AppNotification,
  Appointment,
  AppointmentStatus,
  BookingRequest,
  BookingStatus,
  CashDay,
  ClosedMonth,
  Client,
  DiscountKind,
  ClientNotice,
  ClientPackage,
  ClientReturn,
  Clinic,
  ConfirmLink,
  Consent,
  ConsentFiles,
  ConsentSigner,
  IntakeLink,
  Invite,
  Member,
  MovementCategory,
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
  PurchaseCategory,
  PurchaseItem,
  Supplier,
  SupplierPrice,
  ReturnEventKind,
  ReviewLink,
  Role,
  SalaryDiscount,
  ServicePackage,
  StockMovement,
  Transaction,
  Urgency,
  AuditEntry,
  UserProfile,
  WaitlistEntry,
  WithId,
} from "./types";

type Updates = Record<string, unknown>;

export const db = () => firebase().db;
export const newKey = (path: string) => push(ref(db(), path)).key as string;

/**
 * Grava um conjunto de caminhos de uma vez. Se o banco recusar e o conjunto tinha registros de linha do tempo
 * (`appointmentEvents/...`), tenta de novo sem eles: assim as regras antigas (ainda sem esse no) nao impedem agendar, concluir ou
 * receber; os registros so entram depois que as regras novas forem publicadas. Qualquer outro erro continua sendo erro.
 */
/**
 * Registros "extras" (linha do tempo, impressao digital do recibo, retornos e o ponteiro `lastMovement` do saldo do produto): se as regras
 * antigas os recusarem, a operacao segue sem eles. (Com as regras novas publicadas nenhuma gravacao chega a este desvio.)
 */
const EXTRA_PATHS = ["appointmentEvents/", "receiptHashes/", "returns/", "supplierPrices/"];
const isExtra = (key: string) => EXTRA_PATHS.some((prefix) => key.startsWith(prefix)) || /^products\/[^/]+\/lastMovement$/.test(key);

function withoutExtras(updates: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updates)) {
    if (isExtra(key)) continue;
    if (key.startsWith("receipts/") && value && typeof value === "object") {
      const copy = { ...(value as Record<string, unknown>) };
      delete copy.hash;
      out[key] = copy;
    } else out[key] = value;
  }
  return out;
}

async function commit(base: string, updates: Record<string, unknown>): Promise<void> {
  try {
    await update(ref(db(), base), updates);
  } catch (error) {
    const hadExtras = Object.keys(updates).some(isExtra);
    if (!/permission[_ ]denied/i.test(String((error as Error).message)) || !hadExtras) throw error;
    await update(ref(db(), base), withoutExtras(updates));
  }
}

/**
 * Registra um passo na linha do tempo do atendimento (quem, quando, o que), na MESMA gravacao atomica da alteracao:
 * se a alteracao entrar, o registro entra junto. `txId` liga o passo ao lancamento (para abrir o recibo).
 */
export function addEvent(updates: Record<string, unknown>, session: Session, appointmentId: string, type: string, detail?: string, txId?: string) {
  updates[`appointmentEvents/${appointmentId}/${newKey(`${session.base}/appointmentEvents/${appointmentId}`)}`] = {
    at: serverTimestamp(),
    by: session.uid,
    byName: session.name.slice(0, 60),
    type,
    ...(detail ? { detail: detail.slice(0, 300) } : {}),
    ...(txId ? { txId } : {}),
  };
}

/** O Realtime Database rejeita `undefined`; removemos campos opcionais vazios antes de gravar. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== "")) as T;
}

/* ---------------------------------- CRUD generico ---------------------------------- */

/**
 * Quem esta usando o sistema, para a trilha de auditoria automatica de saveItem/patchItem/removeItem (que nao recebem a
 * sessao). Definido pelo SessionProvider.
 */
let auditActor: Session | null = null;
export function setAuditActor(session: Session | null) {
  auditActor = session;
}

/** Colecoes cujas alteracoes genericas entram na auditoria sozinhas (as demais registram nas proprias acoes). */
const AUDITED: Record<string, { noun: string; area: string }> = {
  clients: { noun: "cliente", area: "Clientes" },
  transactions: { noun: "lançamento financeiro", area: "Financeiro" },
  products: { noun: "produto", area: "Estoque" },
  purchases: { noun: "compra", area: "Estoque" },
  packages: { noun: "pacote", area: "Financeiro" },
  procedures: { noun: "procedimento", area: "Estoque" },
  info: { noun: "configurações da clínica", area: "Configurações" },
  bills: { noun: "conta da empresa", area: "Financeiro" },
  suppliers: { noun: "fornecedor", area: "Estoque" },
};

function trail(path: string, verb: "Cadastrou" | "Alterou" | "Excluiu", data?: Record<string, unknown>, label?: string, extra?: string) {
  const match = path.match(/^clinics\/[^/]+\/([^/]+)(?:\/([^/]+))?/);
  const spec = match ? AUDITED[match[1]] : undefined;
  if (!auditActor || !match || !spec) return;
  const pick = (key: string) => (typeof data?.[key] === "string" ? (data[key] as string) : undefined);
  // Alterar so o que importa de verdade: campos (nomes), nunca os valores pessoais.
  const fields = verb === "Alterou" && data ? Object.keys(data).filter((key) => key !== "createdAt" && key !== "updatedAt") : [];
  logAudit(auditActor, {
    action: `${verb} ${spec.noun}`,
    target: label ?? pick("name") ?? pick("description") ?? pick("title") ?? match[2] ?? auditActor.clinic.name,
    ...(fields.length || extra ? { detail: [fields.length ? `campos: ${fields.join(", ")}` : "", extra ?? ""].filter(Boolean).join(" · ") } : {}),
    area: spec.area,
    refType: match[1],
    refId: match[2],
  });
}

export async function saveItem<T extends object>(path: string, id: string | null, data: T): Promise<string> {
  const key = id ?? newKey(path);
  await set(ref(db(), `${path}/${key}`), compact(data));
  trail(`${path}/${key}`, id ? "Alterou" : "Cadastrou", data as Record<string, unknown>);
  return key;
}

/** Atualiza so os campos informados; `null` apaga o campo. `label` e o nome mostrado na auditoria. */
export async function patchItem(path: string, data: Record<string, unknown>, label?: string): Promise<void> {
  await update(ref(db(), path), data);
  trail(path, "Alterou", data, label);
}

/** Colecoes que vao para a lixeira (restauraveis) em vez de serem apagadas de vez. */
const TRASHABLE = new Set(["clients", "products", "procedures", "packages", "purchases", "notices", "clientNotices"]);

/**
 * Exclui um registro. Cliente, produto, procedimento, pacote, compra e aviso vao para a LIXEIRA (a gestao restaura em
 * Lixeira); lancamentos financeiros nunca sao apagados: use `reverseTransaction` (estorno).
 */
export async function removeItem(path: string, label?: string, reason?: string): Promise<void> {
  const match = path.match(/^clinics\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (match?.[2] === "transactions") throw new Error("Lançamentos financeiros não são apagados: use “Estornar”, que mantém o histórico.");
  if (match && TRASHABLE.has(match[2]) && auditActor) {
    const [, clinicId, collection, itemId] = match;
    const snap = await get(ref(db(), path));
    if (!snap.exists()) return;
    const entry = {
      collection,
      itemId,
      ...(label ? { label: label.slice(0, 200) } : {}),
      deletedAt: serverTimestamp(),
      deletedBy: auditActor.uid,
      deletedByName: auditActor.name.slice(0, 60),
      ...(reason ? { reason: reason.slice(0, 200) } : {}),
      data: snap.val(),
    };
    await update(ref(db()), { [path]: null, [`clinics/${clinicId}/trash/${collection}-${itemId}`]: entry }).catch((error: Error) => {
      if (/permission[_ ]denied/i.test(String(error.message))) throw new Error("Não foi possível enviar para a lixeira. Publique as regras novas do banco (database.rules.json) e tente de novo.");
      throw error;
    });
    trail(path, "Excluiu", undefined, label, "enviado para a lixeira");
    return;
  }
  await remove(ref(db(), path));
  trail(path, "Excluiu", undefined, label);
}

const TRASH_NOUN: Record<string, string> = { clients: "cliente", products: "produto", procedures: "procedimento", packages: "pacote", purchases: "compra", notices: "aviso", clientNotices: "aviso para clientes" };

/** Devolve um item da lixeira ao lugar de origem (se o codigo dele ainda estiver livre). */
export async function restoreFromTrash(session: Session, id: string, item: TrashItem) {
  const target = `${session.base}/${item.collection}/${item.itemId}`;
  if ((await get(ref(db(), target))).exists()) throw new Error("Já existe outro registro com o mesmo código. Não dá para restaurar por cima.");
  const updates: Updates = { [target]: item.data, [`${session.base}/trash/${id}`]: null };
  // Ficha de quem tem conta no site: volta ligada a conta. Se a conta nao existe mais, ou ja esta em outra ficha, a ficha volta sem o vinculo.
  const uid = item.collection === "clients" && typeof item.data.uid === "string" ? item.data.uid : "";
  if (uid) {
    const account = ((await get(ref(db(), `${session.base}/accounts/${uid}`)).catch(() => null))?.val() ?? null) as Account | null;
    const elsewhere = !!account?.clientId && account.clientId !== item.itemId && (await get(ref(db(), `${session.base}/clients/${account.clientId}`))).exists();
    if (!account || elsewhere) updates[target] = Object.fromEntries(Object.entries(item.data).filter(([key]) => key !== "uid"));
    else updates[`${session.base}/accounts/${uid}/clientId`] = item.itemId;
  }
  await update(ref(db()), updates);
  logAudit(session, {
    action: `Restaurou ${TRASH_NOUN[item.collection] ?? "registro"} da lixeira`,
    target: item.label ?? item.itemId,
    area: AUDITED[item.collection]?.area ?? "Outros",
    refType: item.collection,
    refId: item.itemId,
  });
}

/** Apaga de vez itens da lixeira (so a gestao). */
export async function purgeTrash(session: Session, items: WithId<TrashItem>[]) {
  if (items.length === 0) return;
  const updates = Object.fromEntries(items.map((item) => [`${session.base}/trash/${item.id}`, null as null]));
  // A ficha apagada de vez leva junto os dados de saude do cliente (as regras deixam a gestao apagar os de quem ja nao tem ficha).
  for (const item of items) if (item.collection === "clients") updates[`${session.base}/clientHealth/${item.itemId}`] = null;
  await update(ref(db()), updates);
  logAudit(session, { action: "Esvaziou a lixeira", target: `${items.length} item(ns)`, area: "Outros", detail: items.slice(0, 5).map((item) => item.label ?? item.itemId).join(", ") });
}

/**
 * Estorna um lancamento: ele continua no historico (com quem, quando e por que), mas deixa de contar nos totais. Se era
 * o pagamento de um atendimento (ou o sinal), o valor volta a ficar em aberto. Despesas estornadas ficam "canceladas".
 */
export async function reverseTransaction(session: Session, transaction: WithId<Transaction>, reason: string, use?: ApprovalUse) {
  await assertMonthOpen(session, transaction.date);
  const why = reason.trim();
  if (why.length < 5) throw new Error("Informe o motivo do estorno (pelo menos 5 letras).");
  if (transaction.status === "estornado") throw new Error("Este lançamento já foi estornado.");
  if (transaction.category === "Pacotes") throw new Error("Pacote vendido: cancele as sessões do pacote com a administração antes de estornar o pagamento.");
  requireApproval(session, transaction.amount, use);
  const updates: Updates = {
    [`transactions/${transaction.id}/status`]: "estornado",
    [`transactions/${transaction.id}/reversal`]: { at: serverTimestamp(), by: session.uid, byName: session.name.slice(0, 60), reason: why.slice(0, 200), ...(use ? { approvalId: use.id } : {}) },
  };
  if (use) spendApproval(updates, session, use.id);
  if (transaction.type === "receita" && transaction.appointmentId) {
    const id = transaction.appointmentId;
    const appointment = ((await get(ref(db(), `${session.base}/appointments/${id}`))).val() ?? null) as Appointment | null;
    if (appointment) {
      if (transaction.category === "Sinais de reserva") {
        updates[`appointments/${id}/depositPaid`] = false;
        mirror(updates, appointment.clientUid, id, { depositPaid: false });
      } else {
        updates[`appointments/${id}/paidAmount`] = Math.max((appointment.paidAmount ?? 0) - transaction.amount, 0);
        updates[`appointments/${id}/paymentStatus`] = "pendente";
        updates[`appointments/${id}/paidAt`] = null;
      }
      addEvent(updates, session, id, "estorno", `${formatMoney(transaction.amount)} · motivo: ${why}`, transaction.id);
    }
  }
  await commit(session.base, updates);
  logAudit(session, {
    action: transaction.type === "receita" ? "Estornou pagamento" : "Cancelou despesa",
    target: transaction.description || transaction.category,
    detail: `${formatMoney(transaction.amount)} de ${transaction.date}${use?.requestedByName ? ` · pedido de ${use.requestedByName}` : ""}`,
    area: "Financeiro",
    refType: "transaction",
    refId: transaction.id,
    reason: why,
  });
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
function portalFields(a: Pick<Appointment, "date" | "start" | "end" | "procedureName" | "professionalName" | "professionalId" | "price" | "status" | "deposit" | "depositPaid">): PortalAppointment {
  return {
    ...(a.professionalId ? { professionalId: a.professionalId } : {}),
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
  await commit(session.base, updates);
}

/* --------------------------- Contas de clientes e liberacao --------------------------- */

export interface ClientSignup {
  name: string;
  phone?: string;
  clinicId: string;
  provider: Account["provider"];
  photoUrl?: string;
  /** "yyyy-MM-dd". Obrigatorio no cadastro com e-mail e senha; quem entra com o Google informa depois, no painel. */
  birthDate?: string;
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
    ...(input.photoUrl && input.photoUrl.length <= 500 ? { photoUrl: input.photoUrl } : {}),
    ...(input.birthDate ? { birthDate: input.birthDate } : {}),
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

/** Nome para a conta criada com o Google: o do proprio Google ou, se vier vazio, o comeco do e-mail (as regras pedem de 2 a 100 letras). */
function googleName(user: { displayName: string | null; email: string | null }): string {
  const name = (user.displayName ?? "").trim().replace(/\s+/g, " ") || (user.email ?? "").split("@")[0];
  return name.length >= 2 ? name.slice(0, 100) : "Cliente";
}

/**
 * Entrar com a conta Google. No primeiro acesso a conta de cliente e criada na hora, so com o que o Google informa (nome, e-mail e
 * foto), e a pessoa ja entra no painel; celular e data de nascimento sao pedidos la dentro, no aviso "Finalize seu cadastro".
 * `signup` traz a clinica do site e a versao da Politica de Privacidade, que a tela mostra junto do botao. Sem a clinica, ou se ela
 * nao aceita cadastro pela internet, devolve "precisa-cadastro" e a pessoa segue para "Concluir cadastro" (/conta).
 */
export async function continueWithGoogle(signup?: { clinicId: string; consentVersion: string }): Promise<"entrou" | "precisa-cadastro"> {
  const { auth } = firebase();
  const finish = beginSignup();
  try {
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    if ((await get(ref(db(), `users/${user.uid}`))).exists()) return "entrou";
    if (!signup?.clinicId || !user.email) return "precisa-cadastro";
    try {
      await registerClient(
        { uid: user.uid, email: user.email },
        { name: googleName(user), clinicId: signup.clinicId, provider: "google", photoUrl: user.photoURL ?? undefined, consentVersion: signup.consentVersion },
      );
      return "entrou";
    } catch {
      return "precisa-cadastro";
    }
  } finally {
    finish();
  }
}

/** O cliente termina o cadastro dentro do painel (entrou com o Google sem informar celular e data de nascimento). */
export async function completeAccount(owner: { base: string; uid: string }, input: { phone: string; birthDate: string }) {
  const path = `${owner.base}/accounts/${owner.uid}`;
  await update(ref(db()), {
    [`${path}/phone`]: input.phone.trim(),
    [`${path}/birthDate`]: input.birthDate,
    [`${path}/profileUpdatedAt`]: Date.now(),
  });
}

/**
 * Quem tem login mas ja nao tem conta na clinica (a clinica removeu o acesso, ou a pessoa saiu da equipe) apaga o proprio perfil para
 * poder se cadastrar de novo como cliente, pelo caminho normal (/conta).
 */
export async function forgetMyProfile(uid: string) {
  await remove(ref(db(), `users/${uid}`));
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
    ...(invite.memberId ? { replaces: invite.memberId } : {}),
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
  /** Funcionario sem login que vai ganhar acesso por este convite. */
  memberId?: string;
}

export interface DirectMemberInput {
  name: string;
  phone?: string;
  email?: string;
  birthDate: string;
  role: Role;
  jobTitle?: string;
}

/**
 * Cadastra um funcionario direto, sem convite e sem login: ele ja aparece na equipe, na agenda (se atende),
 * nas comissoes e recebe SMS. O acesso ao sistema e opcional e pode ser enviado depois por convite.
 */
export async function addMember(session: Session, input: DirectMemberInput): Promise<string> {
  const id = newKey(`${session.base}/members`);
  const title = input.jobTitle?.trim();
  const member: Member = {
    name: input.name.trim(),
    email: input.email?.trim() ?? "",
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    birthDate: input.birthDate,
    role: input.role,
    ...(title ? { jobTitle: title } : {}),
    attends: defaultAttends(input.role),
    active: true,
    commissionPct: 0,
    noLogin: true,
    joinedAt: Date.now(),
  };
  await set(ref(db(), `${session.base}/members/${id}`), member);
  return id;
}

/**
 * Marca (ou desmarca, com `null`) uma pessoa da equipe como dona ou socia da clinica. So quem ja e dono ou socio, ou quem criou a
 * clinica, define isso (as regras do banco conferem), e a clinica nunca fica sem nenhum: o ultimo nao pode ser desmarcado.
 * Dono e socio mexem em tudo: quem e marcado passa a ter o acesso Administrador (continua na agenda como estava). Ao desmarcar, o
 * acesso fica como esta. Devolve se o acesso da pessoa mudou para Administrador.
 */
export async function setOwnership(session: Session, member: WithId<Member>, choice: Ownership | null, members: WithId<Member>[]): Promise<{ promoted: boolean }> {
  const me = members.find((item) => item.id === session.uid);
  if (!session.canRelease || !managesOwners(me, session.uid, session.clinic)) throw new Error("Só um dono ou sócio da clínica define quem são os donos.");
  const value = ownerValue(choice, member.id, session.clinic);
  const after = members.map((item) => (item.id === member.id ? { ...item, owner: value ?? undefined } : item));
  if (ownersOf(after, session.clinic).length === 0) throw new Error("A clínica precisa de pelo menos um dono ou sócio ativo. Marque outra pessoa antes.");
  const promoted = choice !== null && member.role !== "admin";
  await update(ref(db(), `${session.base}/members/${member.id}`), { owner: value, ...(promoted ? { role: "admin" satisfies Role, attends: attends(member) } : {}) });
  logAudit(session, {
    action: choice ? `Definiu ${choice === "dono" ? "dono(a)" : "sócio(a)"} da clínica` : "Tirou a marca de dono ou sócio",
    target: member.name,
    detail: promoted ? "acesso mudou para Administrador" : undefined,
    area: "Equipe",
    refType: "members",
    refId: member.id,
  });
  return { promoted };
}

/**
 * Exclusao LGPD de um cliente (pedido de privacidade): anonimiza a ficha e os atendimentos (os registros financeiros e
 * a agenda continuam, sem o nome, por obrigacao legal), apaga conta, portal, conversa, lista de espera e pedidos de
 * horario dessa pessoa e marca o pedido como atendido. O login em si e apagado depois pelo servidor (/api/privacy/erase-login).
 */
export async function eraseClientData(session: Session, request: WithId<PrivacyRequest>): Promise<{ anonymized: number }> {
  // Termos assinados e dados de saude so o administrador apaga (regras do banco): com outra pessoa a exclusao ficaria pela metade.
  if (!session.canRelease) throw new Error("Só o administrador faz a exclusão dos dados de um cliente.");
  const uid = request.uid;
  const account = ((await get(ref(db(), `${session.base}/accounts/${uid}`))).val() ?? null) as Account | null;
  const linked = (await get(query(ref(db(), `${session.base}/clients`), orderByChild("uid"), equalTo(uid))).catch(() => null))?.val() as Record<string, Client> | null;
  const clientIds = [...new Set([...(account?.clientId ? [account.clientId] : []), ...Object.keys(linked ?? {})])];
  const phone = account?.phone ?? Object.values(linked ?? {})[0]?.phone ?? "";
  const now = Date.now();
  const updates: Updates = {
    [`accounts/${uid}`]: null,
    [`portal/${uid}`]: null,
    [`chats/${uid}`]: null,
    [`chatMessages/${uid}`]: null,
    [`privacyRequests/${request.id}/status`]: "atendido",
    [`privacyRequests/${request.id}/handledByName`]: session.name,
    [`privacyRequests/${request.id}/handledAt`]: serverTimestamp(),
  };
  let anonymized = 0;
  // A copia na lixeira (se a ficha ja foi excluida antes) tambem sai: exclusao LGPD e completa.
  for (const clientId of clientIds) updates[`trash/clients-${clientId}`] = null;
  // A foto de perfil do cliente tambem e dado pessoal: sai junto.
  if (request.uid) updates[`accountPhotos/${request.uid}`] = null;
  for (const clientId of clientIds) {
    const current = ((await get(ref(db(), `${session.base}/clients/${clientId}`))).val() ?? null) as Client | null;
    if (!current) continue;
    updates[`clients/${clientId}`] = { name: "Cliente removido (LGPD)", phone: "", erasedAt: now, createdAt: current.createdAt ?? now };
    const appointments = await get(query(ref(db(), `${session.base}/appointments`), orderByChild("clientId"), equalTo(clientId)));
    for (const id of Object.keys((appointments.val() ?? {}) as Record<string, Appointment>)) {
      updates[`appointments/${id}/clientName`] = "Cliente removido";
      updates[`appointments/${id}/clientUid`] = null;
      updates[`appointments/${id}/notes`] = null;
      anonymized++;
    }
  }
  await commit(session.base, updates);

  // Limpeza complementar (lista de espera e pedidos de horario com o mesmo celular ou a mesma conta): falhar aqui nao
  // desfaz a exclusao principal.
  const extra: Updates = {};
  const [waitlist, requests] = await Promise.all([
    get(ref(db(), `${session.base}/waitlist`)).catch(() => null),
    get(ref(db(), `${session.base}/bookingRequests`)).catch(() => null),
  ]);
  // Retornos, termos de consentimento (com a assinatura e a foto) e dados de saude do cliente tambem saem na exclusao LGPD.
  for (const clientId of clientIds) extra[`clientHealth/${clientId}`] = null;
  for (const clientId of clientIds) {
    for (const node of ["returns", "consents"] as const) {
      const snap = await get(query(ref(db(), `${session.base}/${node}`), orderByChild("clientId"), equalTo(clientId))).catch(() => null);
      for (const id of Object.keys((snap?.val() ?? {}) as Record<string, unknown>)) {
        extra[`${node}/${id}`] = null;
        if (node === "consents") extra[`consentFiles/${id}`] = null;
      }
    }
  }
  for (const [id, item] of Object.entries((waitlist?.val() ?? {}) as Record<string, WaitlistEntry>)) {
    if (phone && samePhone(item.phone, phone)) extra[`waitlist/${id}`] = null;
  }
  for (const [id, item] of Object.entries((requests?.val() ?? {}) as Record<string, { phone?: string; clientUid?: string }>)) {
    if (item.clientUid === uid || (phone && item.phone && samePhone(item.phone, phone))) extra[`bookingRequests/${id}`] = null;
  }
  if (Object.keys(extra).length) await update(ref(db(), session.base), extra).catch(() => undefined);
  logAudit(session, { action: "Excluiu dados de cliente (LGPD)", target: request.name, detail: `${clientIds.length} ficha(s), ${anonymized} atendimento(s) anonimizados` });
  return { anonymized };
}

/**
 * O administrador tira o acesso de um cliente ao site: apaga a conta dele na clinica, o painel, a conversa e a foto. A ficha e os
 * atendimentos NAO sao tocados (a ficha vai para a lixeira separadamente, em `removeItem`). O login em si e apagado depois pelo
 * servidor (/api/privacy/erase-login). Diferente da exclusao LGPD (`eraseClientData`), nada e anonimizado: serve para contas de teste,
 * repetidas ou criadas por engano.
 */
export async function removeClientAccess(session: Session, uid: string, name: string): Promise<void> {
  if (!session.canRelease) throw new Error("Só o administrador remove o acesso de um cliente ao site.");
  if (uid === session.uid) throw new Error("Você não pode remover o seu próprio acesso.");
  if ((await get(ref(db(), `${session.base}/members/${uid}`))).exists()) throw new Error("Esta pessoa faz parte da equipe. Mude ou desative o acesso dela em Equipe.");
  const account = ((await get(ref(db(), `${session.base}/accounts/${uid}`))).val() ?? null) as Account | null;
  const linked = (await get(query(ref(db(), `${session.base}/clients`), orderByChild("uid"), equalTo(uid))).catch(() => null))?.val() as Record<string, Client> | null;
  const updates: Updates = {
    [`accounts/${uid}`]: null,
    [`portal/${uid}`]: null,
    [`chats/${uid}`]: null,
    [`chatMessages/${uid}`]: null,
    [`accountPhotos/${uid}`]: null,
  };
  // As fichas que continuam deixam de apontar para a conta apagada.
  for (const clientId of Object.keys(linked ?? {})) updates[`clients/${clientId}/uid`] = null;
  await commit(session.base, updates);
  // Limpeza complementar: os atendimentos dessas fichas (e os da ficha que ja foi para a lixeira) param de ser copiados para o painel
  // que nao existe mais. Falhar aqui nao desfaz a remocao principal.
  const extra: Updates = {};
  for (const clientId of new Set([...Object.keys(linked ?? {}), ...(account?.clientId ? [account.clientId] : [])])) {
    const appointments = await get(query(ref(db(), `${session.base}/appointments`), orderByChild("clientId"), equalTo(clientId))).catch(() => null);
    for (const [id, appointment] of Object.entries((appointments?.val() ?? {}) as Record<string, Appointment>)) {
      if (appointment.clientUid === uid) extra[`appointments/${id}/clientUid`] = null;
    }
  }
  if (Object.keys(extra).length) await update(ref(db(), session.base), extra).catch(() => undefined);
  logAudit(session, { action: "Removeu o acesso de cliente ao site", target: name, detail: "conta, painel e conversa apagados; a ficha não foi alterada", area: "Clientes", refType: "accounts", refId: uid });
}

/** Atendimentos agendados ou confirmados, de hoje em diante, de um profissional (do mais proximo ao mais distante). */
export async function futureAppointments(session: Session, memberId: string): Promise<WithId<Appointment>[]> {
  const snap = await get(query(ref(db(), `${session.base}/appointments`), orderByChild("date"), startAt(toISODate(new Date()))));
  return Object.entries((snap.val() ?? {}) as Record<string, Appointment>)
    .map(([id, item]) => ({ ...item, id }))
    .filter((item) => item.professionalId === memberId && (item.status === "agendado" || item.status === "confirmado"))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
}

/**
 * Exclui um funcionario da equipe. Nao deixa excluir quem ainda tem atendimentos marcados a partir de hoje, a menos que
 * `cancelOpen` seja informado (a tela pede a confirmacao); do contrario, reagende ou cancele antes, ou apenas desative. O historico de atendimentos e de comissoes continua nos registros, e convites
 * pendentes dessa pessoa sao revogados. Quem tinha login perde o acesso da equipe.
 */
export async function deleteMember(session: Session, member: WithId<Member>, options: { cancelOpen?: boolean } = {}) {
  const open = await futureAppointments(session, member.id);
  if (open.length > 0 && !options.cancelOpen) {
    throw new Error(`${member.name} tem ${open.length} atendimento(s) marcado(s) daqui para frente. Reagende ou cancele antes de excluir, ou apenas desative.`);
  }
  // Com a confirmacao explicita da administracao, cancela os atendimentos (libera os horarios) antes de excluir.
  for (const item of open) await setAppointmentStatus(session, item, "cancelado", { offerWaitlist: false });
  const updates: Updates = {};
  const invites = ((await get(ref(db(), `${session.base}/invites`))).val() ?? {}) as Record<string, { memberId?: string }>;
  for (const [code, invite] of Object.entries(invites)) {
    if (invite.memberId !== member.id) continue;
    updates[`invites/${code}`] = null;
    updates[`${session.base}/invites/${code}`] = null;
  }
  updates[`${session.base}/members/${member.id}`] = null;
  await update(ref(db()), updates);
  logAudit(session, { action: "Excluiu funcionário", target: member.name, detail: member.jobTitle || member.role });
}

/**
 * Une o cadastro sem login (`from`) ao login que a pessoa criou pelo convite (`to`): os atendimentos e os horarios
 * reservados passam para o novo cadastro, a comissao e o cargo sao mantidos e o cadastro antigo e removido.
 */
export async function mergeMember(session: Session, from: WithId<Member>, to: WithId<Member>) {
  const [appointments, slots] = await Promise.all([get(ref(db(), `${session.base}/appointments`)), get(ref(db(), `${session.base}/slots`))]);
  const updates: Updates = {
    [`members/${from.id}`]: null,
    [`members/${to.id}/replaces`]: null,
    [`members/${to.id}/commissionPct`]: from.commissionPct ?? 0,
    [`members/${to.id}/attends`]: from.attends ?? defaultAttends(to.role),
    ...(from.jobTitle && !to.jobTitle ? { [`members/${to.id}/jobTitle`]: from.jobTitle } : {}),
    // A marca de dono ou socio acompanha a pessoa para o cadastro com login.
    ...((from.owner === "dono" || from.owner === "socio") && !to.owner ? { [`members/${to.id}/owner`]: from.owner } : {}),
  };
  for (const [id, item] of Object.entries((appointments.val() ?? {}) as Record<string, Appointment>)) {
    if (item.professionalId !== from.id) continue;
    updates[`appointments/${id}/professionalId`] = to.id;
    updates[`appointments/${id}/professionalName`] = to.name;
    mirror(updates, item.clientUid, id, { professionalName: to.name });
  }
  for (const [date, byProfessional] of Object.entries((slots.val() ?? {}) as Record<string, Record<string, Record<string, string>>>)) {
    const locks = byProfessional[from.id];
    if (!locks) continue;
    // As regras do banco liberam escrever cada horario separadamente (nao o no inteiro do profissional).
    for (const [key, value] of Object.entries(locks)) {
      updates[`slots/${date}/${to.id}/${key}`] = value;
      updates[`slots/${date}/${from.id}/${key}`] = null;
    }
  }
  await commit(session.base, updates);
}

// As decisoes da sincronizacao conta -> ficha (sem banco) ficam em lib/account-sync.ts; daqui saem para quem ja importava deste arquivo.
export { accountNeedsSync, accountRecordRemoved };

/**
 * Conta criada pelo proprio cliente (Google ou e-mail) vira ficha em Clientes sozinha, com os dados que ele informou
 * (e-mail, nascimento e "como nos conheceu"). Se ja existe ficha com a mesma conta, o mesmo celular ou o mesmo e-mail, so vincula e
 * completa o que faltava. A ficha nova usa uma chave fixa por conta, entao dois aparelhos abertos nao duplicam. Quem entrou com o
 * Google e ainda nao informou o celular espera: com o numero, a conta e ligada a ficha que a recepcao ja tinha, em vez de nascer repetida.
 */
export async function syncAccountToClient(session: Session, account: WithId<Account>, clients: WithId<Client>[]) {
  if (accountRecordRemoved(account, clients)) return;
  const existing =
    clients.find((item) => item.id === account.clientId) ??
    clients.find((item) => item.uid === account.id) ??
    (account.phone ? clients.find((item) => !item.uid && samePhone(item.phone, account.phone ?? "")) : undefined) ??
    // Sem celular na conta (ou ficha com outro numero): o mesmo e-mail tambem identifica a pessoa.
    clients.find((item) => sameEmailRecord(item, account));
  if (!existing) {
    if (noPhone(account.phone)) return;
    const id = `conta-${account.id}`;
    const client: Client = {
      name: account.name,
      phone: account.phone ?? "",
      email: account.email,
      uid: account.id,
      ...(account.birthDate ? { birthDate: account.birthDate } : {}),
      ...(account.source ? { source: account.source } : {}),
      createdAt: Date.now(),
    };
    await update(ref(db(), session.base), { [`clients/${id}`]: client, [`accounts/${account.id}/clientId`]: id });
    return;
  }
  if (existing.uid !== account.id || account.clientId !== existing.id) await linkAccountToClient(session, account.id, existing);
  const missing: Record<string, string> = {
    ...(!existing.email && account.email ? { email: account.email } : {}),
    ...(!existing.birthDate && account.birthDate ? { birthDate: account.birthDate } : {}),
    ...(!existing.source && account.source ? { source: account.source } : {}),
    ...(noPhone(existing.phone) && !noPhone(account.phone) ? { phone: account.phone as string } : {}),
  };
  if (Object.keys(missing).length) await update(ref(db(), `${session.base}/clients/${existing.id}`), missing);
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
    ...(prefill.memberId ? { memberId: prefill.memberId } : {}),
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
    await commit(session.base, updates);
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
  /** Sessao de uma serie: id do primeiro atendimento. */
  seriesId?: string;
  /** Orcamento aprovado que originou este agendamento: marca o item como agendado (e o orcamento todo, se era o ultimo). */
  quote?: { token: string; procedureId: string; last: boolean };
  /** Este atendimento e o RETORNO de um procedimento (returns/{id}): sem cobranca; o retorno passa a "agendado". */
  returnId?: string;
  /** Consumo de produtos combinado ao agendar, quando difere do padrao do procedimento (ja com os extras), e a explicacao de cada um. */
  plannedUsage?: Record<string, number>;
  plannedNotes?: Record<string, string>;
  /** Resumo do que passa do padrao ("Toxina: 3 ml (padrao 2)"): vai na linha do tempo e no aviso ao administrador. Vazio = nada acima do padrao. */
  plannedOverSummary?: string;
  /** Quem e avisado (gestao) quando o consumo previsto passa do padrao. */
  adminIds?: string[];
}

export class SlotTakenError extends Error {
  constructor() {
    super("Este horário acabou de ser reservado. Escolha outro horário.");
  }
}

/**
 * Recusa um horario que cai num bloqueio do profissional (folga, almoco, ferias...) ou que usa uma sala/equipamento ja
 * ocupado por outro atendimento. A trava de sala/equipamento tambem e garantida pelas regras do banco (resourceSlots).
 */
async function assertAgendaFree(
  session: Session,
  input: { date: string; start: string; end: string; professionalId: string; resourceIds: string[]; exceptId?: string },
) {
  const [offSnap, ...resourceSnaps] = await Promise.all([
    get(ref(db(), `${session.base}/timeOff`)),
    ...input.resourceIds.map((resourceId) => get(ref(db(), `${session.base}/resourceSlots/${input.date}/${resourceId}`))),
  ]);
  const blocked = timeOffConflict(Object.values((offSnap.val() ?? {}) as Record<string, TimeOff>), input.professionalId, input.date, input);
  if (blocked) throw new Error(`Horário bloqueado na agenda (${blocked}). Escolha outro horário.`);
  const keys = lockKeys(input);
  for (const [index, snap] of resourceSnaps.entries()) {
    const locks = (snap.val() ?? {}) as Record<string, string>;
    if (keys.some((key) => locks[key] && locks[key] !== input.exceptId)) {
      const resource = ((await get(ref(db(), `${session.base}/resources/${input.resourceIds[index]}`))).val() ?? null) as Resource | null;
      throw new Error(`${resource?.name ?? "A sala/equipamento"} já está em uso nesse horário. Escolha outro horário.`);
    }
  }
}

/** Libera as travas de sala/equipamento de um atendimento (cancelamento, falta ou reagendamento). */
function releaseResources(updates: Updates, appointment: Pick<Appointment, "date" | "start" | "end" | "resourceIds">) {
  for (const resourceId of appointment.resourceIds ?? []) {
    for (const key of lockKeys(appointment)) updates[`resourceSlots/${appointment.date}/${resourceId}/${key}`] = null;
  }
}

/**
 * Conta de cliente (portal) que corresponde a uma ficha ainda sem vinculo, achada pelo celular ou e-mail. Assim o horario marcado
 * pela equipe aparece para o cliente que ja criou conta, mesmo que a ficha tenha sido cadastrada depois.
 */
async function findAccountFor(session: Session, client: Pick<Client, "phone" | "email">): Promise<WithId<Account> | null> {
  const lookups: [string, string][] = [];
  const phone = client.phone?.trim();
  if (phone) lookups.push(["phone", phone], ["phone", formatPhone(phone)]);
  if (client.email?.trim()) lookups.push(["email", client.email.trim()]);
  for (const [field, value] of lookups) {
    const snap = await get(query(ref(db(), `${session.base}/accounts`), orderByChild(field), equalTo(value))).catch(() => null);
    for (const [id, account] of Object.entries((snap?.val() ?? {}) as Record<string, Account>)) {
      // Livre: nunca teve ficha, ou a ficha que tinha foi excluida (o `clientId` ficou apontando para o vazio).
      if (!account.clientId || !(await get(ref(db(), `${session.base}/clients/${account.clientId}`))).exists()) return { ...account, id };
    }
  }
  return null;
}

async function withLinkedAccount(session: Session, client: WithId<Client>, requestClientUid?: string): Promise<WithId<Client>> {
  if (client.uid || requestClientUid) return client;
  const account = await findAccountFor(session, client);
  if (!account) return client;
  await linkAccountToClient(session, account.id, client).catch(() => undefined);
  return { ...client, uid: account.id };
}

/** Mensagem automatica da clinica na conversa do cliente (so se ele tem conta). Nunca trava a acao principal. */
function tellClient(session: Session, clientUid: string | undefined, clientName: string, text: string): Promise<void> {
  if (!clientUid) return Promise.resolve();
  return sendChatMessage(session.base, clientUid, "equipe", { uid: session.uid, name: session.clinic.name.slice(0, 100) }, clientName, text).catch(() => undefined);
}

export async function createAppointment(session: Session, input: AppointmentInput): Promise<string> {
  const { date, start, procedure, professional } = input;
  const client = await withLinkedAccount(session, input.client, input.requestClientUid);
  const end = addMinutes(start, procedure.durationMin);
  const keys = lockKeys({ start, end });
  const locksPath = `${session.base}/slots/${date}/${professional.id}`;

  const taken = (await get(ref(db(), locksPath))).val() as Record<string, string> | null;
  if (taken && keys.some((key) => key in taken)) throw new SlotTakenError();
  const resourceIds = (procedure.resourceIds ?? []).filter(Boolean);
  await assertAgendaFree(session, { date, start, end, professionalId: professional.id, resourceIds });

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
    // Retorno e cortesia do procedimento ja feito: sem valor e sem sinal.
    price: input.returnId ? 0 : procedure.price,
    status: "agendado",
    notes: input.notes,
    ...(!input.returnId && input.deposit && input.deposit > 0 ? { deposit: input.deposit, depositPaid: false } : {}),
    ...(input.returnId ? { returnId: input.returnId } : {}),
    ...(input.plannedUsage && Object.keys(input.plannedUsage).length ? { plannedUsage: input.plannedUsage } : {}),
    ...(input.plannedNotes && Object.keys(input.plannedNotes).length ? { plannedNotes: Object.fromEntries(Object.entries(input.plannedNotes).map(([productId, text]) => [productId, text.trim().slice(0, 300)]).filter(([, text]) => text)) } : {}),
    requestId: input.requestId,
    ...(input.packageId ? { packageId: input.packageId } : {}),
    ...(resourceIds.length ? { resourceIds } : {}),
    ...(input.seriesId ? { seriesId: input.seriesId } : {}),
    clientUid,
    createdBy: session.uid,
    createdAt: Date.now(),
  });
  const updates: Updates = { [`appointments/${id}`]: appointment };
  if (clientUid) updates[`portal/${clientUid}/appointments/${id}`] = portalFields(appointment);
  if (input.quote) {
    updates[`quotes/${input.quote.token}/scheduled/${input.quote.procedureId}`] = id;
    if (input.quote.last) updates[`quotes/${input.quote.token}/status`] = "agendado";
  }
  if (input.requestId && input.requestClientUid && (await get(ref(db(), `${session.base}/portal/${input.requestClientUid}/requests/${input.requestId}`))).exists()) {
    updates[`portal/${input.requestClientUid}/requests/${input.requestId}/status`] = "confirmado";
    updates[`portal/${input.requestClientUid}/requests/${input.requestId}/handledAt`] = Date.now();
  }
  if (input.requestId) {
    updates[`bookingRequests/${input.requestId}/status`] = "confirmado";
    updates[`bookingRequests/${input.requestId}/appointmentId`] = id;
    updates[`bookingRequests/${input.requestId}/handledByName`] = session.name;
    updates[`bookingRequests/${input.requestId}/handledAt`] = Date.now();
  }
  // As regras do banco recusam sobrescrever uma trava existente: se duas pessoas
  // reservarem o mesmo horario ao mesmo tempo, so a primeira gravacao e aceita.
  for (const key of keys) updates[`slots/${date}/${professional.id}/${key}`] = id;
  for (const resourceId of resourceIds) for (const key of keys) updates[`resourceSlots/${date}/${resourceId}/${key}`] = id;
  addEvent(updates, session, id, "agendado", `${date} ${start} com ${professional.name}${input.requestId ? " · pedido online confirmado" : ""}${input.deposit ? ` · sinal ${formatMoney(input.deposit)}` : ""}`);
  if (input.plannedOverSummary) addEvent(updates, session, id, "estoque", `Consumo previsto acima do padrão: ${input.plannedOverSummary}`.slice(0, 300));
  if (input.returnId) {
    updates[`returns/${input.returnId}/status`] = "agendado";
    updates[`returns/${input.returnId}/returnAppointmentId`] = id;
    updates[`returns/${input.returnId}/scheduledDate`] = date;
    returnEvent(updates, session, input.returnId, "agendado", { date, note: `${start} com ${professional.name}` });
  }

  try {
    await commit(session.base, updates);
  } catch (error) {
    if (/permission[_ ]denied/i.test(String((error as Error).message))) throw new SlotTakenError();
    throw error;
  }

  logAudit(session, {
    action: input.seriesId ? "Agendou sessão de série" : "Agendou atendimento",
    target: `${client.name} · ${procedure.name}`,
    detail: `${date} ${start} com ${professional.name}`,
    area: "Agenda",
  });
  // Produto previsto acima do padrao: a gestao fica sabendo ja ao agendar (o administrador nao precisa se avisar).
  if (input.plannedOverSummary && !session.canRelease && input.adminIds?.length) {
    await notify(session, input.adminIds, {
      title: "Uso de produto previsto acima do padrão",
      body: `${session.name} agendou ${procedure.name} (${client.name}, ${date.split("-").reverse().slice(0, 2).join("/")} às ${start}) com ${input.plannedOverSummary}`.slice(0, 220),
      type: "estoque",
      href: `/agenda?data=${date}&abrir=${id}`,
    }).catch(() => undefined);
  }
  if (!input.seriesId) void tellClient(session, clientUid, client.name, bookedMessage(client.name, { procedureName: procedure.name, date, start, professionalName: professional.name }));
  await notify(session, [professional.id], {
    title: "Novo agendamento",
    body: `${procedure.name} com ${client.name} em ${date.split("-").reverse().join("/")} às ${start}`,
    type: "agenda",
    href: `/agenda?data=${date}`,
  });
  return id;
}

/**
 * Confirmar, cancelar ou marcar falta. Cancelamento e falta liberam o horario. Um cancelamento de hoje em diante
 * oferece a vaga para a lista de espera (`offerWaitlist: false` desliga, ex.: ao excluir um profissional).
 */
export async function setAppointmentStatus(
  session: Session,
  appointment: WithId<Appointment>,
  status: Exclude<AppointmentStatus, "concluido">,
  options: { offerWaitlist?: boolean; /** Aplicado a partir da resposta do cliente no link do lembrete. */ viaLink?: boolean } = {},
) {
  const updates: Updates = { [`appointments/${appointment.id}/status`]: status };
  mirror(updates, appointment.clientUid, appointment.id, { status });
  addEvent(updates, session, appointment.id, options.viaLink ? `${status}_link` : status, options.viaLink ? `Resposta de ${appointment.clientName} no link do lembrete` : undefined);
  if (status === "cancelado" || status === "faltou") {
    for (const key of lockKeys(appointment)) {
      updates[`slots/${appointment.date}/${appointment.professionalId}/${key}`] = null;
    }
    releaseResources(updates, appointment);
    // Retorno que ia acontecer neste atendimento: volta a ficar pendente (com o registro de que a pessoa faltou ou desmarcou).
    if (appointment.returnId) {
      updates[`returns/${appointment.returnId}/status`] = "pendente";
      updates[`returns/${appointment.returnId}/returnAppointmentId`] = null;
      updates[`returns/${appointment.returnId}/scheduledDate`] = null;
      returnEvent(updates, session, appointment.returnId, status === "faltou" ? "faltou" : "contato", {
        date: appointment.date,
        ...(status === "cancelado" ? { note: `O retorno agendado para ${appointment.date.split("-").reverse().join("/")} foi desmarcado.` } : {}),
      });
    }
  }
  await commit(session.base, updates);
  logAudit(session, {
    action: status === "confirmado" ? "Confirmou atendimento" : status === "cancelado" ? "Cancelou atendimento" : status === "faltou" ? "Registrou falta" : "Alterou atendimento",
    target: `${appointment.clientName} · ${appointment.procedureName}`,
    detail: `${appointment.date} ${appointment.start} com ${appointment.professionalName}`,
    area: "Agenda",
  });
  if (!options.viaLink && (status === "confirmado" || status === "cancelado")) {
    const info = { procedureName: appointment.procedureName, date: appointment.date, start: appointment.start, professionalName: appointment.professionalName };
    void tellClient(session, appointment.clientUid, appointment.clientName, status === "confirmado" ? confirmedMessage(info) : cancelledMessage(info));
  }
  if (status === "cancelado" && options.offerWaitlist !== false && appointment.date >= toISODate(new Date())) {
    // Efeito colateral: uma falha aqui nunca desfaz o cancelamento.
    void offerFreedSlot(session, appointment).catch(() => undefined);
  }
}

/**
 * Recepcao marca que a pessoa chegou (ou desfaz). Ao chegar, o profissional recebe um aviso no sino e o passo entra na
 * linha do tempo do atendimento, tudo na mesma gravacao.
 */
export async function setArrived(session: Session, appointment: WithId<Appointment>, arrived: boolean) {
  const updates: Updates = { [`appointments/${appointment.id}/arrivedAt`]: arrived ? Date.now() : null };
  if (!arrived) updates[`appointments/${appointment.id}/startedAt`] = null;
  addEvent(updates, session, appointment.id, arrived ? "chegou" : "chegada_desfeita");
  await commit(session.base, updates);
  if (arrived && appointment.professionalId !== session.uid) {
    await notify(session, [appointment.professionalId], {
      title: "Cliente chegou",
      body: `${appointment.clientName} chegou para ${appointment.procedureName} (${appointment.start}).`,
      type: "agenda",
      href: `/agenda?data=${appointment.date}&abrir=${appointment.id}`,
    }).catch(() => undefined);
  }
}

/** Comeca o atendimento de quem ja chegou (sai da espera e entra em "Em atendimento"). */
export async function startService(session: Session, appointment: WithId<Appointment>) {
  const updates: Updates = { [`appointments/${appointment.id}/startedAt`]: Date.now() };
  if (!appointment.arrivedAt) updates[`appointments/${appointment.id}/arrivedAt`] = Date.now();
  addEvent(updates, session, appointment.id, "iniciado");
  await commit(session.base, updates);
}

/**
 * Vaga aberta: avisa a recepcao e a gestao pelo sino que ha pessoas na lista de espera querendo aquele procedimento,
 * para elas avisarem por SMS (pelo celular de quem usa o sistema) em Lista de espera.
 */
export async function offerFreedSlot(session: Session, appointment: Pick<Appointment, "procedureId" | "procedureName" | "date" | "start">) {
  const snap = await get(query(ref(db(), `${session.base}/waitlist`), orderByChild("status"), equalTo("aguardando")));
  const entries = Object.entries((snap.val() ?? {}) as Record<string, WaitlistEntry>).map(([id, item]) => ({ ...item, id }));
  const matches = waitlistMatches(entries, appointment);
  if (matches.length === 0) return;
  const when = `${appointment.date.split("-").reverse().slice(0, 2).join("/")} às ${appointment.start}`;
  const members = ((await get(ref(db(), `${session.base}/members`))).val() ?? {}) as Record<string, Member>;
  const staff = Object.entries(members)
    .filter(([, member]) => member.active && (hasFullAccess(member.role) || member.role === "recepcao"))
    .map(([id]) => id);
  await notify(
    session,
    staff,
    {
      title: `Vaga aberta: ${appointment.procedureName} (${when})`,
      body: `${matches.length} pessoa(s) na lista de espera querem esse procedimento: ${matches.map((item) => item.name).join(", ")}. Avise por SMS em Lista de espera.`,
      type: "agenda",
      href: "/espera",
    },
    true,
  );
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
  const resourceIds = appointment.resourceIds ?? [];
  await assertAgendaFree(session, { date: input.date, start: input.start, end, professionalId: input.professional.id, resourceIds, exceptId: appointment.id });

  const path = `appointments/${appointment.id}`;
  const updates: Updates = {};
  // Antigas primeiro, novas depois: se os intervalos se sobrepoem, a trava volta ao mesmo valor (aceito pelas regras).
  for (const key of lockKeys(appointment)) updates[`slots/${appointment.date}/${appointment.professionalId}/${key}`] = null;
  for (const key of newKeys) updates[`slots/${input.date}/${input.professional.id}/${key}`] = appointment.id;
  releaseResources(updates, appointment);
  for (const resourceId of resourceIds) for (const key of newKeys) updates[`resourceSlots/${input.date}/${resourceId}/${key}`] = appointment.id;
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
    professionalId: input.professional.id,
    status: "agendado",
  });
  addEvent(updates, session, appointment.id, "reagendado", `de ${appointment.date} ${appointment.start} para ${input.date} ${input.start} com ${input.professional.name}`);
  if (appointment.returnId) {
    updates[`returns/${appointment.returnId}/scheduledDate`] = input.date;
    returnEvent(updates, session, appointment.returnId, "agendado", { date: input.date, note: `Retorno remarcado de ${appointment.date.split("-").reverse().join("/")} ${appointment.start}.` });
  }

  try {
    await commit(session.base, updates);
  } catch (error) {
    if (/permission[_ ]denied/i.test(String((error as Error).message))) throw new SlotTakenError();
    throw error;
  }

  logAudit(session, {
    action: "Reagendou atendimento",
    target: `${appointment.clientName} · ${appointment.procedureName}`,
    detail: `de ${appointment.date} ${appointment.start} para ${input.date} ${input.start} com ${input.professional.name}`,
    area: "Agenda",
  });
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
  const info = { procedureName: appointment.procedureName, date: input.date, start: input.start, professionalName: input.professional.name };
  await tellClient(session, appointment.clientUid, appointment.clientName, rescheduledMessage(info, appointment));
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

/**
 * Anexa o recibo ao pagamento e grava a "impressao digital" da foto (SHA-256): o mesmo arquivo nao serve a dois pagamentos
 * (as regras do banco recusam repetir a impressao digital). Tudo na mesma gravacao atomica do lancamento.
 */
async function attachReceipt(session: Session, updates: Updates, transactionId: string, amount: number, image: string) {
  const hash = await sha256Hex(image);
  const used = await get(ref(db(), `${session.base}/receiptHashes/${hash}`)).catch(() => null);
  if (used?.exists()) throw new Error("Esta foto de recibo já foi usada em outro pagamento. Tire uma foto nova do comprovante deste pagamento.");
  updates[`receipts/${transactionId}`] = { ...receiptEntry(session, transactionId, amount, image), hash };
  updates[`receiptHashes/${hash}`] = { transactionId, by: session.uid, at: serverTimestamp() };
}

/** Marca (ou, com `null`, desmarca) o dia em que a equipe foi avisada por SMS de pagamentos em aberto. */
export async function markOverdueSms(session: Session, appointmentIds: string[], date: string | null) {
  if (appointmentIds.length === 0) return;
  const updates: Updates = {};
  for (const id of appointmentIds) updates[`appointments/${id}/overdueSmsDate`] = date;
  await commit(session.base, updates);
}

/** Campos de parcelamento gravados no lancamento: so existem para cartao de credito parcelado. */
/** Taxa da maquininha deste recebimento (so cartao, e so se a clinica informou as taxas em Configuracoes). */
function feeFields(session: Session, method: PaymentMethod, amount: number, installments?: Installments | null) {
  const fee = cardFee(amount, method, method === "credito" ? installments?.count : undefined, session.clinic.cardFees);
  return fee > 0 ? { fee } : {};
}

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
  /** Retorno que este procedimento pede (datas pela regra do procedimento); ignorado se o proprio atendimento ja e um retorno. */
  returnPlan?: ReturnPlan | null;
  /** Materiais do procedimento no momento da conclusao (a ficha padrao). */
  materials: Record<string, number>;
  /** O que foi de fato usado (padrao ajustado e produtos extras). Sem isso vale o padrao. */
  used?: Record<string, number>;
  /** Explicacao de cada produto usado acima do padrao ou fora da ficha (obrigatoria para quem nao e da gestao). */
  justifications?: Record<string, string>;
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
  addEvent(updates, session, appointment.id, "concluido", `${appointment.procedureName} com ${appointment.professionalName}`);

  const lowStock: string[] = [];
  const consumed: string[] = [];
  const flagged: string[] = [];
  for (const [productId, quantity] of Object.entries(input.used ?? input.materials)) {
    const product = input.products.get(productId);
    if (!product || !(quantity > 0)) continue;
    // Padrao: o que a ficha do procedimento preve. Acima disso (ou produto fora da ficha) a pessoa explica e a gestao confere.
    const expected = input.materials[productId] ?? 0;
    const over = quantity > expected + QTY_EPSILON;
    const justification = input.justifications?.[productId]?.trim() ?? "";
    if (over && !session.isAdmin && justification.length < 5) throw new Error(`Explique por que usou ${formatQty(quantity, product.unit)} de ${product.name} (o padrão é ${formatQty(expected, product.unit)}).`);
    // Uma unica baixa padrao por atendimento e produto (a chave e "atendimento:produto"); o resto tem chave propria.
    const movementId = over || expected === 0 ? newKey(`${session.base}/stockMovements`) : `${appointment.id}:${productId}`;
    // increment() e resolvido no servidor: duas baixas simultaneas nao se sobrescrevem.
    updates[`products/${productId}/quantity`] = increment(-quantity);
    updates[`products/${productId}/lastMovement`] = movementId;
    const movement: StockMovement = {
      productId,
      productName: product.name,
      type: "saida",
      quantity,
      delta: -quantity,
      reason: `Atendimento: ${appointment.procedureName} (${appointment.clientName})`.slice(0, 300),
      appointmentId: appointment.id,
      procedureId: appointment.procedureId,
      expected,
      ...(justification ? { justification: justification.slice(0, 300) } : {}),
      ...(over && !session.isAdmin ? { review: "pendente" as const } : {}),
      userId: session.uid,
      userName: session.name,
      createdAt: now,
    };
    updates[`stockMovements/${movementId}`] = movement;
    consumed.push(`${formatQty(quantity, product.unit)} de ${product.name}`);
    if (over) flagged.push(`${product.name}: ${formatQty(quantity, product.unit)} (padrão ${formatQty(expected, product.unit)})`);
    if (product.quantity > product.minQuantity && product.quantity - quantity <= product.minQuantity) {
      lowStock.push(product.name);
    }
  }

  if (consumed.length) addEvent(updates, session, appointment.id, "estoque", `Baixou: ${consumed.join(", ")}${flagged.length ? ` · acima do padrão: ${flagged.join("; ")}` : ""}`);

  // Retorno: este atendimento era o retorno de outro (fecha aquele), ou o procedimento pede que a pessoa volte (cria o retorno).
  if (appointment.returnId) {
    updates[`returns/${appointment.returnId}/status`] = "realizado";
    returnEvent(updates, session, appointment.returnId, "realizado", { date: appointment.date });
  } else if (input.returnPlan) {
    const returnId = newKey(`${session.base}/returns`);
    updates[`returns/${returnId}`] = {
      clientId: appointment.clientId,
      clientName: appointment.clientName,
      procedureId: appointment.procedureId,
      procedureName: appointment.procedureName,
      professionalId: appointment.professionalId,
      professionalName: appointment.professionalName,
      appointmentId: appointment.id,
      originDate: appointment.date,
      dueDate: input.returnPlan.dueDate,
      limitDate: input.returnPlan.limitDate,
      ...(input.returnPlan.note ? { note: input.returnPlan.note.slice(0, 400) } : {}),
      status: "pendente",
      createdAt: serverTimestamp(),
      createdBy: session.uid,
      events: { [newKey(`${session.base}/returns/${returnId}/events`)]: { at: serverTimestamp(), by: session.uid, byName: session.name.slice(0, 60), kind: "criado" } },
    };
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
      ...feeFields(session, input.method, due, input.installments),
      createdBy: session.uid,
      createdAt: now,
    };
    const transactionId = newKey(`${session.base}/transactions`);
    updates[`transactions/${transactionId}`] = transaction;
    if (receipt) await attachReceipt(session, updates, transactionId, due, receipt);
    addEvent(updates, session, appointment.id, "pagamento", `${formatMoney(due)} · ${input.method}${receipt ? " · recibo anexado" : ""}`, transactionId);
  }

  await commit(session.base, updates);
  logAudit(session, {
    action: "Concluiu atendimento",
    target: `${appointment.clientName} · ${appointment.procedureName}`,
    detail: `${appointment.date} ${appointment.start}${due > 0 && input.paid ? ` · ${input.method} ${formatMoney(due)}` : " · sem pagamento agora"}`,
    area: "Agenda",
  });

  if (lowStock.length) {
    const alert = { title: "Estoque baixo", body: `${lowStock.join(", ")} atingiu o estoque mínimo.` };
    await notify(session, input.adminIds, { ...alert, type: "estoque", href: "/estoque" }, true);
  }
  if (flagged.length && !session.isAdmin) {
    await notify(session, input.adminIds, {
      title: "Uso de produto acima do padrão",
      body: `${session.name} em ${appointment.procedureName} (${appointment.clientName}): ${flagged.join("; ").slice(0, 160)}. Confira em Estoque.`,
      type: "estoque",
      href: "/estoque",
    });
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
  await assertMonthOpen(session, input.date);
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
    ...feeFields(session, input.method, input.amount, input.installments),
    createdBy: session.uid,
    createdAt: now,
  };
  const transactionId = newKey(`${session.base}/transactions`);
  const updates: Updates = { [`transactions/${transactionId}`]: transaction };
  await attachReceipt(session, updates, transactionId, input.amount, receipt);
  if (appointment) addEvent(updates, session, appointment.id, "pagamento", `${formatMoney(input.amount)} · ${input.method} · recibo anexado`, transactionId);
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
  await commit(session.base, updates);
  logAudit(session, { action: "Registrou pagamento", target: description, detail: `${formatMoney(input.amount)} · ${input.method}`, area: "Financeiro" });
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
    ...feeFields(session, method, amount, installments),
    createdBy: session.uid,
    createdAt: Date.now(),
  };
  const transactionId = newKey(`${session.base}/transactions`);
  const updates: Updates = {
    [`appointments/${appointment.id}/depositPaid`]: true,
    [`transactions/${transactionId}`]: transaction,
  };
  await attachReceipt(session, updates, transactionId, amount, receipt);
  mirror(updates, appointment.clientUid, appointment.id, { depositPaid: true });
  addEvent(updates, session, appointment.id, "sinal", `${formatMoney(amount)} · ${method} · recibo anexado`, transactionId);
  await commit(session.base, updates);
  logAudit(session, { action: "Recebeu sinal", target: `${appointment.clientName} · ${appointment.procedureName}`, detail: `${formatMoney(amount)} · ${method}`, area: "Financeiro" });
}

/* ------------------------- Pedidos de agendamento e fichas ------------------------- */

/** Atualiza o andamento de um pedido da pagina publica (contatado, recusado...). */
export async function updateBookingRequest(session: Session, id: string, data: { status: BookingStatus; staffNote?: string }) {
  const request = ((await get(ref(db(), `${session.base}/bookingRequests/${id}`))).val() ?? null) as BookingRequest | null;
  await patchItem(`${session.base}/bookingRequests/${id}`, {
    status: data.status,
    handledByName: session.name,
    handledAt: Date.now(),
    ...(data.staffNote ? { staffNote: data.staffNote } : {}),
  });
  // Pedido de quem tem conta: o cliente ve a resposta no portal e na conversa.
  if (request?.clientUid && data.status === "recusado") {
    const mine = `${session.base}/portal/${request.clientUid}/requests/${id}`;
    if ((await get(ref(db(), mine))).exists()) await update(ref(db(), mine), { status: "recusado", handledAt: Date.now() }).catch(() => undefined);
    void tellClient(session, request.clientUid, request.name, requestDeclinedMessage({ procedureName: request.procedureName ?? "horário", date: request.date, start: request.start }));
  }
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

/**
 * Movimentacao manual do estoque. Quem nao e da gestao so registra SAIDA, sempre com o motivo e uma explicacao: ela fica
 * "pendente" ate a gestao conferir (autorizar ou marcar como sem autorizacao, que pode ser cobrada no salario). Entrada e ajuste
 * de saldo sao so da gestao. Toda mudanca de saldo aponta para a movimentacao (as regras do banco exigem).
 */
export async function moveStock(
  session: Session,
  product: WithId<Product>,
  type: MovementType,
  quantity: number,
  reason: string,
  extra: { category?: MovementCategory; justification?: string; notifyIds?: string[] } = {},
) {
  const manager = session.isAdmin;
  if (!manager && type !== "saida") throw new Error("Só a gestão dá entrada ou ajusta o saldo do estoque. Registre a saída com o motivo.");
  const justification = extra.justification?.trim() ?? "";
  if (!manager && justification.length < 5) throw new Error("Explique a retirada (pelo menos 5 letras): para quem, para quê.");
  const delta = type === "entrada" ? quantity : type === "saida" ? -quantity : round3(quantity - product.quantity);
  const id = newKey(`${session.base}/stockMovements`);
  const movement: StockMovement = {
    productId: product.id,
    productName: product.name,
    type,
    quantity,
    delta,
    reason: reason.slice(0, 300),
    ...(extra.category ? { category: extra.category } : {}),
    ...(justification ? { justification: justification.slice(0, 300) } : {}),
    ...(!manager && type === "saida" ? { review: "pendente" as const } : {}),
    userId: session.uid,
    userName: session.name,
    createdAt: Date.now(),
  };
  await commit(session.base, {
    [`products/${product.id}/quantity`]: type === "ajuste" ? quantity : increment(delta),
    [`products/${product.id}/lastMovement`]: id,
    [`stockMovements/${id}`]: movement,
  });
  const pending = movement.review === "pendente";
  logAudit(session, {
    action: type === "entrada" ? "Deu entrada no estoque" : type === "saida" ? "Deu saída no estoque" : "Ajustou o estoque",
    target: product.name,
    detail: `${formatQty(quantity, product.unit)}${reason ? ` · ${reason}` : ""}${pending ? " · aguardando conferência da gestão" : ""}`,
    area: "Estoque",
    refType: "stockMovements",
    refId: id,
  });
  if (pending && extra.notifyIds?.length) {
    await notify(session, extra.notifyIds, { title: "Retirada de estoque para conferir", body: `${session.name} retirou ${formatQty(quantity, product.unit)} de ${product.name}: ${justification.slice(0, 80)}`, type: "estoque", href: "/estoque" });
  }
}

/** A gestao confere uma saida pendente: autoriza, ou marca "sem autorizacao" (e a administracao pode cobrar no salario). */
export async function reviewMovement(session: Session, movement: WithId<StockMovement>, decision: "autorizada" | "sem_autorizacao", note?: string) {
  if (movement.review !== "pendente") throw new Error("Esta retirada já foi conferida.");
  if (movement.userId === session.uid) throw new Error("Outra pessoa da gestão precisa conferir a sua retirada.");
  const why = note?.trim() ?? "";
  if (decision === "sem_autorizacao" && why.length < 3) throw new Error("Explique por que não foi autorizada (pelo menos 3 letras).");
  await update(ref(db(), `${session.base}/stockMovements/${movement.id}`), {
    review: decision,
    reviewedBy: session.uid,
    reviewedByName: session.name.slice(0, 60),
    reviewedAt: serverTimestamp(),
    ...(why ? { reviewNote: why.slice(0, 300) } : {}),
  });
  logAudit(session, {
    action: decision === "autorizada" ? "Autorizou retirada de estoque" : "Marcou retirada de estoque sem autorização",
    target: `${movement.quantity} de ${movement.productName}`,
    detail: `${movement.userName}${why ? ` · ${why}` : ""}`,
    area: "Estoque",
    refType: "stockMovements",
    refId: movement.id,
  });
  await notify(session, [movement.userId], {
    title: decision === "autorizada" ? "Retirada autorizada" : "Retirada sem autorização",
    body: `${movement.quantity} de ${movement.productName}: ${decision === "autorizada" ? "a gestão autorizou." : `a gestão não autorizou${why ? ` (${why})` : ""}. Pode ser cobrada no salário.`}`,
    type: "estoque",
    href: "/estoque",
  });
}

/** Contagem cega do estoque (so a gestao): o que foi contado vira o novo saldo; a diferenca fica registrada com o valor. */
export async function applyStockCount(session: Session, lines: CountLine[], note: string) {
  if (!session.isAdmin) throw new Error("Só a gestão confere e ajusta o estoque.");
  const changed = lines.filter((line) => line.difference !== 0);
  if (changed.length === 0) return { adjusted: 0, shortage: 0 };
  const why = note.trim();
  if (changed.some((line) => line.difference < 0) && why.length < 3) throw new Error("Há falta no estoque: explique o que aconteceu (pelo menos 3 letras).");
  const updates: Updates = {};
  const now = Date.now();
  for (const line of changed) {
    const id = newKey(`${session.base}/stockMovements`);
    const movement: StockMovement = {
      productId: line.productId,
      productName: line.name,
      type: "ajuste",
      quantity: line.counted,
      delta: line.difference,
      reason: `Contagem de estoque${why ? `: ${why}` : ""}`.slice(0, 300),
      systemQuantity: line.system,
      counted: line.counted,
      userId: session.uid,
      userName: session.name,
      createdAt: now,
    };
    updates[`stockMovements/${id}`] = movement;
    updates[`products/${line.productId}/quantity`] = line.counted;
    updates[`products/${line.productId}/lastMovement`] = id;
  }
  await update(ref(db(), session.base), updates);
  const shortage = changed.filter((line) => line.value < 0).reduce((sum, line) => sum - line.value, 0);
  logAudit(session, {
    action: "Contou o estoque",
    target: `${lines.length} produto(s) contado(s)`,
    detail: `${changed.length} com diferença${shortage ? ` · falta de ${formatMoney(shortage)} em custo` : ""}${why ? ` · ${why}` : ""}`,
    area: "Estoque",
  });
  return { adjusted: changed.length, shortage };
}

/* ----------------------------- Pagamento e salarios: descontos ----------------------------- */

export interface SalaryDiscountInput {
  member: { id: string; name: string };
  /** Mes da folha ("yyyy-MM"). */
  month: string;
  /** Centavos. */
  amount: number;
  kind: DiscountKind;
  reason: string;
  /** Saidas de estoque cobradas (viram "sem autorizacao" e ficam ligadas ao desconto). */
  movements?: WithId<StockMovement>[];
}

/** Lanca um desconto no salario (so o administrador). A pessoa e avisada e ve o desconto no extrato dela. */
export async function createSalaryDiscount(session: Session, input: SalaryDiscountInput): Promise<string> {
  if (!session.canRelease) throw new Error("Só o administrador lança desconto no salário.");
  if (!(input.amount > 0)) throw new Error("Informe o valor do desconto.");
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error("Explique o motivo do desconto (pelo menos 3 letras).");
  const id = newKey(`${session.base}/salaryDiscounts`);
  const discount = {
    memberId: input.member.id,
    memberName: input.member.name.slice(0, 60),
    month: input.month,
    amount: Math.round(input.amount),
    kind: input.kind,
    reason: reason.slice(0, 300),
    ...(input.movements?.length ? { movementIds: Object.fromEntries(input.movements.map((movement) => [movement.id, true])) } : {}),
    status: "ativo",
    createdBy: session.uid,
    createdByName: session.name.slice(0, 60),
    createdAt: serverTimestamp(),
  };
  const updates: Updates = { [`salaryDiscounts/${id}`]: discount };
  for (const movement of input.movements ?? []) {
    if (movement.userId !== input.member.id) throw new Error("A retirada escolhida é de outra pessoa.");
    if (movement.discountId) throw new Error("Uma das retiradas já foi cobrada em outro desconto.");
    updates[`stockMovements/${movement.id}/discountId`] = id;
    if (movement.review !== "sem_autorizacao") {
      updates[`stockMovements/${movement.id}/review`] = "sem_autorizacao";
      updates[`stockMovements/${movement.id}/reviewedBy`] = session.uid;
      updates[`stockMovements/${movement.id}/reviewedByName`] = session.name.slice(0, 60);
      updates[`stockMovements/${movement.id}/reviewedAt`] = serverTimestamp();
    }
  }
  await update(ref(db(), session.base), updates);
  logAudit(session, { action: "Lançou desconto no salário", target: input.member.name, detail: `${formatMoney(input.amount)} · ${reason}`, area: "Equipe", refType: "salaryDiscounts", refId: id });
  await notify(session, [input.member.id], {
    title: "Desconto no seu salário",
    body: `${formatMoney(input.amount)} em ${input.month}: ${reason.slice(0, 100)}. Veja os detalhes e marque “estou ciente” em Extrato.`,
    type: "pagamento",
    href: "/extrato",
  });
  return id;
}

/** Cancela um desconto (so o administrador): ele continua no historico, mas deixa de contar. */
export async function cancelSalaryDiscount(session: Session, discount: WithId<SalaryDiscount>, reason: string) {
  if (!session.canRelease) throw new Error("Só o administrador cancela desconto no salário.");
  const why = reason.trim();
  if (why.length < 5) throw new Error("Informe o motivo do cancelamento (pelo menos 5 letras).");
  await update(ref(db(), `${session.base}/salaryDiscounts/${discount.id}`), {
    status: "cancelado",
    cancelledBy: session.uid,
    cancelledByName: session.name.slice(0, 60),
    cancelledAt: serverTimestamp(),
    cancelReason: why.slice(0, 300),
  });
  logAudit(session, { action: "Cancelou desconto no salário", target: discount.memberName, detail: `${formatMoney(discount.amount)} · ${why}`, area: "Equipe", refType: "salaryDiscounts", refId: discount.id, reason: why });
  await notify(session, [discount.memberId], { title: "Desconto cancelado", body: `O desconto de ${formatMoney(discount.amount)} de ${discount.month} foi cancelado: ${why.slice(0, 100)}.`, type: "pagamento", href: "/extrato" });
}

/** A propria pessoa marca que viu o desconto ("estou ciente"). */
export async function acknowledgeSalaryDiscount(session: Session, discount: WithId<SalaryDiscount>) {
  await update(ref(db(), `${session.base}/salaryDiscounts/${discount.id}`), { ackAt: serverTimestamp() });
}

/** Valor sugerido para cobrar um conjunto de saidas (so o que e cobravel de cada uma). */
export function chargeTotal(movements: WithId<StockMovement>[], costs: Map<string, number>): number {
  return movements.reduce((sum, movement) => sum + chargeableValue(movement, costs), 0);
}

/* -------------------------------------- Compras -------------------------------------- */

export interface PurchaseInput {
  items: PurchaseItem[];
  justification: string;
  urgency: Urgency;
  category?: PurchaseCategory;
  /** Fornecedor ja conhecido (so a gestao escolhe; quem pede nao precisa saber). */
  supplier?: { id: string; name: string };
}

export function purchaseTotal(items: PurchaseItem[]): number {
  return Math.round(items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0));
}

export async function createPurchase(session: Session, input: PurchaseInput, adminIds: string[]) {
  const total = purchaseTotal(input.items);
  const purchase: Purchase = {
    items: input.items.map(compact),
    ...(input.category ? { category: input.category } : {}),
    ...(input.supplier ? { supplierId: input.supplier.id, supplierName: input.supplier.name } : {}),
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
    title: "Novo pedido de compra",
    body: `${session.name} pediu ${input.items.map((item) => item.name).slice(0, 3).join(", ")}${input.items.length > 3 ? "..." : ""}. Motivo: ${input.justification.slice(0, 80)}`.slice(0, 220),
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
  // A resposta volta para quem pediu: sim ou nao, com o recado de quem decidiu.
  await notify(session, [purchase.requestedBy], {
    title: approved ? "Pedido de compra: sim, vamos comprar" : "Pedido de compra: não vamos comprar",
    body: `${purchaseTitle(purchase)}. ${note ? `${session.name}: ${note}` : approved ? `${session.name} aprovou o seu pedido.` : `${session.name} não aprovou o seu pedido.`}`.slice(0, 220),
    type: "compra",
    href: "/compras",
  });
}

/** Recebimento: entra no estoque (criando o produto se for novo) e lanca a despesa. */
export async function receivePurchase(session: Session, purchase: WithId<Purchase>, use?: ApprovalUse) {
  if (purchase.total > 0) requireApproval(session, purchase.total, use);
  const now = Date.now();
  const updates: Updates = {
    [`purchases/${purchase.id}/status`]: "recebida",
    [`purchases/${purchase.id}/receivedAt`]: now,
  };
  // Item novo so entra no estoque quando o pedido e de material (categoria de estoque); equipamento e servico viram so despesa.
  const stockCategory = PURCHASE_CATEGORIES.find((entry) => entry.value === purchase.category)?.stock !== false;
  // Produto de cada item (o novo ganha o id aqui): o historico de precos do fornecedor liga o preco ao produto.
  const productIds = new Map<PurchaseItem, string>();
  for (const item of purchase.items) {
    if (!item.productId && !stockCategory) continue;
    const productId = item.productId ?? newKey(`${session.base}/products`);
    productIds.set(item, productId);
    if (item.productId) {
      updates[`products/${productId}/quantity`] = increment(item.quantity);
      updates[`products/${productId}/cost`] = item.unitCost;
    } else {
      const product: Product = { name: item.name, unit: item.unit?.trim() || "un", quantity: item.quantity, minQuantity: 0, cost: item.unitCost };
      updates[`products/${productId}`] = product;
    }
    const movement: StockMovement = {
      productId,
      productName: item.name,
      type: "entrada",
      quantity: item.quantity,
      delta: item.quantity,
      reason: "Compra recebida",
      purchaseId: purchase.id,
      userId: session.uid,
      userName: session.name,
      createdAt: now,
    };
    const movementId = newKey(`${session.base}/stockMovements`);
    updates[`stockMovements/${movementId}`] = movement;
    updates[`products/${productId}/lastMovement`] = movementId;
  }
  // Preco pago a cada fornecedor, por produto: alimenta o historico em Fornecedores (e o comparativo entre compras).
  if (purchase.supplierId) {
    const date = toISODate(new Date());
    for (const item of purchase.items) {
      if (!(item.quantity > 0)) continue;
      const priceId = newKey(`${session.base}/supplierPrices/${purchase.supplierId}`);
      updates[`supplierPrices/${purchase.supplierId}/${priceId}`] = compact<SupplierPrice>({
        productId: productIds.get(item),
        productName: item.name,
        unit: item.unit,
        unitCost: item.unitCost,
        quantity: item.quantity,
        packLabel: item.packLabel,
        packSize: item.packSize,
        date,
        purchaseId: purchase.id,
        at: now,
      });
    }
  }
  // Compra sem valor nao gera despesa (as regras do banco exigem valor maior que zero).
  if (purchase.total > 0) {
    const transaction: Transaction = {
      type: "despesa",
      category: "Compra de material",
      description: use?.title ?? purchaseTitle(purchase),
      amount: purchase.total,
      date: toISODate(new Date()),
      status: "pago",
      purchaseId: purchase.id,
      ...(use ? { approvalId: use.id } : {}),
      createdBy: session.uid,
      createdAt: now,
    };
    updates[`transactions/${use?.targetId ?? newKey(`${session.base}/transactions`)}`] = transaction;
    if (use) spendApproval(updates, session, use.id);
  }
  await commit(session.base, updates);
  await notify(session, [purchase.requestedBy], {
    title: "Compra recebida",
    body: "Os itens que você solicitou já estão no estoque.",
    type: "compra",
    href: "/estoque",
  });
}

/**
 * Antes de receber: a gestao informa de quem comprou e os precos de verdade (o pedido guarda so a estimativa). Grava no pedido e
 * devolve o pedido ja atualizado, que segue para o recebimento (e para a aprovacao, se o valor pedir).
 */
export async function updatePurchaseReceipt(
  session: Session,
  purchase: WithId<Purchase>,
  input: { supplier?: { id: string; name: string } | null; items?: PurchaseItem[] },
): Promise<WithId<Purchase>> {
  const changes: Updates = {};
  const items = input.items ?? purchase.items;
  if (input.items) {
    changes.items = input.items.map(compact);
    changes.total = purchaseTotal(input.items);
  }
  if (input.supplier !== undefined) {
    changes.supplierId = input.supplier?.id ?? null;
    changes.supplierName = input.supplier?.name ?? null;
  }
  if (Object.keys(changes).length === 0) return purchase;
  await patchItem(`${session.base}/purchases/${purchase.id}`, changes, purchaseTitle(purchase));
  return {
    ...purchase,
    items,
    total: purchaseTotal(items),
    ...(input.supplier !== undefined ? { supplierId: input.supplier?.id, supplierName: input.supplier?.name } : {}),
  };
}

/* ------------------------------------- Fornecedores ------------------------------------- */

export interface SupplierInput {
  name: string;
  contact: string;
  phone: string;
  email: string;
  document: string;
  city: string;
  site: string;
  supplies: string;
  terms: string;
  notes: string;
}

/**
 * Cadastra ou edita um fornecedor. Renomear tambem troca o nome nos produtos ligados a ele (`linkedProductIds`), que guardam o nome
 * para a lista e a busca do estoque. Fornecedor nunca e apagado (o historico de compras e precos depende dele): so arquivado.
 */
export async function saveSupplier(session: Session, id: string | null, input: SupplierInput, linkedProductIds: string[] = []): Promise<string> {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Informe o nome do fornecedor.");
  const phone = digitsOnly(input.phone);
  if (phone && !isValidPhone(input.phone)) throw new Error("Telefone inválido. Use o DDD, ex.: (11) 3000-0000 ou (11) 90000-0000.");
  const email = input.email.trim().toLowerCase();
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Error("E-mail inválido.");
  const document = digitsOnly(input.document);
  if (document && document.length !== 11 && document.length !== 14) throw new Error("CPF ou CNPJ inválido: use 11 números (CPF) ou 14 (CNPJ).");
  let site = input.site.trim();
  if (site) {
    if (!/^https?:\/\//i.test(site)) site = `https://${site}`;
    try {
      new URL(site);
    } catch {
      throw new Error("Endereço do site inválido.");
    }
  }
  const fields: Record<string, string> = {
    name,
    contact: input.contact.trim().slice(0, 80),
    phone: phone.slice(0, 20),
    email: email.slice(0, 120),
    document,
    city: input.city.trim().slice(0, 60),
    site: site.slice(0, 120),
    supplies: input.supplies.trim().slice(0, 200),
    terms: input.terms.trim().slice(0, 200),
    notes: input.notes.trim().slice(0, 500),
  };
  const key = id ?? newKey(`${session.base}/suppliers`);
  const updates: Updates = {};
  for (const [field, value] of Object.entries(fields)) updates[`suppliers/${key}/${field}`] = value || null;
  if (!id) {
    updates[`suppliers/${key}/active`] = true;
    updates[`suppliers/${key}/createdAt`] = Date.now();
  } else {
    for (const productId of linkedProductIds) updates[`products/${productId}/supplier`] = name;
  }
  await commit(session.base, updates);
  logAudit(session, { action: id ? "Alterou fornecedor" : "Cadastrou fornecedor", target: name, area: "Estoque", refType: "suppliers", refId: key });
  return key;
}

/** Arquiva (some das escolhas) ou reativa um fornecedor, sem perder as compras e os precos. */
export async function setSupplierActive(supplier: WithId<Supplier>, base: string, active: boolean): Promise<void> {
  await patchItem(`${base}/suppliers/${supplier.id}`, { active }, supplier.name);
}

/* --------------------------------------- Avisos --------------------------------------- */

export interface NoticeInput {
  title: string;
  body: string;
  priority: NoticePriority;
  pinned: boolean;
  /** Quem recebe: so a equipe (padrao), funcionarios escolhidos, so os clientes (portal) ou equipe e clientes. */
  audience?: NoticeAudience;
  /** Com `audience: "selecionados"`: uids dos funcionarios que recebem o aviso. */
  recipients?: string[];
}

export async function publishNotice(session: Session, input: NoticeInput, memberIds: string[]) {
  const { audience = "equipe", recipients = [], ...content } = input;
  const chosen = [...new Set(recipients)];
  if (audience === "selecionados" && chosen.length === 0) throw new Error("Escolha pelo menos um funcionário para receber o aviso.");
  const toTeam = audience !== "clientes";
  const targets = audience === "selecionados" ? chosen : memberIds;
  const id = newKey(`${session.base}/notices`);
  const now = Date.now();
  const updates: Updates = {};
  if (toTeam) {
    const notice: Notice = {
      ...content,
      ...(audience === "selecionados" ? { recipients: Object.fromEntries(chosen.map((uid) => [uid, true as const])) } : {}),
      authorId: session.uid,
      authorName: session.name,
      createdAt: now,
    };
    updates[`notices/${id}`] = notice;
  }
  if (audience === "clientes" || audience === "todos") {
    const clientNotice: ClientNotice = { ...content, authorName: session.name, createdAt: now };
    updates[`clientNotices/${id}`] = clientNotice;
  }
  await commit(session.base, updates);
  logAudit(session, { action: "Publicou aviso", target: input.title, detail: audience, area: "Comunicação" });
  if (toTeam) {
    await notify(session, targets, {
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
  await commit(session.base, updates);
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
    { name: "Ácido hialurônico 1ml", unit: "ml", packLabel: "seringa", packSize: 1, quantity: 12, minQuantity: 4, cost: 38000 },
    { name: "Toxina botulínica 100U", unit: "U", packLabel: "frasco", packSize: 100, quantity: 600, minQuantity: 200, cost: 650 },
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
      materials: { [productIds["Toxina botulínica 100U"]]: 50, [gloves]: 1 },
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
  await commit(session.base, updates);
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
  if (open && choice === "confirmar") await setAppointmentStatus(session, { ...appointment, id: link.appointmentId }, "confirmado", { viaLink: true });
  if (open && choice === "cancelar") await setAppointmentStatus(session, { ...appointment, id: link.appointmentId }, "cancelado", { viaLink: true });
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

/** Sangria (dinheiro tirado da gaveta) ou suprimento (colocado nela), sempre com o motivo. */
export async function addCashMovement(session: Session, date: string, input: { type: "sangria" | "suprimento"; amount: number; reason: string }, use?: ApprovalUse) {
  if (input.amount <= 0) throw new Error("Informe o valor.");
  if (input.reason.trim().length < 3) throw new Error("Informe o motivo (por exemplo: levado ao cofre).");
  if (input.type === "sangria") requireApproval(session, input.amount, use);
  const dayKey = cashDayKey(date, session.uid);
  const movementId = use?.targetId ?? newKey(`${session.base}/cashDays/${dayKey}/movements`);
  const updates: Updates = {
    [`cashDays/${dayKey}/movements/${movementId}`]: {
      type: input.type,
      amount: input.amount,
      reason: input.reason.trim().slice(0, 200),
      at: serverTimestamp(),
      by: session.uid,
      byName: session.name.slice(0, 60),
      ...(use ? { approvalId: use.id } : {}),
    },
  };
  if (use) spendApproval(updates, session, use.id);
  await update(ref(db(), session.base), updates);
  logAudit(session, { action: input.type === "sangria" ? "Fez sangria no caixa" : "Fez suprimento no caixa", target: formatMoney(input.amount), detail: input.reason, area: "Financeiro" });
}

/**
 * Fecha o caixa do dia. Com diferenca entre o contado e o esperado a justificativa e obrigatoria; `recounts` conta
 * quantas vezes a pessoa recontou depois de ver a diferenca (a gestao ve isso nos alertas).
 */
export async function closeCashDay(
  session: Session,
  date: string,
  input: { expectedCash: number; countedCash: number; justification?: string; notes?: string; recounts?: number },
) {
  const difference = input.countedCash - input.expectedCash;
  if (difference !== 0 && (input.justification?.trim().length ?? 0) < 5) throw new Error("Há diferença no caixa: explique o que aconteceu (pelo menos 5 letras).");
  await update(ref(db(), `${session.base}/cashDays/${cashDayKey(date, session.uid)}`), {
    closedAt: serverTimestamp(),
    closedByName: session.name,
    expectedCash: input.expectedCash,
    countedCash: input.countedCash,
    difference,
    ...(input.justification?.trim() ? { justification: input.justification.trim().slice(0, 300) } : {}),
    ...(input.recounts ? { recounts: input.recounts } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  });
  logAudit(session, {
    action: "Fechou o caixa",
    target: date,
    detail: difference === 0 ? "sem diferença" : `${difference > 0 ? "sobra" : "falta"} de ${formatMoney(Math.abs(difference))}`,
    area: "Financeiro",
    ...(input.justification?.trim() ? { reason: input.justification.trim() } : {}),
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
    ...feeFields(session, input.method, input.price, input.installments),
    createdBy: session.uid,
    createdAt: now,
  };
  const transactionId = newKey(`${session.base}/transactions`);
  const updates: Updates = {
    [`clientPackages/${newKey(`${session.base}/clientPackages`)}`]: clientPackage,
    [`transactions/${transactionId}`]: transaction,
  };
  await attachReceipt(session, updates, transactionId, input.price, receipt);
  await commit(session.base, updates);
  logAudit(session, { action: "Vendeu pacote", target: `${input.pkg.name} · ${input.client.name}`, detail: `${formatMoney(input.price)} · ${input.method}`, area: "Financeiro" });
}

/* ---------------------------------- Auditoria e LGPD ---------------------------------- */

/** Registra uma alteracao importante (preco, acesso, exclusao...). Nao deve travar a acao principal: erros sao ignorados. */
/** Area do sistema de um registro, pelo texto da acao (usada quando quem registra nao informa a area). */
export function auditArea(action: string): string {
  const rules: [RegExp, string][] = [
    [/privacidade|lgpd|backup/i, "Privacidade"],
    [/cliente|ficha/i, "Clientes"],
    [/atendimento|agend|falta|bloqueio|sess[ãa]o|sala|equipamento/i, "Agenda"],
    [/pagamento|lan[çc]amento|financ|pre[çc]o|sinal|pacote|compra|caixa|taxa/i, "Financeiro"],
    [/estoque|produto|material|cat[áa]logo|procedimento/i, "Estoque"],
    [/equipe|funcion[áa]rio|acesso|convite|perfil/i, "Equipe"],
    [/configura|cl[íi]nica/i, "Configurações"],
    [/aviso|pend[êe]ncia/i, "Comunicação"],
  ];
  return rules.find(([pattern]) => pattern.test(action))?.[1] ?? "Outros";
}

export function logAudit(
  session: Session,
  entry: { action: string; target: string; detail?: string; area?: string; refType?: string; refId?: string; reason?: string },
): void {
  const data = {
    at: serverTimestamp(),
    userId: session.uid,
    userName: session.name.slice(0, 60),
    action: entry.action.slice(0, 120),
    target: (entry.target || "—").slice(0, 200),
    area: entry.area ?? auditArea(entry.action),
    ...(entry.detail ? { detail: entry.detail.slice(0, 300) } : {}),
    ...(entry.refType && entry.refId ? { refType: entry.refType.slice(0, 30), refId: entry.refId.slice(0, 80) } : {}),
    ...(entry.reason ? { reason: entry.reason.slice(0, 200) } : {}),
  };
  void set(push(ref(db(), `${session.base}/audit`)), data).catch(() => undefined);
}

/**
 * Consulta a auditoria de um periodo (uma leitura so, sem ficar ouvindo o banco): do mais recente ao mais antigo.
 * `from`/`to` em milissegundos; `limit` protege a tela de periodos muito cheios.
 */
export async function fetchAudit(session: Session, range: { from: number; to: number }, limit = 500): Promise<WithId<AuditEntry>[]> {
  const snap = await get(query(ref(db(), `${session.base}/audit`), orderByChild("at"), startAt(range.from), endAt(range.to), limitToLast(limit)));
  return Object.entries((snap.val() ?? {}) as Record<string, AuditEntry>)
    .map(([id, entry]) => ({ ...entry, id }))
    .sort((a, b) => b.at - a.at);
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
  "suppliers",
  "supplierPrices",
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

/**
 * Todos os dados de um cliente (LGPD: acesso e portabilidade): ficha, atendimentos, pacotes, retornos e termos de consentimento
 * (o texto assinado e os dados de quem assinou; a assinatura e a foto ficam de fora para o arquivo nao ficar pesado).
 */
export async function exportClientData(session: Session, client: WithId<Client>) {
  const byClient = async (node: string) =>
    (await get(query(ref(db(), `${session.base}/${node}`), orderByChild("clientId"), equalTo(client.id)))).val();
  const [appointments, packages, returns, consents, health] = await Promise.all([
    byClient("appointments"),
    byClient("clientPackages"),
    byClient("returns").catch(() => null),
    byClient("consents").catch(() => null),
    get(ref(db(), `${session.base}/clientHealth/${client.id}`)).then((snap) => snap.val(), () => null),
  ]);
  return { exportadoEm: new Date().toISOString(), cliente: client, saude: health, atendimentos: appointments, pacotes: packages, retornos: returns, termosDeConsentimento: consents };
}

/* ------------------------------ Catalogo de uma clinica de estetica ------------------------------ */

/** Ids dos procedimentos com atendimento agendado ou confirmado de hoje em diante. */
export async function bookedProcedureIds(session: Session): Promise<Set<string>> {
  const future = await get(query(ref(db(), `${session.base}/appointments`), orderByChild("date"), startAt(toISODate(new Date()))));
  return new Set(
    Object.values((future.val() ?? {}) as Record<string, Appointment>)
      .filter((item) => item.status === "agendado" || item.status === "confirmado")
      .map((item) => item.procedureId),
  );
}

/**
 * Remove os itens escolhidos que vieram do catalogo, seguindo `planCatalogRemoval` (o que esta em uso fica).
 * O historico (atendimentos, lancamentos e movimentacoes de estoque) nao muda.
 */
export async function removeCatalog(
  session: Session,
  input: { productKeys: string[]; procedureKeys: string[]; products: WithId<Product>[]; procedures: WithId<Procedure>[]; includeStock: boolean },
): Promise<RemovalPlan> {
  const plan = planCatalogRemoval({ ...input, bookedProcedureIds: await bookedProcedureIds(session) });
  const updates: Updates = Object.fromEntries([
    ...plan.procedureIds.map((id) => [`procedures/${id}`, null]),
    ...plan.productIds.map((id) => [`products/${id}`, null]),
  ]);
  if (Object.keys(updates).length) await commit(session.base, updates);
  return plan;
}

export interface CatalogImportInput {
  /** Produtos escolhidos (chave `catalogKey` do nome). */
  productKeys: string[];
  /** Procedimentos escolhidos (os materiais que eles usam entram junto, mesmo que nao tenham sido marcados). */
  procedureKeys: string[];
  /** Saldo inicial igual ao minimo sugerido (senao, zerado: a clinica informa o que tem em Movimentar). */
  startAtMinimum: boolean;
  products: WithId<Product>[];
  procedures: WithId<Procedure>[];
}

/**
 * Adiciona ao estoque e aos procedimentos os itens comuns de uma clinica (ver `catalog.ts`). Nao mexe no que ja existe:
 * itens com o mesmo nome (sem diferenciar acentos e maiusculas) sao ignorados. Tudo numa unica gravacao.
 */
export async function importCatalog(session: Session, input: CatalogImportInput): Promise<{ products: number; procedures: number }> {
  const productIds = new Map(input.products.map((item) => [catalogKey(item.name), item.id]));
  const procedureNames = new Set(input.procedures.map((item) => catalogKey(item.name)));
  const chosen = CATALOG_PROCEDURES.filter((item) => input.procedureKeys.includes(catalogKey(item.name)) && !procedureNames.has(catalogKey(item.name)));

  // Produtos escolhidos + os que os procedimentos escolhidos consomem (para a ficha de materiais ficar completa).
  const wanted = new Set(input.productKeys);
  for (const procedure of chosen) for (const [name] of procedure.materials) wanted.add(catalogKey(name));

  const updates: Updates = {};
  let products = 0;
  for (const item of CATALOG_PRODUCTS) {
    const key = catalogKey(item.name);
    if (!wanted.has(key) || productIds.has(key)) continue;
    const id = newKey(`${session.base}/products`);
    productIds.set(key, id);
    const product: Product = {
      name: item.name,
      unit: item.unit,
      category: item.category,
      ...(item.packLabel && item.packSize ? { packLabel: item.packLabel, packSize: item.packSize } : {}),
      quantity: input.startAtMinimum ? item.min : 0,
      minQuantity: item.min,
      cost: item.cost,
    };
    updates[`products/${id}`] = product;
    products++;
  }
  for (const item of chosen) {
    const materials = Object.fromEntries(
      item.materials.flatMap(([name, quantity]) => {
        const id = productIds.get(catalogKey(name));
        return id ? [[id, quantity] as const] : [];
      }),
    );
    const procedure: Procedure = {
      name: item.name,
      category: item.category,
      durationMin: item.durationMin,
      price: item.price,
      active: true,
      ...(Object.keys(materials).length ? { materials } : {}),
    };
    updates[`procedures/${newKey(`${session.base}/procedures`)}`] = procedure;
  }
  if (Object.keys(updates).length) await commit(session.base, updates);
  return { products, procedures: chosen.length };
}

/* --------------------------------------- Meu perfil --------------------------------------- */

export interface ProfileInput {
  phone: string;
  birthDate: string;
  address: Address;
  emergency: { name?: string; phone?: string; relation?: string };
  pixKey: string;
  registry: string;
  bio: string;
}

/** Remove campos vazios (o banco guarda so o que foi preenchido). */
const filled = (data: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(Object.entries(data).flatMap(([key, value]) => (value?.trim() ? [[key, value.trim()]] : [])));

/**
 * O funcionario atualiza os PROPRIOS dados de perfil (celular, nascimento, endereco, contato de emergencia, Pix, registro
 * profissional e apresentacao). Cargo, acesso e comissao continuam so com o administrador (as regras do banco garantem).
 */
export async function saveMyProfile(session: Session, input: ProfileInput) {
  const mine = `${session.base}/members/${session.uid}`;
  const address = filled({ ...input.address, state: input.address.state?.toUpperCase() });
  const emergency = filled(input.emergency);
  const value = (text: string) => text.trim() || null;
  await update(ref(db()), {
    [`${mine}/phone`]: value(input.phone),
    [`${mine}/birthDate`]: value(input.birthDate),
    [`${mine}/address`]: Object.keys(address).length ? address : null,
    [`${mine}/emergency`]: Object.keys(emergency).length ? emergency : null,
    [`${mine}/pixKey`]: value(input.pixKey),
    [`${mine}/registry`]: value(input.registry),
    [`${mine}/bio`]: value(input.bio),
    [`${mine}/profileUpdatedAt`]: Date.now(),
  });
  logAudit(session, { action: "Atualizou o próprio perfil", target: session.name, area: "Equipe" });
}

/** Foto de perfil (JPEG pequeno em data URL) ou `null` para remover. Fica fora do cadastro para nao pesar a lista da equipe. */
export async function setMemberPhoto(session: Session, uid: string, dataUrl: string | null) {
  const path = `${session.base}/memberPhotos/${uid}`;
  if (dataUrl) await set(ref(db(), path), dataUrl);
  else await remove(ref(db(), path));
}

/** Avatar pronto (desenho) escolhido no lugar da foto; `null` volta para as iniciais. */
export async function setMemberAvatar(session: Session, uid: string, avatar: string | null) {
  await update(ref(db()), { [`${session.base}/members/${uid}/avatar`]: avatar });
}

/** Marca (ou desmarca) um item da rotina do dia da recepcao: guarda quem e quando. */
export async function setDayTask(session: Session, date: string, key: string, done: boolean) {
  const path = `${session.base}/dayTasks/${date}/${key}`;
  if (done) await set(ref(db(), path), { by: session.uid, byName: session.name.slice(0, 60), at: serverTimestamp() });
  else await remove(ref(db(), path));
}

/* ------------------------------------- Fichas repetidas ------------------------------------- */

/**
 * Une duas fichas da mesma pessoa: atendimentos e pacotes da ficha repetida passam para a que fica, dados que faltavam
 * sao completados e a ficha repetida vai para a lixeira (da para desfazer). So a gestao.
 */
export async function mergeClients(session: Session, keep: WithId<Client>, drop: WithId<Client>): Promise<{ appointments: number; packages: number }> {
  if (keep.id === drop.id) throw new Error("Escolha duas fichas diferentes.");
  if (keep.uid && drop.uid && keep.uid !== drop.uid) {
    throw new Error("As duas fichas têm contas de cliente diferentes no portal. Unir faria uma delas perder o acesso.");
  }
  const byClient = (collection: string, id: string) => get(query(ref(db(), `${session.base}/${collection}`), orderByChild("clientId"), equalTo(id)));
  // O termo assinado nunca muda (nem de dono): quem tem termos fica; a outra ficha e que se une a ela.
  const signed = await byClient("consents", drop.id).catch(() => null);
  if (signed?.exists()) throw new Error(`A ficha de ${drop.name} tem termo(s) de consentimento assinado(s), que não podem ser transferidos. Mantenha esta ficha e una a outra a ela.`);
  const [appointmentsSnap, packagesSnap] = await Promise.all([byClient("appointments", drop.id), byClient("clientPackages", drop.id)]);
  const appointments = (appointmentsSnap.val() ?? {}) as Record<string, Appointment>;
  const packages = (packagesSnap.val() ?? {}) as Record<string, unknown>;
  const uid = keep.uid ?? drop.uid;

  const updates: Updates = {};
  for (const [id, appointment] of Object.entries(appointments)) {
    updates[`appointments/${id}/clientId`] = keep.id;
    updates[`appointments/${id}/clientName`] = keep.name;
    if (uid) {
      updates[`appointments/${id}/clientUid`] = uid;
      updates[`portal/${uid}/appointments/${id}`] = portalFields(appointment);
    }
  }
  for (const id of Object.keys(packages)) {
    updates[`clientPackages/${id}/clientId`] = keep.id;
    updates[`clientPackages/${id}/clientName`] = keep.name;
  }
  const fill: Record<string, string | undefined> = { email: keep.email || drop.email, birthDate: keep.birthDate || drop.birthDate, source: keep.source || drop.source };
  for (const [key, value] of Object.entries(fill)) if (value && value !== (keep as unknown as Record<string, unknown>)[key]) updates[`clients/${keep.id}/${key}`] = value;
  if (drop.notes && !keep.notes?.includes(drop.notes)) {
    updates[`clients/${keep.id}/notes`] = [keep.notes, `(da ficha unida “${drop.name}”) ${drop.notes}`].filter(Boolean).join("\n");
  }
  const moveAccount = !!uid && !keep.uid;
  if (moveAccount) {
    updates[`clients/${keep.id}/uid`] = uid;
    updates[`accounts/${uid}/clientId`] = keep.id;
  }

  const { id: dropId, ...record } = drop;
  if (moveAccount) delete (record as Partial<Client>).uid;
  updates[`clients/${dropId}`] = null;
  updates[`trash/clients-${dropId}`] = {
    collection: "clients",
    itemId: dropId,
    label: `${drop.name} (unida a ${keep.name})`.slice(0, 200),
    deletedAt: serverTimestamp(),
    deletedBy: session.uid,
    deletedByName: session.name.slice(0, 60),
    reason: "Fichas unidas",
    data: record,
  };
  await commit(session.base, updates);
  // Dados de saude: se a ficha que fica ainda nao tem, recebe os da repetida (so quem tem a area "saude" consegue ler e copiar).
  // Os da ficha repetida continuam com ela na lixeira (restaurar traz tudo de volta) e saem quando ela for apagada de vez.
  if (session.can("saude")) {
    const [kept, dropped] = await Promise.all([get(ref(db(), `${session.base}/clientHealth/${keep.id}`)), get(ref(db(), `${session.base}/clientHealth/${dropId}`))]).catch(() => [null, null] as const);
    if (dropped?.exists() && !kept?.exists()) {
      await set(ref(db(), `${session.base}/clientHealth/${keep.id}`), { ...dropped.val(), updatedAt: serverTimestamp(), updatedBy: session.uid, updatedByName: session.name.slice(0, 120) }).catch(() => undefined);
    }
  }
  const moved = { appointments: Object.keys(appointments).length, packages: Object.keys(packages).length };
  logAudit(session, {
    action: "Uniu fichas de cliente",
    target: `${drop.name} → ${keep.name}`,
    detail: `${moved.appointments} atendimento(s) e ${moved.packages} pacote(s) passaram para a ficha mantida`,
    area: "Clientes",
    refType: "clients",
    refId: keep.id,
  });
  return moved;
}

/* ---------------------------------------- Contas da empresa ---------------------------------------- */

export interface BillPaymentInput {
  /** Centavos efetivamente pagos. */
  amount: number;
  /** "yyyy-MM-dd" */
  paidDate: string;
  method: PaymentMethod;
  note?: string;
}

/**
 * Marca a conta de um mes como paga: grava o pagamento e a despesa no Financeiro numa unica gravacao.
 * Salario vira "Salários" e as demais "Contas da empresa".
 */
export async function payBill(session: Session, occurrence: { bill: WithId<Bill>; month: string; dueDate: string }, input: BillPaymentInput, use?: ApprovalUse) {
  const { bill, month, dueDate } = occurrence;
  await assertMonthOpen(session, input.paidDate);
  if (input.amount <= 0) throw new Error("Informe o valor pago.");
  requireApproval(session, input.amount, use);
  const now = Date.now();
  const transactionId = use?.targetId ?? newKey(`${session.base}/transactions`);
  const description = use?.title ?? billTitle(bill, month);
  const transaction: Transaction = {
    type: "despesa",
    category: bill.category === "salario" ? "Salários" : "Contas da empresa",
    description,
    amount: input.amount,
    date: input.paidDate,
    status: "pago",
    method: input.method,
    ...(use ? { approvalId: use.id } : {}),
    createdBy: session.uid,
    createdAt: now,
  };
  const payment: BillPayment = {
    billId: bill.id,
    month,
    dueDate,
    amount: input.amount,
    paidAt: now,
    paidDate: input.paidDate,
    paidBy: session.uid,
    paidByName: session.name.slice(0, 60),
    method: input.method,
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 200) } : {}),
    transactionId,
  };
  const updates: Updates = { [`transactions/${transactionId}`]: transaction, [`billPayments/${billPaymentKey(bill.id, month)}`]: payment };
  if (use) spendApproval(updates, session, use.id);
  await update(ref(db(), session.base), updates);
  logAudit(session, { action: "Pagou conta da empresa", target: description, detail: `${formatMoney(input.amount)} em ${input.paidDate}${use?.requestedByName ? ` · pedido de ${use.requestedByName}` : ""}`, area: "Financeiro", refType: "bills", refId: bill.id });
}

/** Desfaz o pagamento de uma conta: a despesa e estornada (fica no historico) e a conta volta a "em aberto". */
export async function undoBillPayment(session: Session, payment: WithId<BillPayment>, reason: string, use?: ApprovalUse) {
  if (payment.paidDate) await assertMonthOpen(session, payment.paidDate);
  const why = reason.trim();
  if (why.length < 5) throw new Error("Informe o motivo (pelo menos 5 letras).");
  if (payment.transactionId) requireApproval(session, payment.amount, use);
  const updates: Updates = { [`billPayments/${payment.id}`]: null };
  if (payment.transactionId) {
    updates[`transactions/${payment.transactionId}/status`] = "estornado";
    updates[`transactions/${payment.transactionId}/reversal`] = { at: serverTimestamp(), by: session.uid, byName: session.name.slice(0, 60), reason: why.slice(0, 200), ...(use ? { approvalId: use.id } : {}) };
    if (use) spendApproval(updates, session, use.id);
  }
  await commit(session.base, updates);
  logAudit(session, { action: "Desfez pagamento de conta", target: `${payment.billId} (${payment.month})`, detail: formatMoney(payment.amount), area: "Financeiro", refType: "bills", refId: payment.billId, reason: why });
}

/* ------------------------------------------- Orcamentos ------------------------------------------- */

export interface QuoteInput {
  client?: WithId<Client>;
  clientName: string;
  phone?: string;
  items: QuoteItem[];
  /** Centavos abatidos do total. */
  discount: number;
  /** Sinal pedido para reservar o horario (centavos); 0 = sem sinal. */
  depositAmount: number;
  validDays: number;
  notes?: string;
}

/** Cria o orcamento e devolve o token do link que o cliente abre para ver e aprovar. Vale ate a noite do ultimo dia. */
export async function createQuote(session: Session, input: QuoteInput): Promise<string> {
  if (input.items.length === 0) throw new Error("Adicione pelo menos um procedimento.");
  if (input.clientName.trim().length < 2) throw new Error("Informe o nome do cliente.");
  const subtotal = input.items.reduce((sum, item) => sum + item.price, 0);
  if (input.discount < 0 || input.discount > subtotal) throw new Error("O desconto não pode ser maior que o total.");
  const total = subtotal - input.discount;
  if (input.depositAmount > total) throw new Error("O sinal não pode ser maior que o total.");
  const token = randomToken();
  const quote: Quote = {
    clinicName: session.clinic.name,
    ...(input.client ? { clientId: input.client.id } : {}),
    clientName: input.clientName.trim(),
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    items: input.items,
    total,
    ...(input.discount > 0 ? { discount: input.discount } : {}),
    ...(input.depositAmount > 0 ? { depositAmount: input.depositAmount } : {}),
    validUntil: Date.parse(`${toISODate(new Date(Date.now() + input.validDays * 86_400_000))}T23:59:59`),
    status: "enviado",
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 300) } : {}),
    createdBy: session.uid,
    createdByName: session.name.slice(0, 60),
    createdAt: Date.now(),
  };
  await set(ref(db(), `${session.base}/quotes/${token}`), compact(quote));
  logAudit(session, { action: "Criou orçamento", target: quote.clientName, detail: `${formatMoney(total)} · válido por ${input.validDays} dia(s)`, area: "Financeiro", refType: "quotes", refId: token });
  return token;
}

/** Prorroga um orcamento vencido (ou quase) e o reabre para o cliente responder. */
export async function renewQuote(session: Session, token: string, days: number) {
  await update(ref(db(), `${session.base}/quotes/${token}`), { validUntil: Date.parse(`${toISODate(new Date(Date.now() + days * 86_400_000))}T23:59:59`), status: "enviado", response: null });
  logAudit(session, { action: "Renovou orçamento", target: token, detail: `mais ${days} dia(s)`, area: "Financeiro", refType: "quotes", refId: token });
}

export async function cancelQuote(session: Session, token: string, clientName: string) {
  await update(ref(db(), `${session.base}/quotes/${token}`), { status: "cancelado" });
  logAudit(session, { action: "Cancelou orçamento", target: clientName, area: "Financeiro", refType: "quotes", refId: token });
}

/* ------------------------------------ Acessos e sessoes ------------------------------------ */

/** Chave (no aparelho) da sessao atual. Cada navegador/aparelho tem a sua. */
export const SESSION_KEY = "fmrt-sid";

function logAccess(session: Session, entry: { kind: "login" | "ficha"; target?: string; clientId?: string; device?: string; location?: string; ip?: string; sessionId?: string }) {
  const data = {
    at: serverTimestamp(),
    userId: session.uid,
    userName: session.name.slice(0, 60),
    kind: entry.kind,
    ...(entry.target ? { target: entry.target.slice(0, 120) } : {}),
    ...(entry.clientId ? { clientId: entry.clientId.slice(0, 80) } : {}),
    ...(entry.device ? { device: entry.device.slice(0, 120) } : {}),
    ...(entry.location ? { location: entry.location.slice(0, 120) } : {}),
    ...(entry.ip ? { ip: entry.ip.slice(0, 45) } : {}),
    ...(entry.sessionId ? { sessionId: entry.sessionId.slice(0, 60) } : {}),
  };
  void set(push(ref(db(), `${session.base}/accessLog`)), data).catch(() => undefined);
}

/**
 * Registra (ou renova) a sessao deste aparelho e grava o acesso no registro quando e nova ou voltou depois de horas.
 * O aparelho e identificado por `sid` (guardado no navegador).
 */
export async function registerSession(session: Session, sid: string, info: { device: string; location?: string; ip?: string }) {
  const path = `${session.base}/sessions/${session.uid}/${sid}`;
  const previous = ((await get(ref(db(), path))).val() ?? null) as SessionRecord | null;
  const now = Date.now();
  await update(ref(db()), {
    [`${path}/startedAt`]: previous?.startedAt ?? now,
    [`${path}/lastSeenAt`]: now,
    [`${path}/device`]: info.device,
    [`${path}/location`]: info.location || null,
    [`${path}/ip`]: info.ip || null,
  });
  if (!previous || now - previous.lastSeenAt > 6 * 3_600_000) logAccess(session, { kind: "login", sessionId: sid, ...info });
}

export async function touchSession(session: Session, sid: string) {
  await update(ref(db(), `${session.base}/sessions/${session.uid}/${sid}`), { lastSeenAt: Date.now() });
}

/** Derruba sessoes: o aparelho de cada uma sai sozinho na hora (ele acompanha o proprio registro). A gestao encerra qualquer uma. */
export async function revokeSessions(session: Session, targets: { uid: string; sid: string }[], label: string) {
  if (targets.length === 0) return;
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  for (const { uid, sid } of targets) {
    const path = `${session.base}/sessions/${uid}/${sid}`;
    updates[`${path}/revokedAt`] = now;
    updates[`${path}/revokedBy`] = session.uid;
    updates[`${path}/revokedByName`] = session.name.slice(0, 60);
  }
  await update(ref(db()), updates);
  logAudit(session, { action: "Encerrou sessão", target: label, detail: `${targets.length} aparelho(s)`, area: "Equipe" });
}

/** "Quem abriu a ficha de quem": registra a abertura de uma ficha de cliente (no maximo uma vez a cada 30 min por ficha). */
export function logFichaAccess(session: Session, client: { id: string; name: string }) {
  const key = `fmrt-ficha-${client.id}`;
  if (Date.now() - Number(window.sessionStorage.getItem(key) ?? 0) < 30 * 60_000) return;
  window.sessionStorage.setItem(key, String(Date.now()));
  logAccess(session, { kind: "ficha", target: client.name, clientId: client.id });
}

/** Consulta o registro de acessos de um periodo (uma leitura so), do mais recente ao mais antigo. Somente administrador. */
export async function fetchAccessLog(session: Session, range: { from: number; to: number }, limit = 500): Promise<WithId<AccessEntry>[]> {
  const snap = await get(query(ref(db(), `${session.base}/accessLog`), orderByChild("at"), startAt(range.from), endAt(range.to), limitToLast(limit)));
  return Object.entries((snap.val() ?? {}) as Record<string, AccessEntry>)
    .map(([id, entry]) => ({ ...entry, id }))
    .sort((a, b) => b.at - a.at);
}

/* --------------------------------------- Integridade --------------------------------------- */

/**
 * Busca (uma leitura so) os dados de um periodo para os alertas de integridade. Atendimentos vem com 60 dias a mais para tras,
 * para achar o atendimento de um pagamento; a auditoria so o administrador le (sem ela, as checagens que dependem dela ficam de fora).
 */
export async function loadIntegrityData(session: Session, range: { from: string; to: string }) {
  const read = (path: string, ...constraints: Parameters<typeof query>[1][]) => get(query(ref(db(), `${session.base}/${path}`), ...constraints));
  const rows = <T,>(value: unknown): WithId<T>[] => Object.entries((value ?? {}) as Record<string, T>).map(([id, item]) => ({ ...item, id }) as WithId<T>);
  const back = toISODate(new Date(Date.parse(`${range.from}T12:00:00`) - 60 * 86_400_000));
  const fromMs = new Date(`${range.from}T00:00:00`).getTime();
  const toMs = new Date(`${range.to}T23:59:59.999`).getTime();
  const [appointments, transactions, cashDays, quotes, audit, movements, products] = await Promise.all([
    read("appointments", orderByChild("date"), startAt(back), endAt(range.to)),
    read("transactions", orderByChild("date"), startAt(range.from), endAt(range.to)),
    read("cashDays", orderByKey(), startAt(range.from), endAt(`${range.to}~`)),
    read("quotes", limitToLast(200)),
    fetchAudit(session, { from: new Date(`${range.from}T00:00:00`).getTime(), to: new Date(`${range.to}T23:59:59.999`).getTime() }, 2000).then(
      (items) => ({ items, available: true }),
      () => ({ items: [] as WithId<AuditEntry>[], available: false }),
    ),
    // Estoque: com regras antigas (sem o indice) a leitura falha e so as checagens de estoque ficam de fora.
    read("stockMovements", orderByChild("createdAt"), startAt(fromMs), endAt(toMs)).catch(() => null),
    read("products").catch(() => null),
  ]);
  const inPeriod = (ms: number) => ms >= new Date(`${range.from}T00:00:00`).getTime() && ms <= new Date(`${range.to}T23:59:59.999`).getTime();
  return {
    appointments: rows<Appointment>(appointments.val()),
    transactions: rows<Transaction>(transactions.val()),
    cashDays: rows<CashDay>(cashDays.val()),
    quotes: rows<Quote>(quotes.val()).filter((quote) => inPeriod(quote.createdAt)),
    audit: audit.items,
    auditAvailable: audit.available,
    movements: rows<StockMovement>(movements?.val()),
    costs: new Map(rows<Product>(products?.val()).map((product) => [product.id, product.cost] as const)),
  };
}

/* ------------------------------------ Perfil do cliente (portal) ------------------------------------ */

export interface AccountProfileInput {
  name: string;
  phone: string;
  birthDate: string;
  contactPref: string;
  address: Address;
}

/** O cliente atualiza os proprios dados (nome, celular, nascimento, endereco e como prefere ser contatado). */
export async function saveAccountProfile(owner: { base: string; uid: string }, input: AccountProfileInput) {
  const path = `${owner.base}/accounts/${owner.uid}`;
  const address = filled({ ...input.address, state: input.address.state?.toUpperCase() });
  await update(ref(db()), {
    [`${path}/name`]: input.name.trim(),
    [`${path}/phone`]: input.phone.trim() || null,
    [`${path}/birthDate`]: input.birthDate || null,
    [`${path}/contactPref`]: input.contactPref || null,
    [`${path}/address`]: Object.keys(address).length ? address : null,
    [`${path}/profileUpdatedAt`]: Date.now(),
  });
}

/** Foto de perfil do cliente (JPEG pequeno em data URL) ou `null` para remover. */
export async function setAccountPhoto(owner: { base: string; uid: string }, dataUrl: string | null) {
  const path = `${owner.base}/accountPhotos/${owner.uid}`;
  if (dataUrl) await set(ref(db(), path), dataUrl);
  else await remove(ref(db(), path));
}

/** Avatar pronto (desenho) escolhido pelo cliente; `null` volta para as iniciais. */
export async function setAccountAvatar(owner: { base: string; uid: string }, avatar: string | null) {
  await update(ref(db()), { [`${owner.base}/accounts/${owner.uid}/avatar`]: avatar });
}

/** Conta do cliente (portal) ligada a um atendimento, se houver: diz se o cliente ja ve o horario no painel dele. */
export async function appointmentClientUid(session: Session, appointmentId: string): Promise<string | undefined> {
  const value = (await get(ref(db(), `${session.base}/appointments/${appointmentId}/clientUid`))).val();
  return typeof value === "string" ? value : undefined;
}

/* ------------------------------------ Fechamento do mes e Pix ------------------------------------ */

/** Erro amigavel se o mes da data estiver fechado (as regras do banco tambem recusam, mas sem explicar). */
export async function assertMonthOpen(session: Session, date: string) {
  const month = date.slice(0, 7);
  if ((await get(ref(db(), `${session.base}/closedMonths/${month}`)).catch(() => null))?.exists()) {
    throw new Error(`O mês de ${monthLabel(month)} está fechado. Peça ao administrador para reabri-lo (Financeiro) antes de lançar ou estornar nessa data.`);
  }
}

const readMonth = async (session: Session, month: string) => {
  const { start, end } = monthRange(month);
  const [transactionsSnap, cashSnap] = await Promise.all([
    get(query(ref(db(), `${session.base}/transactions`), orderByChild("date"), startAt(start), endAt(end))),
    get(query(ref(db(), `${session.base}/cashDays`), orderByKey(), startAt(start), endAt(`${end}~`))),
  ]);
  const transactions = Object.entries((transactionsSnap.val() ?? {}) as Record<string, Transaction>).map(([id, item]) => ({ ...item, id }) as WithId<Transaction>);
  const openCashDays = Object.entries((cashSnap.val() ?? {}) as Record<string, CashDay>)
    .filter(([, day]) => !day.closedAt)
    .map(([key]) => key.slice(0, 10));
  return { transactions, openCashDays: [...new Set(openCashDays)].sort() };
};

/** O que ainda esta solto antes de fechar o mes: caixas abertos e lancamentos pendentes. */
export async function monthClosingChecks(session: Session, month: string) {
  const { transactions, openCashDays } = await readMonth(session, month);
  return { openCashDays, pending: transactions.filter((item) => item.status === "pendente").length, count: transactions.length, summary: summarize(transactions) };
}

/** Dias de um mes ("yyyy-MM-dd"). */
const monthDays = (month: string): string[] => {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(year, number, 0).getDate();
  return Array.from({ length: last }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
};

/**
 * Um marcador por dia de cada mes fechado (closedDays/yyyy-MM-dd). As regras do banco nao conseguem recortar "yyyy-MM" de uma
 * data, entao consultam o proprio dia do lancamento.
 */
const dayMarkers = (month: string, value: true | null): Record<string, true | null> => Object.fromEntries(monthDays(month).map((day) => [`closedDays/${day}`, value]));

/** Meses fechados antes dos marcadores por dia existirem: o administrador completa sozinho (ao abrir o fechamento do mes). */
export async function syncClosedDays(session: Session, months: string[]) {
  if (!session.canRelease || months.length === 0) return;
  const snap = await get(ref(db(), `${session.base}/closedDays`));
  const have = new Set(Object.keys((snap.val() ?? {}) as Record<string, true>));
  const missing = months.flatMap(monthDays).filter((day) => !have.has(day));
  if (missing.length === 0) return;
  await update(ref(db(), session.base), Object.fromEntries(missing.map((day) => [`closedDays/${day}`, true])));
}

/**
 * Fecha um mes que ja terminou (so o administrador): grava o resumo e a impressao digital do livro-caixa. Depois disso o banco
 * recusa lancar ou estornar com data desse mes ate ele ser reaberto.
 */
export async function closeMonth(session: Session, month: string, note?: string) {
  if (!session.canRelease) throw new Error("Só o administrador fecha o mês.");
  if (month >= toISODate(new Date()).slice(0, 7)) throw new Error("Só dá para fechar um mês que já terminou.");
  const { transactions } = await readMonth(session, month);
  const totals = summarize(transactions);
  const digest = await ledgerDigest(transactions);
  await update(ref(db(), session.base), {
    [`closedMonths/${month}`]: {
      at: serverTimestamp(),
      by: session.uid,
      byName: session.name.slice(0, 60),
      ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}),
      summary: { income: totals.income, expense: totals.expense, fees: totals.fees, profit: totals.profit, count: transactions.length, digest },
    },
    ...dayMarkers(month, true),
  });
  logAudit(session, {
    action: "Fechou o mês",
    target: monthLabel(month),
    detail: `receitas ${formatMoney(totals.income)} · despesas ${formatMoney(totals.expense)} · resultado ${formatMoney(totals.profit)} · ${transactions.length} lançamento(s)`,
    area: "Financeiro",
    refType: "closedMonths",
    refId: month,
    ...(note?.trim() ? { reason: note.trim() } : {}),
  });
}

/** Reabre um mes fechado (so o administrador, com o motivo). Fica na auditoria. */
export async function reopenMonth(session: Session, month: string, reason: string) {
  if (!session.canRelease) throw new Error("Só o administrador reabre o mês.");
  if (reason.trim().length < 5) throw new Error("Informe o motivo (pelo menos 5 letras).");
  await update(ref(db(), session.base), { [`closedMonths/${month}`]: null, ...dayMarkers(month, null) });
  logAudit(session, { action: "Reabriu o mês", target: monthLabel(month), area: "Financeiro", refType: "closedMonths", refId: month, reason: reason.trim() });
}

/** Confere se os lancamentos de um mes fechado continuam iguais aos do fechamento. */
export async function verifyClosedMonth(session: Session, month: string, closed: ClosedMonth): Promise<{ ok: boolean; count: number; expectedCount: number }> {
  const { transactions } = await readMonth(session, month);
  const digest = await ledgerDigest(transactions);
  return { ok: digest === closed.summary.digest && transactions.length === closed.summary.count, count: transactions.length, expectedCount: closed.summary.count };
}

/**
 * Avisa que a chave Pix da clinica mudou: auditoria (com a chave mascarada) e sino para os outros administradores.
 * Trocar a chave desvia todos os sinais e pagamentos por Pix, entao ninguem pode ficar sem saber.
 */
export async function announcePixChange(
  session: Session,
  before: { pixKey?: string; pixName?: string; pixCity?: string },
  after: { pixKey?: string; pixName?: string; pixCity?: string },
  otherAdminIds: string[],
) {
  const was = maskKey(before.pixKey) || "(vazia)";
  const now = maskKey(after.pixKey) || "(vazia)";
  const detail = [
    `chave de ${was} para ${now}`,
    (before.pixName ?? "") !== (after.pixName ?? "") ? "nome do recebedor alterado" : "",
    (before.pixCity ?? "") !== (after.pixCity ?? "") ? "cidade alterada" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  logAudit(session, { action: "Alterou a chave Pix", target: now, detail, area: "Financeiro", refType: "info", refId: "pix" });
  await notify(session, otherAdminIds, {
    title: "Chave Pix alterada",
    body: `${session.name} alterou a chave Pix da clínica (${was} → ${now}). Se não foi combinado, troque a senha e confira em Acessos.`,
    type: "pagamento",
    href: "/auditoria",
  }).catch(() => undefined);
}

/* ------------------------------------- Aprovacao em dupla ------------------------------------- */

/** Pedido aprovado que autoriza UMA operacao acima do limite: a operacao grava o `approvalId` e gasta o pedido na mesma gravacao. */
export interface ApprovalUse {
  id: string;
  /** Id do lancamento (ou movimento) que o pedido autorizou; a operacao usa exatamente este id. */
  targetId: string;
  /** Descricao aprovada: e a descricao do lancamento (as regras do banco conferem). */
  title: string;
  requestedByName?: string;
}

/** Acima do limite so com pedido aprovado (quem ve a mensagem tentou pular o pedido; as regras do banco recusariam do mesmo jeito). */
function requireApproval(session: Session, amount: number, use?: ApprovalUse) {
  if (use || !approvalNeeded(session.clinic.approvalLimit, session.role, amount)) return;
  throw new Error(`Esta operação passa de ${formatMoney(session.clinic.approvalLimit ?? 0)} e precisa da aprovação do administrador. Faça o pedido e conclua em Aprovações.`);
}

function spendApproval(updates: Updates, session: Session, id: string) {
  updates[`approvals/${id}/status`] = "usado";
  updates[`approvals/${id}/usedAt`] = serverTimestamp();
  updates[`approvals/${id}/usedBy`] = session.uid;
}

/** Descricao do lancamento de uma conta da empresa paga (igual no pedido e na gravacao). */
export function billTitle(bill: Pick<Bill, "name" | "category" | "memberName">, month: string): string {
  const text = bill.category === "salario" && bill.memberName ? `Salário · ${bill.memberName} (${month})` : `${bill.name} (${month})`;
  return text.slice(0, 200);
}

/** Descricao da despesa de uma compra recebida (igual no pedido e na gravacao). */
export function purchaseTitle(purchase: Pick<Purchase, "items">): string {
  return purchase.items.map((item) => `${item.quantity}x ${item.name}`).join(", ").slice(0, 500);
}

/**
 * Lancamento manual do Financeiro. Despesa paga acima do limite so com pedido aprovado: o pedido define o id e a descricao.
 */
export async function recordTransaction(session: Session, input: Omit<Transaction, "createdBy" | "createdAt">, use?: ApprovalUse): Promise<string> {
  await assertMonthOpen(session, input.date);
  if (input.type === "despesa" && input.status === "pago") requireApproval(session, input.amount, use);
  const id = use?.targetId ?? newKey(`${session.base}/transactions`);
  const transaction = compact<Transaction>({ ...input, description: use?.title ?? input.description, ...(use ? { approvalId: use.id } : {}), createdBy: session.uid, createdAt: Date.now() });
  const updates: Updates = { [`transactions/${id}`]: transaction };
  if (use) spendApproval(updates, session, use.id);
  await commit(session.base, updates);
  logAudit(session, {
    action: "Cadastrou lançamento financeiro",
    target: transaction.description || transaction.category,
    detail: `${formatMoney(transaction.amount)} · ${transaction.type}${use?.requestedByName ? ` · pedido de ${use.requestedByName}` : ""}`,
    area: "Financeiro",
    refType: "transactions",
    refId: id,
  });
  return id;
}

/** Quita um lancamento "a pagar/a receber". Despesa acima do limite so com pedido aprovado. */
export async function settleTransaction(session: Session, transaction: WithId<Transaction>, use?: ApprovalUse) {
  await assertMonthOpen(session, transaction.date);
  if (transaction.status !== "pendente") throw new Error("Este lançamento não está pendente.");
  if (transaction.type === "despesa") requireApproval(session, transaction.amount, use);
  const updates: Updates = { [`transactions/${transaction.id}/status`]: "pago", ...(use ? { [`transactions/${transaction.id}/approvalId`]: use.id } : {}) };
  if (use) spendApproval(updates, session, use.id);
  await commit(session.base, updates);
  logAudit(session, {
    action: "Quitou lançamento financeiro",
    target: transaction.description || transaction.category,
    detail: `${formatMoney(transaction.amount)} · ${transaction.type}${use?.requestedByName ? ` · pedido de ${use.requestedByName}` : ""}`,
    area: "Financeiro",
    refType: "transactions",
    refId: transaction.id,
  });
}

export interface ApprovalRequest {
  type: ApprovalType;
  amount: number;
  title: string;
  reason?: string;
  /** Estorno: id do lancamento. Despesa e sangria: omitido (o sistema reserva o id do lancamento/movimento que sera criado). */
  targetId?: string;
  payload?: Record<string, string | number | boolean | undefined>;
}

/** Pede a aprovacao do administrador. Devolve o id do pedido. */
export async function requestApproval(session: Session, input: ApprovalRequest, approverIds: string[]): Promise<string> {
  if (input.amount <= 0) throw new Error("Informe o valor.");
  const targetId =
    input.targetId ??
    (input.type === "despesa"
      ? newKey(`${session.base}/transactions`)
      : input.type === "sangria"
        ? newKey(`${session.base}/cashDays/${cashDayKey(String(input.payload?.date ?? ""), session.uid)}/movements`)
        : "");
  if (!targetId) throw new Error("Pedido sem o registro a que se refere.");
  const id = newKey(`${session.base}/approvals`);
  const payload = Object.fromEntries(
    Object.entries(input.payload ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 300) : value]),
  );
  const approval = {
    type: input.type,
    amount: input.amount,
    title: input.title.trim().slice(0, 500),
    ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, 200) } : {}),
    targetId,
    ...(Object.keys(payload).length ? { payload } : {}),
    requestedBy: session.uid,
    requestedByName: session.name.slice(0, 60),
    requestedAt: serverTimestamp(),
    status: "pendente",
  };
  await set(ref(db(), `${session.base}/approvals/${id}`), approval);
  logAudit(session, { action: "Pediu aprovação", target: approval.title, detail: `${APPROVAL_LABEL[input.type]} de ${formatMoney(input.amount)}`, area: "Financeiro", refType: "approvals", refId: id });
  await notify(session, approverIds, {
    title: "Pedido de aprovação",
    body: `${session.name} pediu: ${approval.title} (${formatMoney(input.amount)}).`,
    type: "aprovacao",
    href: "/aprovacoes",
  });
  return id;
}

/** O administrador aprova (com um adendo, se quiser) ou recusa o pedido de outra pessoa. Recusar exige o motivo. */
export async function decideApproval(session: Session, approval: WithId<Approval>, approve: boolean, note?: string) {
  if (!session.canRelease) throw new Error("Só o administrador aprova ou recusa pedidos.");
  if (approval.requestedBy === session.uid) throw new Error("O administrador não decide o próprio pedido.");
  const why = note?.trim() ?? "";
  if (!approve && why.length < 3) throw new Error("Explique por que está recusando (pelo menos 3 letras).");
  await update(ref(db(), `${session.base}/approvals/${approval.id}`), {
    status: approve ? "aprovado" : "recusado",
    decidedBy: session.uid,
    decidedByName: session.name.slice(0, 60),
    decidedAt: serverTimestamp(),
    ...(why ? { decisionNote: why.slice(0, 200) } : {}),
  });
  logAudit(session, {
    action: approve ? "Aprovou pedido" : "Recusou pedido",
    target: approval.title,
    detail: `${APPROVAL_LABEL[approval.type]} de ${formatMoney(approval.amount)} · pedido de ${approval.requestedByName}${why ? ` · ${approve ? "adendo" : "motivo"}: ${why}` : ""}`,
    area: "Financeiro",
    refType: "approvals",
    refId: approval.id,
  });
  await notify(session, [approval.requestedBy], {
    title: approve ? "Pedido aprovado" : "Pedido recusado",
    body: approve
      ? `${approval.title}: aprovado por ${session.name}${why ? ` (“${why.slice(0, 80)}”)` : ""}. Conclua em Aprovações (vale por 48 horas).`
      : `${approval.title}: recusado por ${session.name}. Motivo: ${why}`,
    type: "aprovacao",
    href: "/aprovacoes",
  });
}

export async function cancelApproval(session: Session, approval: WithId<Approval>) {
  await update(ref(db(), `${session.base}/approvals/${approval.id}`), { status: "cancelado" });
  logAudit(session, { action: "Cancelou pedido de aprovação", target: approval.title, area: "Financeiro", refType: "approvals", refId: approval.id });
}

async function readRecord<T extends object>(session: Session, path: string): Promise<WithId<T>> {
  const snap = await get(ref(db(), `${session.base}/${path}`));
  if (!snap.exists()) throw new Error("O registro deste pedido não existe mais.");
  return { ...(snap.val() as T), id: snap.key as string };
}

/** Conclui a operacao de um pedido aprovado (estorno, pagamento ou sangria), gastando o pedido na mesma gravacao. */
export async function executeApproval(session: Session, approval: WithId<Approval>) {
  const use: ApprovalUse = { id: approval.id, targetId: approval.targetId, title: approval.title, requestedByName: approval.requestedBy === session.uid ? undefined : approval.requestedByName };
  const payload = approval.payload ?? {};
  const text = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : "");
  if (approval.type === "estorno") {
    if (text("via") === "conta") await undoBillPayment(session, await readRecord<BillPayment>(session, `billPayments/${text("billPaymentId")}`), approval.reason ?? "", use);
    else await reverseTransaction(session, await readRecord<Transaction>(session, `transactions/${approval.targetId}`), approval.reason ?? "", use);
  } else if (approval.type === "sangria") {
    await addCashMovement(session, text("date"), { type: "sangria", amount: approval.amount, reason: approval.reason ?? "" }, use);
  } else if (text("kind") === "conta") {
    const bill = await readRecord<Bill>(session, `bills/${text("billId")}`);
    await payBill(session, { bill, month: text("month"), dueDate: text("dueDate") }, { amount: approval.amount, paidDate: text("paidDate"), method: text("method") as PaymentMethod, note: text("note") }, use);
  } else if (text("kind") === "lancamento") {
    await recordTransaction(
      session,
      { type: "despesa", category: text("category") || "Outras despesas", description: approval.title, amount: approval.amount, date: text("date"), status: "pago", ...(text("method") ? { method: text("method") as PaymentMethod } : {}) },
      use,
    );
  } else if (text("kind") === "quitar") {
    await settleTransaction(session, await readRecord<Transaction>(session, `transactions/${approval.targetId}`), use);
  } else if (text("kind") === "compra") {
    await receivePurchase(session, await readRecord<Purchase>(session, `purchases/${text("purchaseId")}`), use);
  } else {
    throw new Error("Este pedido não tem as instruções para ser concluído.");
  }
  if (approval.requestedBy !== session.uid) {
    await notify(session, [approval.requestedBy], { title: "Pedido concluído", body: `${approval.title} foi concluído por ${session.name}.`, type: "aprovacao", href: "/aprovacoes" });
  }
}

/**
 * Registra (auditoria + aviso aos outros administradores) uma mudanca nas configuracoes de seguranca: limite de aprovacao,
 * bloqueio por inatividade e exigencia de verificacao em duas etapas. Enfraquecer a protecao vira alerta alto em Integridade.
 */
export async function announceSecurityChange(session: Session, before: SecuritySettingsValues, after: SecuritySettingsValues, otherAdminIds: string[]) {
  const { lines, weaker } = describeSecurityChange(before, after, { money: formatMoney, idleLimit: idleLimitMinutes, idleLabel });
  if (lines.length === 0) return;
  logAudit(session, {
    action: weaker ? "Enfraqueceu a segurança do acesso" : "Alterou a segurança do acesso",
    target: "Configurações de segurança",
    detail: lines.join("; "),
    area: "Configurações",
    refType: "info",
    refId: "security",
  });
  await notify(session, otherAdminIds, {
    title: weaker ? "Segurança enfraquecida" : "Segurança alterada",
    body: `${session.name}: ${lines.join("; ")}.`,
    type: "aprovacao",
    href: "/auditoria",
  });
}

/** Grava as configuracoes de seguranca (so o administrador; as regras do banco conferem) e registra a mudanca. */
export async function saveSecuritySettings(session: Session, before: SecuritySettingsValues, after: Required<SecuritySettingsValues>, otherAdminIds: string[]) {
  await update(ref(db(), `${session.base}/info`), { approvalLimit: after.approvalLimit, idleMinutes: after.idleMinutes, require2fa: after.require2fa });
  await announceSecurityChange(session, before, after, otherAdminIds);
}

/* ------------------------------- Ficha do funcionario (equipe + salario) ------------------------------- */

export interface MemberSheet {
  member: WithId<Member>;
  /** Campos do cadastro que mudaram (null apaga o campo). */
  fields: Record<string, string | number | boolean | null>;
  /** Salario e pagamento da pessoa; ausente = nao mexe. */
  salary?: { input: SalaryInput; bills: WithId<Bill>[] };
}

/**
 * Ficha do funcionario (so o administrador): dados do cadastro e salario/pagamento numa unica gravacao. O salario fica na conta
 * "Salario" da pessoa (Contas da empresa), que so a gestao le; a auditoria guarda o que mudou, sem os dados bancarios.
 */
export async function saveMemberSheet(session: Session, sheet: MemberSheet): Promise<{ salary: "criado" | "alterado" | "encerrado" | "igual" | null }> {
  if (!session.canRelease) throw new Error("Só o administrador edita a ficha da equipe.");
  const { member } = sheet;
  const updates: Updates = {};
  for (const [key, value] of Object.entries(sheet.fields)) updates[`members/${member.id}/${key}`] = value;

  let salary: "criado" | "alterado" | "encerrado" | "igual" | null = null;
  let salaryDetail = "";
  if (sheet.salary) {
    const existing = findSalaryBill(sheet.salary.bills, member.id);
    const name = typeof sheet.fields.name === "string" ? sheet.fields.name : member.name;
    const change = salaryChange({ member: { id: member.id, name }, input: sheet.salary.input, existing, today: toISODate(new Date()), by: session.uid, now: Date.now() });
    salary = change.kind;
    if (change.kind !== "igual") {
      if (change.id === null) updates[`bills/${newKey(`${session.base}/bills`)}`] = change.data;
      else for (const [key, value] of Object.entries(change.data)) updates[`bills/${change.id}/${key}`] = value;
      const input = sheet.salary.input;
      const parts: string[] = [];
      if (change.kind === "criado") parts.push(`${formatMoney(input.amount)} por mês, dia ${input.dueDay}`);
      else if (change.kind === "encerrado") parts.push(`era ${formatMoney(existing?.amount ?? 0)} por mês`);
      else {
        if ("amount" in change.data) parts.push(`${formatMoney(existing?.amount ?? 0)} → ${formatMoney(input.amount)}`);
        if ("dueDay" in change.data) parts.push(`dia ${existing?.dueDay ?? "?"} → ${input.dueDay}`);
        if ("payMethod" in change.data || "payInfo" in change.data) parts.push("forma e dados de pagamento atualizados");
      }
      salaryDetail = parts.join(" · ");
    }
  }

  if (Object.keys(updates).length === 0) return { salary };
  await update(ref(db(), session.base), updates);
  if (Object.keys(sheet.fields).length) {
    logAudit(session, { action: "Alterou a equipe", target: member.name, detail: Object.entries(sheet.fields).map(([key, value]) => `${key}=${String(value)}`).join(", "), area: "Equipe", refType: "members", refId: member.id });
  }
  if (salary && salary !== "igual") {
    logAudit(session, {
      action: salary === "criado" ? "Definiu o salário" : salary === "encerrado" ? "Encerrou o salário" : "Alterou o salário",
      target: member.name,
      detail: salaryDetail,
      area: "Equipe",
      refType: "bills",
      refId: member.id,
    });
  }
  return { salary };
}

/* ------------------------------------------------ Retornos ------------------------------------------------ */

/** Acrescenta uma linha ao historico do retorno (o historico so cresce: as regras do banco recusam reescrever ou apagar). */
function returnEvent(updates: Updates, session: Session, returnId: string, kind: ReturnEventKind, extra: { note?: string; date?: string } = {}) {
  const key = newKey(`${session.base}/returns/${returnId}/events`);
  updates[`returns/${returnId}/events/${key}`] = {
    at: serverTimestamp(),
    by: session.uid,
    byName: session.name.slice(0, 60),
    kind,
    ...(extra.note?.trim() ? { note: extra.note.trim().slice(0, 400) } : {}),
    ...(extra.date ? { date: extra.date } : {}),
  };
}

/** Registra um contato com o cliente, remarca a data do retorno e/ou prorroga o prazo limite, sempre com a observacao. */
export async function contactReturn(session: Session, ret: WithId<ClientReturn>, input: ReturnContactInput) {
  if (ret.status !== "pendente") throw new Error("Só dá para remarcar um retorno que ainda não está agendado. Para um retorno agendado, remarque ou cancele o atendimento na agenda.");
  const plan = planReturnContact(ret, input, toISODate(new Date()));
  if (plan.error) throw new Error(plan.error);
  const updates: Updates = {};
  for (const [key, value] of Object.entries(plan.patch)) updates[`returns/${ret.id}/${key}`] = value;
  for (const event of plan.events) returnEvent(updates, session, ret.id, event.kind, event);
  await update(ref(db(), session.base), updates);
  logAudit(session, {
    action: plan.patch.dueDate || plan.patch.limitDate ? "Remarcou retorno" : "Registrou contato de retorno",
    target: `${ret.clientName} · ${ret.procedureName}`,
    detail: `${plan.patch.dueDate ? `nova data ${plan.patch.dueDate.split("-").reverse().join("/")} · ` : ""}${plan.patch.limitDate ? `prazo até ${plan.patch.limitDate.split("-").reverse().join("/")} · ` : ""}${input.note.trim().slice(0, 150)}`,
    area: "Retornos",
    refType: "returns",
    refId: ret.id,
  });
}

/** Encerra um retorno que nao foi agendado: "realizado" (a pessoa voltou sem marcar) ou "cancelado" (nao vai voltar), com a observacao. */
export async function finishReturn(session: Session, ret: WithId<ClientReturn>, kind: "realizado" | "cancelado", note?: string) {
  if (ret.status !== "pendente") throw new Error("Este retorno já está agendado ou encerrado. Use a agenda para o atendimento de retorno.");
  const why = note?.trim() ?? "";
  if (kind === "cancelado" && why.length < 3) throw new Error("Explique por que o retorno não será feito (pelo menos 3 letras).");
  const updates: Updates = { [`returns/${ret.id}/status`]: kind };
  returnEvent(updates, session, ret.id, kind, { note: why });
  await update(ref(db(), session.base), updates);
  logAudit(session, {
    action: kind === "realizado" ? "Concluiu retorno" : "Cancelou retorno",
    target: `${ret.clientName} · ${ret.procedureName}`,
    detail: why.slice(0, 200),
    area: "Retornos",
    refType: "returns",
    refId: ret.id,
  });
}

/* ------------------------------------------ Termo de consentimento ------------------------------------------ */

export interface ConsentInput {
  client: { id: string; name: string };
  procedure?: { id: string; name: string };
  /** Nome mostrado no termo e na lista (o do procedimento, ou um texto livre). */
  procedureName: string;
  appointmentId?: string;
  /** Texto final ja preenchido (o que a pessoa leu). */
  text: string;
  signerRole: ConsentSigner;
  signerName: string;
  signerDocument?: string;
  imageConsent: boolean;
  files: ConsentFiles;
}

/**
 * Grava o termo assinado (texto, quem assinou, assinatura desenhada e foto opcional) numa unica gravacao, com a hora do servidor
 * e a impressao digital SHA-256. Depois disso nada se edita: so o administrador revoga.
 */
export async function signConsent(session: Session, input: ConsentInput): Promise<string> {
  const signerName = input.signerName.trim();
  const document = cpfDigits(input.signerDocument ?? "");
  if (signerName.length < 2) throw new Error("Informe o nome de quem está assinando.");
  if (document && !isValidCpf(document)) throw new Error("O CPF informado não é válido. Confira os números ou deixe em branco.");
  if (input.text.length < 200) throw new Error("O texto do termo está vazio ou curto demais.");
  if (!input.files.signature.startsWith("data:image/png;base64,")) throw new Error("Faça a assinatura no quadro antes de salvar.");
  if (input.files.signature.length > 150_000) throw new Error("A assinatura ficou grande demais. Limpe o quadro e assine de novo.");
  if (input.files.photo && input.files.photo.length > 700_000) throw new Error("A foto ficou grande demais. Tire outra ou escolha uma menor.");
  const id = newKey(`${session.base}/consents`);
  const clientTime = Date.now();
  const base = {
    clientId: input.client.id,
    clientName: input.client.name.slice(0, 120),
    procedureName: input.procedureName.slice(0, 120),
    ...(input.appointmentId ? { appointmentId: input.appointmentId } : {}),
    text: input.text,
    signerRole: input.signerRole,
    signerName: signerName.slice(0, 120),
    ...(document ? { signerDocument: document } : {}),
    imageConsent: input.imageConsent,
    clientTime,
  };
  const digest = await consentDigest(base, input.files, sha256Hex);
  const record = {
    ...base,
    ...(input.procedure ? { procedureId: input.procedure.id } : {}),
    hasPhoto: !!input.files.photo,
    signedAt: serverTimestamp(),
    collectedBy: session.uid,
    collectedByName: session.name.slice(0, 120),
    device: deviceSummary(navigator.userAgent, Intl.DateTimeFormat().resolvedOptions().timeZone),
    digest,
  };
  try {
    await update(ref(db(), session.base), {
      [`consents/${id}`]: record,
      [`consentFiles/${id}`]: { signature: input.files.signature, ...(input.files.photo ? { photo: input.files.photo } : {}) },
    });
  } catch (error) {
    if (/permission[_ ]denied/i.test(String((error as Error).message))) {
      throw new Error("Não foi possível salvar o termo. Confira se a data e a hora do aparelho estão certas e se o administrador já publicou as regras do banco de dados (database.rules.json).");
    }
    throw error;
  }
  logAudit(session, {
    action: "Colheu termo de consentimento",
    target: `${input.client.name} · ${input.procedureName}`,
    detail: `${input.signerRole === "responsavel" ? "responsável legal " : ""}${signerName}${input.files.photo ? " · com foto" : ""}`,
    area: "Clientes",
    refType: "consents",
    refId: id,
  });
  return id;
}

/** O administrador revoga um termo (ex.: o cliente desistiu antes do procedimento). O termo continua guardado, marcado como revogado. */
export async function revokeConsent(session: Session, consent: WithId<Consent>, reason: string) {
  if (!session.canRelease) throw new Error("Só o administrador revoga um termo.");
  const why = reason.trim();
  if (why.length < 5) throw new Error("Explique o motivo (pelo menos 5 letras).");
  await update(ref(db(), `${session.base}/consents/${consent.id}/revoked`), { at: serverTimestamp(), by: session.uid, byName: session.name.slice(0, 120), reason: why.slice(0, 300) });
  logAudit(session, { action: "Revogou termo de consentimento", target: `${consent.clientName} · ${consent.procedureName}`, detail: why.slice(0, 200), area: "Clientes", refType: "consents", refId: consent.id, reason: why.slice(0, 200) });
}

/** Salva (ou, com `null`, volta ao modelo padrao) o texto do termo de consentimento da clinica. So o administrador. */
export async function saveConsentTemplate(session: Session, template: string | null) {
  if (!session.canRelease) throw new Error("Só o administrador altera o modelo do termo.");
  const text = template?.trim() ?? "";
  if (template !== null && text.length < 200) throw new Error("O modelo do termo está curto demais (mínimo 200 letras).");
  if (text.length > 12_000) throw new Error("O modelo do termo passou de 12.000 letras.");
  await update(ref(db(), `${session.base}/info`), { consentTemplate: template === null ? null : text });
  logAudit(session, { action: template === null ? "Voltou ao modelo padrão do termo" : "Alterou o modelo do termo de consentimento", target: "Configurações", detail: template === null ? "" : `${text.length} letras`, area: "Configurações", refType: "info", refId: "consentTemplate" });
}

/* ------------------------------------------ Permissoes por funcao ------------------------------------------ */

/**
 * Grava o que cada funcao pode acessar (so o administrador; as regras do banco conferem). Fica na auditoria, com o que foi ligado e
 * desligado em cada funcao, e os outros administradores sao avisados.
 */
export async function savePermissions(session: Session, before: Permissions | null, after: Permissions, otherAdminIds: string[]) {
  if (!session.canRelease) throw new Error("Só o administrador altera as permissões.");
  const next = normalizePermissions(after);
  const lines = describePermissionChange(before, next);
  if (lines.length === 0) return;
  const stored = storedPermissions(next);
  await set(ref(db(), `${session.base}/permissions`), Object.keys(stored).length ? stored : null).catch((error: Error) => {
    // As areas novas (Agenda, Extrato, Excluir clientes e as telas de atendimento separadas) so sao aceitas pelas regras novas do banco.
    const usesNewAreas = Object.values(stored).some((role) => NEW_AREAS.some((key) => role?.[key] !== undefined));
    if (usesNewAreas && /permission[_ ]denied/i.test(String(error.message))) {
      throw new Error("O banco ainda não conhece as áreas novas. Publique as regras novas (database.rules.json) no console do Firebase e salve de novo.");
    }
    throw error;
  });
  logAudit(session, { action: "Alterou as permissões por função", target: "Configurações", detail: lines.join(" · ").slice(0, 500), area: "Configurações", refType: "permissions", refId: "permissions" });
  await notify(session, otherAdminIds, { title: "Permissões alteradas", body: `${session.name}: ${lines.join(" · ")}`.slice(0, 220), type: "aprovacao", href: "/configuracoes" }).catch(() => undefined);
}

/* ------------------------------------- Dados de saude do cliente ------------------------------------- */

/**
 * Grava a anamnese do cliente (alergias, medicamentos, condicoes...). Dado sensivel (LGPD): so quem o administrador liberou na area
 * "saude" (as regras do banco conferem). A auditoria registra quem e quando, nunca o conteudo.
 */
export async function saveClientHealth(session: Session, client: { id: string; name: string }, values: HealthValues) {
  if (!session.can("saude")) throw new Error("Você não tem acesso aos dados de saúde dos clientes.");
  await set(ref(db(), `${session.base}/clientHealth/${client.id}`), { ...healthToRecord(values), updatedAt: serverTimestamp(), updatedBy: session.uid, updatedByName: session.name.slice(0, 120) });
  logAudit(session, { action: "Atualizou dados de saúde do cliente", target: client.name, detail: "o conteúdo não é registrado na auditoria (dado sensível)", area: "Clientes", refType: "clientHealth", refId: client.id });
}
