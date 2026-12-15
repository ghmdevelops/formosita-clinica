/**
 * Marcacao na hora pelo site (rota /api/book): confere tudo, reserva o horario e cria o atendimento como a recepcao criaria
 * (cliente, atendimento, travas da agenda, linha do tempo, aviso para a equipe e link para o cliente confirmar ou cancelar).
 * So roda fora do expediente, na faixa que a clinica escolheu (lib/online-booking.ts). Quem decide e este modulo, nunca a pagina.
 *
 * A reserva do horario usa PUT condicional (`claim`): se duas pessoas pedem o mesmo horario ao mesmo tempo, so a primeira ganha. Se algo
 * falhar depois de reservar, as reservas sao desfeitas.
 */
import { timeOffRanges, weekdayOf, type TimeOff } from "../agenda-rules";
import { findMatches, phoneKey } from "../duplicates";
import { formatPhone } from "../format";
import { INSTANT_MAX_ACTIVE, instantMode, instantWindow, notBeforeFor, onlineDeposit, sameFirstName, spNow, type InstantReason } from "../online-booking";
import { addMinutes, availableStarts, lockKeys, overlaps, rangesFromLockKeys } from "../schedule";
import { attends, hasFullAccess, type Account, type Appointment, type Client, type Clinic, type ConfirmLink, type Member, type PortalAppointment, type Procedure, type WithId } from "../types";
import type { ServerDb } from "./clinic-access";

export interface BookingInput {
  clinicId: string;
  procedureId: string;
  /** Vazio = sem preferencia: o sistema escolhe quem esta livre (e tem menos horarios no dia). */
  professionalId?: string;
  date: string;
  start: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  source?: string;
  consentVersion: string;
  /** Conta do cliente logado (ja verificada pela rota). */
  accountUid?: string;
}

export interface BookedSummary {
  appointmentId: string;
  procedureName: string;
  professionalName: string;
  date: string;
  start: string;
  end: string;
  depositAmount: number;
  depositPct: number;
  /** Token do link de /confirmar (confirmar, remarcar ou cancelar depois). */
  manageToken: string;
}

export type FallbackReason = InstantReason | "revisao" | "limite" | "indisponivel";

export type BookingOutcome =
  | { kind: "booked"; booking: BookedSummary }
  | { kind: "taken"; message: string }
  | { kind: "invalid"; message: string }
  /** Nao da para marcar na hora, mas o pedido normal (a recepcao confirma) continua valendo. */
  | { kind: "fallback"; reason: FallbackReason; message: string };

export const FALLBACK_TEXT: Record<FallbackReason, string> = {
  desligado: "A marcação na hora está desligada no momento. Enviamos como pedido e a clínica confirma por contato.",
  horario: "Agora a clínica está no horário de atendimento. Enviamos como pedido e a recepção confirma por contato.",
  procedimento: "Este procedimento é confirmado pela clínica antes. Enviamos como pedido e a recepção entra em contato.",
  prazo: "Para datas mais distantes a clínica confirma por contato. Enviamos como pedido.",
  revisao: "Por segurança, a recepção confirma este pedido por contato. Enviamos como pedido.",
  limite: "Você já tem horários marcados pelo site. Enviamos este como pedido e a recepção confirma por contato.",
  indisponivel: "Não foi possível marcar na hora agora. Enviamos como pedido e a clínica confirma por contato.",
};

