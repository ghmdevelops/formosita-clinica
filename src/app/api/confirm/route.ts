import { dbGet, dbPatch, signInWithPassword } from "@/lib/server/firebase-rest";
import { sendMany, smsConfigured } from "@/lib/server/sms";
import { lockKeys } from "@/lib/schedule";
import { waitlistMessage } from "@/lib/sms";
import { hasFullAccess, type Appointment, type ConfirmChoice, type ConfirmLink, type Member, type WaitlistEntry } from "@/lib/types";
import { waitlistBookingLink, waitlistMatches } from "@/lib/waitlist";

/**
 * Resposta do cliente ao lembrete (link de 1 toque), aplicada NA HORA pelo servidor, sem depender de alguem da equipe
 * estar com o sistema aberto: confirma ou cancela o atendimento (liberando o horario), avisa a equipe pelo sino e,
 * num cancelamento, oferece a vaga para a lista de espera.
 *
 * Usa o mesmo usuario de automacao do cron (AUTOMATION_EMAIL / AUTOMATION_PASSWORD, administrador das clinicas em
 * AUTOMATION_CLINIC_IDS). Sem essa configuracao responde 501 e a pagina grava a resposta como antes (a equipe aplica
 * quando abrir o sistema). O token do link e a credencial do cliente: so vale para aquele atendimento, uma vez, ate expirar.
 */
