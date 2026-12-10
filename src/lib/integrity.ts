/**
 * Alertas de integridade: sinais de que algo pode estar errado (ou foi mexido sem cuidado) no caixa, nos pagamentos e nas
 * alteracoes. Funcoes puras sobre dados de um periodo; a tela so busca os dados quando o administrador pede.
 */
import type { Appointment, AuditEntry, CashDay, Member, Quote, Transaction, WithId } from "./types";

export type Severity = "alta" | "media" | "baixa";
export type AlertKind = "caixa" | "caixa-aberto" | "desconto" | "exclusoes" | "fora-do-horario" | "sem-pagamento" | "pagamento-sem-atendimento" | "estornos";

export interface IntegrityAlert {
  /** Estavel (para marcar como conferido). */
  id: string;
  severity: Severity;
  kind: AlertKind;
  title: string;
  detail: string;
  /** Quando aconteceu (ms), para ordenar. */
  at: number;
  href?: string;
}

export interface IntegrityInput {
  /** "yyyy-MM-dd" de hoje. */
  today: string;
  appointments: WithId<Appointment>[];
  transactions: WithId<Transaction>[];
  cashDays: WithId<CashDay>[];
  audit: WithId<AuditEntry>[];
  quotes: WithId<Quote>[];
  members: WithId<Member>[];
  clinic: { openTime: string; closeTime: string; workDays: number[] };
}

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const dayMs = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Data, minutos do dia e dia da semana de um instante, no horario de Sao Paulo. */
export function saoPaulo(at: number): { date: string; minutes: number; weekday: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), weekday: weekdays.indexOf(parts.weekday) };
}

const DELETING = /^(Excluiu|Estornou|Cancelou despesa|Esvaziou a lixeira|Desfez pagamento)/;
const BURST_MS = 30 * 60_000;
const BURST_MIN = 3;

