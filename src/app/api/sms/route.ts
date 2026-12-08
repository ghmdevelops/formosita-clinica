import { dbGet, verifyIdToken } from "@/lib/server/firebase-rest";
import { sendMany, smsConfigured } from "@/lib/server/sms";
import { toE164BR } from "@/lib/sms";
import { hasFullAccess, type Member } from "@/lib/types";

/**
 * Tipos de envio e quem pode usar cada um:
 * - cliente: recepcao/profissional/admin (fichas de cadastro, resposta a pedidos de horario)
 * - self:    qualquer membro; o destino e SEMPRE o celular do proprio usuario cadastrado em Equipe
 * - convite, agenda, aviso: somente administradores
 */
const KINDS = ["cliente", "self", "convite", "agenda", "aviso"] as const;
type Kind = (typeof KINDS)[number];
const ADMIN_ONLY: Kind[] = ["convite", "agenda", "aviso"];

const MAX_MESSAGES = 50;
const MAX_TEXT = 480;
// Teto por hora para limitar custo e abuso (memoria do processo: melhor esforco, nao substitui o limite do provedor).
const HOURLY_LIMIT = { admin: 300, staff: 40 };
const usage = new Map<string, number[]>();

function withinLimit(uid: string, count: number, limit: number): boolean {
  const now = Date.now();
  const recent = (usage.get(uid) ?? []).filter((time) => now - time < 3_600_000);
  if (recent.length + count > limit) {
    usage.set(uid, recent);
    return false;
  }
  usage.set(uid, [...recent, ...Array<number>(count).fill(now)]);
  return true;
}

interface Payload {
  clinicId: string;
  kind: Kind;
  messages: { to: string; text: string }[];
}

function parse(raw: unknown): Payload | null {
  if (!raw || typeof raw !== "object") return null;
  const { clinicId, kind, messages } = raw as Record<string, unknown>;
  if (typeof clinicId !== "string" || !/^[\w-]{10,40}$/.test(clinicId)) return null;
  const validKind = KINDS.find((item) => item === kind);
  if (!validKind || !Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) return null;
  const valid = messages.every(
    (message) =>
      message &&
      typeof message.to === "string" &&
      typeof message.text === "string" &&
      message.text.length > 0 &&
      message.text.length <= MAX_TEXT,
  );
  return valid ? { clinicId, kind: validKind, messages } : null;
}

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (!smsConfigured()) return fail("sms_not_configured", 501);

  const payload = parse(await request.json().catch(() => null));
  if (!payload) return fail("Pedido inválido.", 400);

  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const uid = token ? await verifyIdToken(token).catch(() => null) : null;
  if (!token || !uid) return fail("Sessão inválida. Entre novamente.", 401);

  const member = await dbGet<Member>(`clinics/${payload.clinicId}/members/${uid}`, token).catch(() => null);
  if (!member?.active) return fail("Você não faz parte desta clínica.", 403);
  const admin = hasFullAccess(member.role);
  // Convite e liberacao de pessoas: so o administrador. Envios em lote (agenda, avisos): administrador e gerente.
  if (
    (payload.kind === "convite" && member.role !== "admin") ||
    (ADMIN_ONLY.includes(payload.kind) && !admin) ||
    (payload.kind === "cliente" && member.role === "apoio")
  ) {
    return fail("Seu acesso não permite este envio.", 403);
  }

  const targets =
    payload.kind === "self" ? [{ to: member.phone ?? "", text: payload.messages[0].text }] : payload.messages;
  if (payload.kind === "self" && !toE164BR(targets[0].to)) {
    return fail("Cadastre o seu celular em Equipe para receber SMS.", 400);
  }
  if (!withinLimit(uid, targets.length, admin ? HOURLY_LIMIT.admin : HOURLY_LIMIT.staff)) {
    return fail("Limite de envios por hora atingido. Tente mais tarde.", 429);
  }

  return Response.json(await sendMany(targets));
}