const SERVER_TIME = { ".sv": "timestamp" };
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const pushKey = () => `-${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
const newToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((byte) => ALPHABET[byte % ALPHABET.length]).join("");
const entries = <T>(record: Record<string, T> | null): [string, T][] => Object.entries(record ?? {});
const brDay = (date: string) => date.split("-").reverse().slice(0, 2).join("/");

const fallback = (reason: FallbackReason): BookingOutcome => ({ kind: "fallback", reason, message: FALLBACK_TEXT[reason] });
const invalid = (message: string): BookingOutcome => ({ kind: "invalid", message });
const taken = (): BookingOutcome => ({ kind: "taken", message: "Este horário acabou de ser reservado. Escolha outro horário." });

/** Recorte do atendimento que o cliente ve no portal (sem comissao nem observacoes internas). */
function portalFields(appointment: Appointment): PortalAppointment {
  return {
    ...(appointment.professionalId ? { professionalId: appointment.professionalId } : {}),
    date: appointment.date,
    start: appointment.start,
    end: appointment.end,
    procedureName: appointment.procedureName,
    professionalName: appointment.professionalName,
    price: appointment.price,
    status: appointment.status,
    ...(appointment.deposit ? { deposit: appointment.deposit, depositPaid: !!appointment.depositPaid } : {}),
  };
}

export async function bookInstant(db: ServerDb, input: BookingInput, nowMs = Date.now()): Promise<BookingOutcome> {
  const base = `clinics/${input.clinicId}`;
  const now = spNow(nowMs);
  if (input.date < now.date) return invalid("Essa data já passou. Escolha outro dia.");

  const [info, procedure] = await Promise.all([db.get<Clinic>(`${base}/info`), db.get<Procedure>(`${base}/procedures/${input.procedureId}`)]);
  if (!info || info.publicBooking !== true) return fallback("desligado");
  if (!procedure || procedure.active === false) return invalid("Este procedimento não está disponível para agendamento online.");

  const mode = instantMode({ window: instantWindow(info, info.openTime), requestOnly: procedure.requestOnly, date: input.date, now });
  if (!mode.instant) return fallback(mode.reason);
  if (!info.workDays?.includes(weekdayOf(input.date))) return invalid("A clínica não atende neste dia da semana. Escolha outra data.");

  const resourceIds = (procedure.resourceIds ?? []).filter(Boolean);
  const [members, timeOffRecord, slots, ...resourceLocks] = await Promise.all([
    db.get<Record<string, Member>>(`${base}/members`),
    db.get<Record<string, TimeOff>>(`${base}/timeOff`),
    db.get<Record<string, Record<string, string>>>(`${base}/slots/${input.date}`),
    ...resourceIds.map((resourceId) => db.get<Record<string, string>>(`${base}/resourceSlots/${input.date}/${resourceId}`)),
  ]);

  // Quem pode atender: so quem aparece na agenda (a mesma regra da pagina publica).
  const team = entries(members).filter(([id, member]) => member.active && attends(member) && (!input.professionalId || id === input.professionalId));
  if (team.length === 0) return invalid("Profissional não encontrado. Escolha outro ou deixe sem preferência.");
  const timeOff = Object.values(timeOffRecord ?? {});
  const resourceBusy = resourceLocks.flatMap((locks) => rangesFromLockKeys(Object.keys(locks ?? {})));
  const end = addMinutes(input.start, procedure.durationMin);
  const free = team.filter(([id]) =>
    availableStarts({
      open: info.openTime,
      close: info.closeTime,
      slotMinutes: info.slotMinutes,
      durationMin: procedure.durationMin,
      busy: [...rangesFromLockKeys(Object.keys(slots?.[id] ?? {})), ...timeOffRanges(timeOff, id, input.date), ...resourceBusy],
      notBefore: notBeforeFor(input.date, now),
    }).includes(input.start),
  );
  if (free.length === 0) return taken();
  const load = (id: string) => Object.keys(slots?.[id] ?? {}).length;
  const [professionalId, professional] = [...free].sort((a, b) => load(a[0]) - load(b[0]) || a[1].name.localeCompare(b[1].name, "pt-BR"))[0];

  // Quem esta marcando: a ficha da conta logada ou, sem login, a ficha com o mesmo celular (ou uma nova).
  const account = input.accountUid ? await db.get<Account>(`${base}/accounts/${input.accountUid}`) : null;
  const accountUid = account ? input.accountUid : undefined;
  const name = input.name.trim().replace(/\s+/g, " ");
  let client: WithId<Client> | null = null;
  let created = false;
  let linked = false;
  if (account?.clientId) {
    const record = await db.get<Client>(`${base}/clients/${account.clientId}`);
    if (record) client = { ...record, id: account.clientId };
  }
  if (!client) {
    const all = entries(await db.get<Record<string, Client>>(`${base}/clients`)).map(([id, record]) => ({ ...record, id }));
    const match = findMatches({ name, phone: input.phone }, all)
      .filter((item) => item.reasons.includes("telefone"))
      .sort((a, b) => a.client.createdAt - b.client.createdAt)[0]?.client;
    if (match) {
      // Celular ja cadastrado: so segue se for a mesma pessoa (mesmo primeiro nome e, se a ficha tem conta, a propria conta). Senao, a recepcao confere.
      if ((match.uid && match.uid !== accountUid) || !sameFirstName(name, match.name)) return fallback("revisao");
      client = match;
      linked = !!accountUid && !match.uid && !!account?.phone && phoneKey(account.phone) === phoneKey(input.phone);
    } else {
      client = {
        id: pushKey(),
        name,
        phone: formatPhone(input.phone),
        ...(input.email ? { email: input.email } : {}),
        ...(input.source ? { source: input.source } : {}),
        ...(accountUid ? { uid: accountUid } : {}),
        createdAt: nowMs,
      };
      created = true;
    }
  }

  // Historico da pessoa: horarios que ja tem (nao marca dois ao mesmo tempo, nem passa do limite) e se ja faltou (sinal maior).
  const history = created ? [] : entries(await db.get<Record<string, Appointment>>(`${base}/appointments`, { orderBy: '"clientId"', equalTo: JSON.stringify(client.id) }));
  const live = history.filter(([, item]) => item.status === "agendado" || item.status === "confirmado");
  if (live.some(([, item]) => item.date === input.date && overlaps({ start: item.start, end: item.end }, { start: input.start, end }))) {
    return invalid("Você já tem um horário marcado nesse período. Escolha outro horário.");
  }
  if (live.filter(([, item]) => item.online && item.date >= now.date).length >= INSTANT_MAX_ACTIVE) return fallback("limite");
  const deposit = onlineDeposit(procedure.price, { depositPct: info.depositPct, noShowDepositPct: info.noShowDepositPct, hadNoShow: history.some(([, item]) => item.status === "faltou") });

  // Reserva o horario (e as salas/equipamentos). Quem chegou primeiro leva; se algum ja estiver ocupado, desfaz o que reservou.
  const appointmentId = pushKey();
  const keys = lockKeys({ start: input.start, end });
  const claims = [
    ...keys.map((key) => `${base}/slots/${input.date}/${professionalId}/${key}`),
    ...resourceIds.flatMap((resourceId) => keys.map((key) => `${base}/resourceSlots/${input.date}/${resourceId}/${key}`)),
  ];
  const held: string[] = [];
  const undo = () => Promise.all(held.map((path) => db.release(path)));
  try {
    for (const path of claims) {
      if (!(await db.claim(path, appointmentId))) {
        await undo();
        return taken();
      }
      held.push(path);
    }

    const clientUid = client.uid ?? (linked ? accountUid : undefined);
    const appointment: Appointment = {
      date: input.date,
      start: input.start,
      end,
      clientId: client.id,
      clientName: client.name,
      procedureId: input.procedureId,
      procedureName: procedure.name,
      professionalId,
      professionalName: professional.name,
      price: procedure.price,
      status: "agendado",
      online: true,
      onlineConsent: input.consentVersion.slice(0, 20),
      ...(input.notes ? { notes: input.notes } : {}),
      ...(deposit.amount > 0 ? { deposit: deposit.amount, depositPaid: false } : {}),
      ...(resourceIds.length ? { resourceIds } : {}),
      ...(clientUid ? { clientUid } : {}),
      createdBy: db.actor,
      createdAt: nowMs,
    };
    const manageToken = newToken();
    const confirmLink: ConfirmLink = {
      appointmentId,
      clinicName: info.name,
      clientName: client.name,
      procedureName: procedure.name,
      professionalName: professional.name,
      date: input.date,
      start: input.start,
      status: "enviado",
      createdBy: db.actor,
      createdAt: nowMs,
      expiresAt: Date.parse(`${input.date}T23:59:59Z`) + 24 * 60 * 60 * 1000,
    };

    const updates: Record<string, unknown> = {
      [`appointments/${appointmentId}`]: appointment,
      [`confirmLinks/${manageToken}`]: confirmLink,
      [`appointmentEvents/${appointmentId}/${pushKey()}`]: {
        at: SERVER_TIME,
        by: db.actor,
        byName: "Agendamento online",
        type: "agendado",
        detail: `${input.date} ${input.start} com ${professional.name} · marcado pelo cliente no site, fora do expediente${deposit.amount > 0 ? ` · sinal pendente` : ""}`.slice(0, 300),
      },
      [`audit/${pushKey()}`]: {
        at: SERVER_TIME,
        userId: db.actor,
        userName: "Agendamento online",
        action: "Agendou atendimento (online)",
        target: `${client.name} · ${procedure.name}`.slice(0, 200),
        detail: `${input.date} ${input.start} com ${professional.name}`,
        area: "Agenda",
      },
    };
    if (created) {
      const { id, ...record } = client;
      updates[`clients/${id}`] = record;
    }
    if (accountUid && (created || linked)) {
      // Ficha nova ja nasce com o `uid`; ficha antiga ganha agora (os dois caminhos nao podem aparecer juntos na mesma gravacao).
      if (linked) updates[`clients/${client.id}/uid`] = accountUid;
      updates[`accounts/${accountUid}/clientId`] = client.id;
      // Traz para o portal os atendimentos antigos da ficha que acabou de ser ligada a conta.
      for (const [id, item] of history) {
        updates[`appointments/${id}/clientUid`] = accountUid;
        updates[`portal/${accountUid}/appointments/${id}`] = portalFields(item);
      }
    }
    if (clientUid) updates[`portal/${clientUid}/appointments/${appointmentId}`] = portalFields(appointment);

    // Avisa a gestao, a recepcao e o profissional (o sino aparece quando abrirem o sistema).
    const staff = new Set(entries(members).filter(([id, member]) => member.active && (hasFullAccess(member.role) || member.role === "recepcao" || id === professionalId)).map(([id]) => id));
    for (const uid of staff) {
      updates[`notifications/${uid}/${pushKey()}`] = {
        title: "Novo agendamento online",
        body: `${client.name} marcou ${procedure.name} em ${brDay(input.date)} às ${input.start} com ${professional.name}.`.slice(0, 220),
        type: "agenda",
        href: `/agenda?data=${input.date}`,
        createdAt: nowMs,
        read: false,
      };
    }

    await db.patch(base, updates);
    return {
      kind: "booked",
      booking: { appointmentId, procedureName: procedure.name, professionalName: professional.name, date: input.date, start: input.start, end, depositAmount: deposit.amount, depositPct: deposit.pct, manageToken },
    };
  } catch (error) {
    await undo();
    throw error;
  }
}
