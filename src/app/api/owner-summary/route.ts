import { NextResponse } from "next/server";
import { parseEmails, summaryHtml, summarySubject, summaryText } from "@/lib/owner-summary";
import { userDb } from "@/lib/server/clinic-access";
import { verifyIdToken } from "@/lib/server/firebase-rest";
import { MailNotConfigured, sendMail } from "@/lib/server/mailer";
import { lastClosedMonth, loadMonthlySummary } from "@/lib/server/owner-summary";
import type { Clinic, Member } from "@/lib/types";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * "Enviar agora" do resumo mensal (botao em Configuracoes e no Financeiro): so o administrador. Le os dados com o login de quem
 * chamou (as regras do banco continuam valendo) e manda o e-mail para os enderecos configurados ou, em `to: "me"`, so para ele.
 */
export async function POST(request: Request) {
  const idToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const body = (await request.json().catch(() => null)) as { clinicId?: string; month?: string; to?: "me" | "configured" } | null;
  if (!idToken || !body?.clinicId || !/^[\w-]{1,80}$/.test(body.clinicId)) return fail("Pedido inválido.", 400);
  const uid = await verifyIdToken(idToken);
  if (!uid) return fail("Sessão expirada. Entre de novo.", 401);

  try {
    const db = userDb(idToken);
    const member = await db.get<Member>(`clinics/${body.clinicId}/members/${uid}`);
    if (!member?.active || member.role !== "admin") return fail("Só o administrador envia o resumo.", 403);
    const info = await db.get<Partial<Clinic>>(`clinics/${body.clinicId}/info`);
    const configured = parseEmails(info?.summaryEmails);
    const recipients = body.to === "configured" && configured.length > 0 ? configured : parseEmails(member.email);
    if (recipients.length === 0) return fail("Não há e-mail para receber o resumo.", 400);

    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(body.month ?? "") ? (body.month as string) : lastClosedMonth();
    const summary = await loadMonthlySummary(db, body.clinicId, month);
    await sendMail({ to: recipients, subject: summarySubject(summary), text: summaryText(summary), html: summaryHtml(summary) });
    return NextResponse.json({ ok: true, to: recipients, month });
  } catch (error) {
    if (error instanceof MailNotConfigured) return fail(error.message, 501);
    return fail(error instanceof Error ? error.message : "Não foi possível enviar o resumo.", 502);
  }
}
