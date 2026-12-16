import { NextResponse } from "next/server";
import { parseEmails, summaryHtml, summarySubject, summaryText } from "@/lib/owner-summary";
import { ownersOf } from "@/lib/owners";
import { serverClinicIds, serverDb } from "@/lib/server/clinic-access";
import { mailConfigured, sendMail } from "@/lib/server/mailer";
import { lastClosedMonth, loadMonthlySummary } from "@/lib/server/owner-summary";
import type { Clinic, Member } from "@/lib/types";

/**
 * Resumo mensal por e-mail, chamado pelo agendador da hospedagem (vercel.json: dia 1 de cada mes, 11h UTC = 8h em Brasilia).
 * So roda com o cabecalho `Authorization: Bearer CRON_SECRET` (a Vercel envia sozinha quando CRON_SECRET existe). Para cada clinica
 * com o resumo ligado em Configuracoes, manda o do mes que acabou e anota em `summaryLog/{mes}` para nao repetir.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!mailConfigured()) return NextResponse.json({ error: "mail_not_configured" }, { status: 501 });

  const month = lastClosedMonth();
  const results: Record<string, string> = {};
  for (const clinicId of await serverClinicIds()) {
    try {
      const db = await serverDb(clinicId);
      if (!db) {
        results[clinicId] = "sem credencial do servidor";
        continue;
      }
      const info = await db.get<Partial<Clinic>>(`clinics/${clinicId}/info`);
      if (!info?.summaryEnabled) {
        results[clinicId] = "desligado";
        continue;
      }
      const logged = await db.get<{ error?: string }>(`clinics/${clinicId}/summaryLog/${month}`);
      if (logged && !logged.error) {
        results[clinicId] = "já enviado";
        continue;
      }
      let recipients = parseEmails(info.summaryEmails);
      // Sem lista de e-mails em Configuracoes: vai para todos os donos e socios (quem criou a clinica e quem foi marcado na Equipe).
      if (recipients.length === 0 && info.ownerId) {
        const members = Object.entries((await db.get<Record<string, Member>>(`clinics/${clinicId}/members`)) ?? {}).map(([id, member]) => ({ ...member, id }));
        recipients = parseEmails(ownersOf(members, { ownerId: info.ownerId }).map((owner) => owner.email).join(","));
      }
      if (recipients.length === 0) {
        results[clinicId] = "sem destinatário";
        continue;
      }
      try {
        const summary = await loadMonthlySummary(db, clinicId, month);
        await sendMail({ to: recipients, subject: summarySubject(summary), text: summaryText(summary), html: summaryHtml(summary) });
        await db.patch(`clinics/${clinicId}/summaryLog`, { [month]: { at: Date.now(), to: recipients.join(", ").slice(0, 300) } });
        results[clinicId] = `enviado para ${recipients.length}`;
      } catch (error) {
        const message = (error instanceof Error ? error.message : "falha no envio").slice(0, 280);
        await db.patch(`clinics/${clinicId}/summaryLog`, { [month]: { at: Date.now(), error: message } }).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      results[clinicId] = `erro: ${error instanceof Error ? error.message : "desconhecido"}`.slice(0, 200);
    }
  }
  return NextResponse.json({ month, results });
}