export function integrityAlerts(input: IntegrityInput): IntegrityAlert[] {
  const alerts: IntegrityAlert[] = [];
  const add = (alert: IntegrityAlert) => void alerts.push(alert);
  const memberName = (uid: string) => input.members.find((member) => member.id === uid)?.name ?? "Alguém";

  // 1) Caixa: diferenca no fechamento e caixas esquecidos abertos.
  for (const day of input.cashDays) {
    const date = day.id.slice(0, 10);
    if (day.closedAt) {
      const difference = day.difference ?? (day.countedCash ?? 0) - (day.expectedCash ?? 0);
      if (difference !== 0) {
        add({
          id: `caixa-${day.id}`,
          severity: Math.abs(difference) >= 5000 ? "alta" : "media",
          kind: "caixa",
          title: `${difference < 0 ? "Falta" : "Sobra"} de ${money(Math.abs(difference))} no caixa de ${brDate(date)}`,
          detail: `${day.closedByName ?? day.openedByName}: ${day.justification ? `“${day.justification}”` : "sem justificativa"}${day.recounts ? ` · recontou ${day.recounts}x` : ""}`,
          at: day.closedAt,
          href: "/pagamentos",
        });
      } else if ((day.recounts ?? 0) >= 2) {
        add({ id: `caixa-recontagem-${day.id}`, severity: "baixa", kind: "caixa", title: `Caixa de ${brDate(date)} recontado ${day.recounts} vezes`, detail: `${day.closedByName ?? day.openedByName} contou de novo depois de ver a diferença.`, at: day.closedAt, href: "/pagamentos" });
      }
    } else if (date < input.today) {
      add({ id: `caixa-aberto-${day.id}`, severity: "media", kind: "caixa-aberto", title: `Caixa de ${brDate(date)} ficou aberto`, detail: `Aberto por ${day.openedByName} e nunca fechado: o dinheiro da gaveta não foi conferido.`, at: day.openedAt, href: "/pagamentos" });
    }
  }

  // 2) Descontos muito acima da media (orcamentos e atendimentos com desconto).
  const discounts = [
    ...input.quotes.filter((quote) => quote.discount).map((quote) => ({ id: `quote-${quote.id}`, pct: (quote.discount ?? 0) / (quote.total + (quote.discount ?? 0)), amount: quote.discount ?? 0, who: quote.createdByName ?? memberName(quote.createdBy), what: `orçamento de ${quote.clientName}`, at: quote.createdAt, href: "/orcamentos" })),
    ...input.appointments
      .filter((appointment) => appointment.discount && appointment.price > 0)
      .map((appointment) => ({ id: `apt-${appointment.id}`, pct: (appointment.discount ?? 0) / appointment.price, amount: appointment.discount ?? 0, who: appointment.professionalName, what: `atendimento de ${appointment.clientName}`, at: appointment.completedAt ?? appointment.createdAt, href: `/agenda?data=${appointment.date}&abrir=${appointment.id}` })),
  ];
  const mean = discounts.reduce((sum, item) => sum + item.pct, 0) / Math.max(discounts.length, 1);
  for (const item of discounts) {
    const outlier = discounts.length >= 3 ? item.pct >= mean * 2 && item.pct - mean >= 0.1 : item.pct >= 0.3;
    if (!outlier) continue;
    add({
      id: `desconto-${item.id}`,
      severity: item.pct >= 0.4 ? "alta" : "media",
      kind: "desconto",
      title: `Desconto de ${Math.round(item.pct * 100)}% (${money(item.amount)}) em ${item.what}`,
      detail: `${item.who}. A média dos descontos do período é ${Math.round(mean * 100)}%.`,
      at: item.at,
      href: item.href,
    });
  }

  // 3) Exclusoes/estornos em sequencia pela mesma pessoa.
  const byUser = new Map<string, WithId<AuditEntry>[]>();
  for (const entry of input.audit.filter((item) => DELETING.test(item.action)).sort((a, b) => a.at - b.at)) byUser.set(entry.userId, [...(byUser.get(entry.userId) ?? []), entry]);
  for (const [uid, entries] of byUser) {
    let start = 0;
    for (let end = 0; end < entries.length; end++) {
      while (entries[end].at - entries[start].at > BURST_MS) start++;
      if (end - start + 1 === BURST_MIN) {
        const burst = entries.slice(start);
        const count = burst.filter((item) => item.at - entries[start].at <= BURST_MS).length;
        add({
          id: `exclusoes-${uid}-${entries[start].at}`,
          severity: count >= 5 ? "alta" : "media",
          kind: "exclusoes",
          title: `${memberName(uid)} apagou/estornou ${count}+ itens em 30 minutos`,
          detail: burst.slice(0, 4).map((item) => `${item.action}: ${item.target}`).join(" · "),
          at: entries[start].at,
          href: "/auditoria",
        });
        start = end + 1; // um alerta por rajada
      }
    }
  }

  // 4) Alteracoes fora do horario da clinica (por quem nao e administrador), agrupadas por pessoa e dia.
  const open = toMinutes(input.clinic.openTime) - 60;
  const close = toMinutes(input.clinic.closeTime) + 120;
  const off = new Map<string, { uid: string; date: string; entries: WithId<AuditEntry>[] }>();
  for (const entry of input.audit) {
    if (input.members.find((member) => member.id === entry.userId)?.role === "admin") continue;
    const when = saoPaulo(entry.at);
    const outside = when.minutes < open || when.minutes > close || !input.clinic.workDays.includes(when.weekday);
    if (!outside) continue;
    const key = `${entry.userId}-${when.date}`;
    off.set(key, { uid: entry.userId, date: when.date, entries: [...(off.get(key)?.entries ?? []), entry] });
  }
  for (const [key, group] of off) {
    const financial = group.entries.some((entry) => entry.area === "Financeiro");
    add({
      id: `fora-${key}`,
      severity: financial ? "alta" : "media",
      kind: "fora-do-horario",
      title: `${memberName(group.uid)} mexeu no sistema fora do horário em ${brDate(group.date)} (${group.entries.length}x)`,
      detail: group.entries.slice(0, 4).map((entry) => `${entry.action}: ${entry.target}`).join(" · "),
      at: group.entries[0].at,
      href: "/auditoria",
    });
  }

  // 5) Atendimento concluido sem pagamento (de dias anteriores).
  for (const appointment of input.appointments) {
    if (appointment.status !== "concluido" || appointment.date >= input.today) continue;
    const owed = appointment.price - (appointment.discount ?? 0) - (appointment.deposit && appointment.depositPaid ? appointment.deposit : 0) - (appointment.paidAmount ?? 0);
    if (appointment.paymentStatus === "pago" || owed <= 0) continue;
    const late = Math.round((dayMs(input.today) - dayMs(appointment.date)) / 86_400_000);
    add({
      id: `sem-pagamento-${appointment.id}`,
      severity: late > 7 ? "alta" : "media",
      kind: "sem-pagamento",
      title: `${appointment.clientName}: atendimento concluído sem pagamento (${money(owed)})`,
      detail: `${appointment.procedureName} em ${brDate(appointment.date)} com ${appointment.professionalName} · há ${late} dia(s).`,
      at: dayMs(appointment.date),
      href: "/pagamentos",
    });
  }

  // 6) Pagamento sem atendimento: de atendimento que nao consta concluido, ou receita de procedimento sem atendimento ligado.
  const byId = new Map(input.appointments.map((appointment) => [appointment.id, appointment]));
  for (const transaction of input.transactions) {
    if (transaction.type !== "receita" || transaction.status === "estornado") continue;
    const appointment = transaction.appointmentId ? byId.get(transaction.appointmentId) : undefined;
    if (appointment && appointment.status !== "concluido" && transaction.category !== "Sinais de reserva") {
      add({ id: `pag-sem-atend-${transaction.id}`, severity: "alta", kind: "pagamento-sem-atendimento", title: `Pagamento de ${money(transaction.amount)} de atendimento ${appointment.status}`, detail: `${appointment.clientName} · ${appointment.procedureName} em ${brDate(appointment.date)}. Lançado por ${memberName(transaction.createdBy)}.`, at: transaction.createdAt, href: "/financeiro" });
    } else if (!transaction.appointmentId && transaction.category === "Procedimentos") {
      add({ id: `pag-manual-${transaction.id}`, severity: "media", kind: "pagamento-sem-atendimento", title: `Receita de procedimento sem atendimento: ${money(transaction.amount)}`, detail: `${transaction.description || "Sem descrição"} em ${brDate(transaction.date)}. Lançado por ${memberName(transaction.createdBy)}.`, at: transaction.createdAt, href: "/financeiro" });
    }
  }

  // 7) Muitos estornos da mesma pessoa no periodo.
  const reversals = new Map<string, number>();
  for (const transaction of input.transactions) if (transaction.status === "estornado" && transaction.reversal) reversals.set(transaction.reversal.by, (reversals.get(transaction.reversal.by) ?? 0) + 1);
  for (const [uid, count] of reversals) {
    if (count >= 3) add({ id: `estornos-${uid}`, severity: "media", kind: "estornos", title: `${memberName(uid)} fez ${count} estornos no período`, detail: "Confira os motivos em Financeiro (lançamentos estornados mostram quem, quando e por quê).", at: Date.now(), href: "/financeiro" });
  }

  const rank: Record<Severity, number> = { alta: 0, media: 1, baixa: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || b.at - a.at);
}
