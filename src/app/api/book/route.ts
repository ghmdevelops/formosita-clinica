import { NextResponse } from "next/server";
import { isTime } from "@/lib/online-booking";
import { isValidPhone } from "@/lib/sms";
import { bookInstant, FALLBACK_TEXT, type BookingInput } from "@/lib/server/booking";
import { serverConfigured, serverDb } from "@/lib/server/clinic-access";
import { verifyIdToken } from "@/lib/server/firebase-rest";
import { tooMany } from "@/lib/server/rate-limit";
import { SOURCE_OPTIONS } from "@/lib/types";

/**
 * Marcacao na hora pelo site, fora do expediente (lib/server/booking.ts). A pagina publica chama esta rota; se ela nao puder marcar
 * (servidor sem acesso, fora da faixa, cliente a conferir...), responde dizendo por que e a pagina envia o pedido normal.
 *
 * GET ?c=clinica -> { ready }: o servidor tem acesso aos dados desta clinica? (Configuracoes mostra se a marcacao na hora vai funcionar.)
 */
const fail = (code: string, message: string, status: number) => NextResponse.json({ ok: false, code, message }, { status });
const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function GET(request: Request) {
  const clinicId = new URL(request.url).searchParams.get("c") ?? "";
  return NextResponse.json({ ready: /^[\w-]{10,40}$/.test(clinicId) && serverConfigured(clinicId) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw) return fail("invalid", "Pedido inválido.", 400);

  const clinicId = text(raw.clinicId, 40);
  const procedureId = text(raw.procedureId, 80);
  const professionalId = text(raw.professionalId, 80);
  const date = text(raw.date, 10);
  const start = text(raw.start, 5);
  const name = text(raw.name, 100);
  const phone = text(raw.phone, 20);
  const email = text(raw.email, 120).toLowerCase();
  const consentVersion = text(raw.consentVersion, 20);
  if (!/^[\w-]{10,40}$/.test(clinicId) || !/^[\w-]{1,80}$/.test(procedureId) || (professionalId && !/^[\w-]{1,80}$/.test(professionalId))) return fail("invalid", "Pedido inválido.", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isTime(start)) return fail("invalid", "Escolha o dia e o horário.", 400);
  if (name.length < 2) return fail("invalid", "Informe seu nome.", 400);
  if (!isValidPhone(phone)) return fail("invalid", "Informe um celular válido, com DDD.", 400);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return fail("invalid", "E-mail inválido.", 400);
  if (!consentVersion) return fail("invalid", "Aceite a Política de Privacidade para continuar.", 400);

  // Freio contra reservas em massa: no maximo 3 por minuto e 8 por hora de cada origem.
  const origin = (request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "").split(",")[0].trim() || "sem-ip";
  if (tooMany(`book-burst:${origin}`, 3, 60_000) || tooMany(`book-hour:${origin}`, 8, 3_600_000)) {
    return fail("rate", "Muitas tentativas seguidas. Aguarde alguns minutos ou fale com a clínica.", 429);
  }

  try {
    const db = await serverDb(clinicId);
    if (!db) return fail("not_configured", "server_not_configured", 501);

    // Cliente logado (cadastro sem liberacao): o atendimento tambem aparece no portal dele.
    const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const accountUid = bearer ? ((await verifyIdToken(bearer).catch(() => null)) ?? undefined) : undefined;

    const input: BookingInput = {
      clinicId,
      procedureId,
      ...(professionalId ? { professionalId } : {}),
      date,
      start,
      name,
      phone,
      ...(email ? { email } : {}),
      ...(text(raw.notes, 500) ? { notes: text(raw.notes, 500) } : {}),
      ...(SOURCE_OPTIONS.includes(text(raw.source, 60) as (typeof SOURCE_OPTIONS)[number]) ? { source: text(raw.source, 60) } : {}),
      consentVersion,
      ...(accountUid ? { accountUid } : {}),
    };
    const outcome = await bookInstant(db, input);
    if (outcome.kind === "booked") return NextResponse.json({ ok: true, booking: outcome.booking }, { headers: { "Cache-Control": "no-store" } });
    if (outcome.kind === "taken") return fail("taken", outcome.message, 409);
    if (outcome.kind === "invalid") return fail("invalid", outcome.message, 400);
    // Conferir a ficha ou o limite de horarios revelaria que o celular ja e de um cliente: o visitante recebe a mesma resposta generica de qualquer falha.
    const reason = outcome.reason === "revisao" || outcome.reason === "limite" ? "indisponivel" : outcome.reason;
    return NextResponse.json({ ok: false, code: "fallback", reason, message: FALLBACK_TEXT[reason] }, { status: 422 });
  } catch (error) {
    console.error("[agendamento online]", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, code: "fallback", reason: "indisponivel", message: FALLBACK_TEXT.indisponivel }, { status: 503 });
  }
}
