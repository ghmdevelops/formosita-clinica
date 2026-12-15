import { dbGet, dbPatch, signInWithPassword } from "@/lib/server/firebase-rest";
import { lockKeys } from "@/lib/schedule";
import { hasFullAccess, type Appointment, type ConfirmChoice, type ConfirmLink, type Member, type WaitlistEntry } from "@/lib/types";
import { waitlistMatches } from "@/lib/waitlist";

/**
 * Resposta do cliente ao lembrete (link de 1 toque), aplicada NA HORA pelo servidor, sem depender de alguem da equipe
 * estar com o sistema aberto: confirma ou cancela o atendimento (liberando o horario) e avisa a equipe pelo sino
 * (num cancelamento, tambem que ha gente na lista de espera querendo a vaga).
 *
 * Usa um usuario de automacao (AUTOMATION_EMAIL / AUTOMATION_PASSWORD, administrador das clinicas em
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

  // 3) Lista de espera: num cancelamento, a equipe e avisada de quantas pessoas querem o mesmo procedimento (e avisa por SMS em Lista de espera).
  let waitlistNote = "";
  if (appointment && status === "cancelado") {
    const waiting = await dbGet<Record<string, WaitlistEntry>>(`${base}/waitlist`, idToken, { orderBy: '"status"', equalTo: '"aguardando"' });
    const matches = waitlistMatches(Object.entries(waiting ?? {}).map(([id, item]) => ({ ...item, id })), appointment);
    if (matches.length) waitlistNote = ` ${matches.length} pessoa(s) na lista de espera querem esse horário: avise por SMS em Lista de espera.`;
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
