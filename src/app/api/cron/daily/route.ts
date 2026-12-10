import { connection } from "next/server";
import { amountRemaining, isUnpaid } from "@/lib/finance";
import { dbGet, dbPatch, signInWithPassword } from "@/lib/server/firebase-rest";
import { sendMany, smsConfigured } from "@/lib/server/sms";
import { SITE_URL } from "@/lib/brand";
import { agendaMessage, confirmUrl, dateInSaoPaulo, delinquencyMessage, delinquencyPlan, noticesMessage, reminderMessage, toE164BR, type OverdueItem } from "@/lib/sms";
import { isBlocking } from "@/lib/schedule";
import { noticeIsFor, type Appointment, type Client, type Clinic, type ConfirmLink, type Member, type Notice } from "@/lib/types";

/**
 * SMS automatico do dia: cada profissional recebe a propria agenda, todos recebem os avisos publicados hoje e
 * a equipe e avisada dos pagamentos em aberto (atendimentos concluidos em dias anteriores sem pagamento registrado).
 * Chame por um agendador (cron-job.org, GitHub Actions, Vercel Cron...) todas as manhas:
 *   GET /api/cron/daily   com o cabecalho   Authorization: Bearer <CRON_SECRET>
 * Le o banco como um usuario "automacao" (admin da clinica) cujo login fica nas variaveis de ambiente.
 */
async function digestClinic(clinicId: string, idToken: string, today: string) {
  const base = `clinics/${clinicId}`;
  const yesterday = dateInSaoPaulo(Date.now() - 86_400_000);
  const since = dateInSaoPaulo(Date.now() - 90 * 86_400_000);
  const [info, members, appointments, notices, past] = await Promise.all([
    dbGet<Clinic>(`${base}/info`, idToken),
    dbGet<Record<string, Member>>(`${base}/members`, idToken),
    dbGet<Record<string, Appointment>>(`${base}/appointments`, idToken, { orderBy: '"date"', equalTo: JSON.stringify(today) }),
    dbGet<Record<string, Notice>>(`${base}/notices`, idToken),
    dbGet<Record<string, Appointment>>(`${base}/appointments`, idToken, {
      orderBy: '"date"',
      startAt: JSON.stringify(since),
      endAt: JSON.stringify(yesterday),
    }),
  ]);
  if (!info || !members) return { clinicId, error: "Sem acesso à clínica. O usuário de automação precisa ser administrador dela." };

  const withPhone = Object.entries(members).filter(([, member]) => member.active && member.phone);
  const active = Object.values(appointments ?? {}).filter((item) => isBlocking(item.status));

  const agenda = withPhone.flatMap(([uid, member]) => {
    const mine = active.filter((item) => item.professionalId === uid);
    return mine.length ? [{ to: member.phone as string, text: agendaMessage(info.name, today, mine) }] : [];
  });

  const todays = Object.values(notices ?? {}).filter((notice) => dateInSaoPaulo(notice.createdAt) === today);
  const avisos = todays.length
    ? withPhone.flatMap(([uid, member]) => {
        const mine = todays.filter((notice) => noticeIsFor(notice, uid));
        return mine.length ? [{ to: member.phone as string, text: noticesMessage(info.name, mine) }] : [];
      })
    : [];

  // Inadimplencia: pagamento de dia anterior ainda em aberto. Cada pendencia e avisada uma vez por dia
  // (o marcador `overdueSmsDate` tambem e usado pelo app, entao ninguem recebe em duplicidade).
  const overdue: OverdueItem[] = Object.entries(past ?? {})
    .map(([id, item]) => ({ id, ...item }))
    .filter((item) => isUnpaid(item) && item.overdueSmsDate !== today)
    .map((item) => ({
      id: item.id,
      clientName: item.clientName,
      procedureName: item.procedureName,
      date: item.date,
      remaining: amountRemaining(item),
      professionalId: item.professionalId,
    }));
  const plan = delinquencyPlan(
    Object.entries(members).map(([id, member]) => ({ id, phone: member.phone, role: member.role, active: member.active })),
    overdue,
  );
  const cobranca = await sendMany(plan.map((entry) => ({ to: entry.to, text: delinquencyMessage(info.name, entry.items) })));
  if (cobranca.sent > 0) {
    const ids = new Set(plan.flatMap((entry) => entry.items.map((item) => item.id)));
    await dbPatch(base, idToken, Object.fromEntries([...ids].map((id) => [`appointments/${id}/overdueSmsDate`, today])));
  }

  // Lembrete aos CLIENTES com atendimento amanha, com link de 1 toque para confirmar, remarcar ou cancelar.
  // O marcador `reminderDate` evita lembrar duas vezes (o botao manual da Agenda usa o mesmo).
  const tomorrow = dateInSaoPaulo(Date.now() + 86_400_000);
  const [nextDay, clients] = await Promise.all([
    dbGet<Record<string, Appointment>>(`${base}/appointments`, idToken, { orderBy: '"date"', equalTo: JSON.stringify(tomorrow) }),
    dbGet<Record<string, Client>>(`${base}/clients`, idToken),
  ]);
  const writes: Record<string, unknown> = {};
  const reminders = Object.entries(nextDay ?? {}).flatMap(([id, item]) => {
    const phone = clients?.[item.clientId]?.phone;
    if (!isBlocking(item.status) || item.reminderDate === tomorrow || !phone || !toE164BR(phone)) return [];
    const token = crypto.randomUUID().replace(/-/g, "");
    const link: ConfirmLink = {
      appointmentId: id,
      clinicName: info.name,
      clientName: item.clientName,
      procedureName: item.procedureName,
      professionalName: item.professionalName,
      date: item.date,
      start: item.start,
      status: "enviado",
      createdBy: "automacao",
      createdAt: Date.now(),
      expiresAt: Date.parse(`${item.date}T23:59:59`) + 86_400_000,
    };
    writes[`confirmLinks/${token}`] = link;
    writes[`appointments/${id}/reminderDate`] = tomorrow;
    return [{ to: phone, text: reminderMessage(info.name, item.clientName, item.procedureName, item.date, item.start, confirmUrl(SITE_URL, clinicId, token)) }];
  });
  const lembretes = await sendMany(reminders);
  if (lembretes.sent > 0) await dbPatch(base, idToken, writes);

  const [agendaResult, avisosResult] = [await sendMany(agenda), await sendMany(avisos)];
  return { clinicId, agenda: agendaResult, avisos: avisosResult, pagamentosEmAberto: cobranca, lembretesClientes: lembretes };
}

async function run(request: Request) {
  const { CRON_SECRET, AUTOMATION_EMAIL, AUTOMATION_PASSWORD, AUTOMATION_CLINIC_IDS } = process.env;
  const clinicIds = (AUTOMATION_CLINIC_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  if (!CRON_SECRET || !AUTOMATION_EMAIL || !AUTOMATION_PASSWORD || clinicIds.length === 0 || !smsConfigured()) {
    return Response.json({ error: "cron_not_configured" }, { status: 501 });
  }
  if (request.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const idToken = await signInWithPassword(AUTOMATION_EMAIL, AUTOMATION_PASSWORD);
  const today = dateInSaoPaulo(Date.now());
  const report = [];
  for (const clinicId of clinicIds) report.push(await digestClinic(clinicId, idToken, today));
  return Response.json({ date: today, report });
}

export async function GET(request: Request) {
  // Marca a rota como dinamica: ela nunca deve ser pre-renderizada no build.
  await connection();
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