const CHOICES: ConfirmChoice[] = ["confirmar", "remarcar", "cancelar"];
const fail = (error: string, status: number) => Response.json({ error }, { status });
const pushKey = () => `-${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

export async function POST(request: Request) {
  const { AUTOMATION_EMAIL, AUTOMATION_PASSWORD, AUTOMATION_CLINIC_IDS } = process.env;
  const raw = (await request.json().catch(() => null)) as { clinicId?: unknown; token?: unknown; choice?: unknown } | null;
  const clinicId = typeof raw?.clinicId === "string" ? raw.clinicId : "";
  const token = typeof raw?.token === "string" ? raw.token : "";
  const choice = CHOICES.find((item) => item === raw?.choice);
  if (!/^[\w-]{10,40}$/.test(clinicId) || !/^[a-z0-9]{16,40}$/.test(token) || !choice) return fail("Pedido inválido.", 400);

  const clinics = (AUTOMATION_CLINIC_IDS ?? "").split(",").map((id) => id.trim());
  if (!AUTOMATION_EMAIL || !AUTOMATION_PASSWORD || !clinics.includes(clinicId)) return fail("server_not_configured", 501);

  const idToken = await signInWithPassword(AUTOMATION_EMAIL, AUTOMATION_PASSWORD);
  const base = `clinics/${clinicId}`;
  const link = await dbGet<ConfirmLink>(`${base}/confirmLinks/${token}`, idToken);
  if (!link) return fail("Link não encontrado.", 404);
  if (link.status !== "enviado") return Response.json({ ok: true, choice: link.response?.choice ?? null, already: true });
  if (link.expiresAt < Date.now()) return fail("Este link expirou. Fale com a clínica.", 410);

  // 1) A resposta fica gravada primeiro: se algo falhar depois, a equipe ainda aplica pelo sistema (ConfirmationSync).
  await dbPatch(`${base}/confirmLinks/${token}`, idToken, { response: { choice, at: { ".sv": "timestamp" } }, status: "respondido" });

  // 2) Aplica no atendimento.
  const [appointment, members] = await Promise.all([
    dbGet<Appointment>(`${base}/appointments/${link.appointmentId}`, idToken),
    dbGet<Record<string, Member>>(`${base}/members`, idToken),
  ]);
  const updates: Record<string, unknown> = { [`confirmLinks/${token}/status`]: "aplicado" };
  const open = appointment && (appointment.status === "agendado" || appointment.status === "confirmado");
  const status = open && choice === "confirmar" ? "confirmado" : open && choice === "cancelar" ? "cancelado" : null;
  if (appointment) {
    // Linha do tempo do atendimento: a resposta do cliente fica registrada (quem agiu foi o proprio cliente, pelo link).
    const uid = (JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString()) as { user_id?: string; sub?: string }).user_id ?? "";
    updates[`appointmentEvents/${link.appointmentId}/${pushKey()}`] = {
      at: { ".sv": "timestamp" },
      by: uid,
      byName: "Cliente (link do lembrete)",
      type: choice === "confirmar" ? "confirmado_link" : choice === "cancelar" ? "cancelado_link" : "remarcar_link",
      detail: link.clientName,
    };
  }
  if (appointment && status) {
    updates[`appointments/${link.appointmentId}/status`] = status;
    if (appointment.clientUid) updates[`portal/${appointment.clientUid}/appointments/${link.appointmentId}/status`] = status;
    if (status === "cancelado") {
      for (const key of lockKeys(appointment)) updates[`slots/${appointment.date}/${appointment.professionalId}/${key}`] = null;
      for (const resourceId of appointment.resourceIds ?? []) {
        for (const key of lockKeys(appointment)) updates[`resourceSlots/${appointment.date}/${resourceId}/${key}`] = null;
      }
    }
  }

  // 3) Lista de espera: num cancelamento, as primeiras pessoas que querem o mesmo procedimento recebem o link (com SMS ativado).
  let waitlistNote = "";
  if (appointment && status === "cancelado") {
    const waiting = await dbGet<Record<string, WaitlistEntry>>(`${base}/waitlist`, idToken, { orderBy: '"status"', equalTo: '"aguardando"' });
    const matches = waitlistMatches(Object.entries(waiting ?? {}).map(([id, item]) => ({ ...item, id })), appointment);
    if (matches.length && smsConfigured()) {
      const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
      const bookingLink = waitlistBookingLink(origin, clinicId, appointment.procedureId);
      const result = await sendMany(matches.map((item) => ({ to: item.phone, text: waitlistMessage(link.clinicName, item.name, item.procedureName, bookingLink) })));
      const sent = matches.filter((item) => !result.failed.some((failure) => failure.to === item.phone));
      for (const item of sent) updates[`waitlist/${item.id}/status`] = "avisado";
      waitlistNote = sent.length ? ` Avisamos ${sent.length} pessoa(s) da lista de espera por SMS.` : "";
    } else if (matches.length) {
      waitlistNote = ` ${matches.length} pessoa(s) na lista de espera querem esse horário: chame pelo WhatsApp em Lista de espera.`;
    }
  }

  // 4) Avisa a gestao, a recepcao e o profissional pelo sino.
  const when = `${link.date.split("-").reverse().slice(0, 2).join("/")} às ${link.start}`;
  const text: Record<ConfirmChoice, string> = {
    confirmar: `${link.clientName} confirmou presença: ${link.procedureName} em ${when}.`,
    cancelar: `${link.clientName} cancelou pelo link: ${link.procedureName} em ${when}. O horário foi liberado.${waitlistNote}`,
    remarcar: `${link.clientName} pediu para remarcar: ${link.procedureName} (${when}). Entre em contato.`,
  };
  const staff = Object.entries(members ?? {})
    .filter(([id, member]) => member.active && (hasFullAccess(member.role) || member.role === "recepcao" || id === appointment?.professionalId))
    .map(([id]) => id);
  for (const uid of new Set(staff)) {
    updates[`notifications/${uid}/${pushKey()}`] = {
      title: choice === "confirmar" ? "Presença confirmada" : choice === "cancelar" ? "Cliente cancelou" : "Cliente quer remarcar",
      body: text[choice],
      type: "agenda",
      href: `/agenda?data=${link.date}`,
      createdAt: Date.now(),
      read: false,
    };
  }
  await dbPatch(base, idToken, updates);
  return Response.json({ ok: true, choice });
}
