import { BRAND } from "@/lib/brand";
import { parseEmails } from "@/lib/owner-summary";
import { mailConfigured, sendMail } from "@/lib/server/mailer";

/**
 * Recebe o relato de uma falha (lib/report-error.ts): registra nos logs da hospedagem (aparece como "[falha]") e, se houver
 * RESEND_API_KEY e ALERT_EMAIL, avisa por e-mail. Quem chama e qualquer visitante do site, entao: so aceita pedidos do proprio
 * site, limita o tamanho, ignora o mesmo erro por 30 minutos e manda no maximo 10 e-mails por hora (por instancia do servidor).
 */
const WINDOW_MS = 30 * 60_000;
const recent = new Map<string, number>();
const hour = { start: 0, count: 0 };
const ok = () => new Response(null, { status: 204 });
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    if (origin && host && new URL(origin).host !== host) return ok();
  } catch {
    return ok();
  }
  const raw = await request.text();
  if (raw.length > 8000) return ok();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return ok();
  }

  const report = { message: clip(data.message, 300), source: clip(data.source, 20), path: clip(data.path, 120), digest: clip(data.digest, 40), agent: clip(data.agent, 160) };
  if (!report.message) return ok();
  const stack = clip(data.stack, 2000);

  const key = `${report.source}:${report.message}`.slice(0, 200);
  const now = Date.now();
  if ((recent.get(key) ?? 0) > now - WINDOW_MS) return ok();
  recent.set(key, now);
  if (recent.size > 200) for (const [item, at] of recent) if (at < now - WINDOW_MS) recent.delete(item);

  console.error("[falha]", JSON.stringify(report), stack);

  const to = parseEmails(process.env.ALERT_EMAIL);
  if (to.length > 0 && mailConfigured()) {
    if (now - hour.start > 3_600_000) Object.assign(hour, { start: now, count: 0 });
    if (hour.count < 10) {
      hour.count += 1;
      await sendMail({
        to,
        subject: `Falha no sistema (${BRAND.short}): ${report.message.slice(0, 80)}`,
        text: [
          `Uma tela do ${BRAND.name} quebrou.`,
          "",
          `Erro: ${report.message}`,
          `Onde: ${report.path || "?"} (${report.source})`,
          report.digest ? `Código: ${report.digest}` : "",
          `Navegador: ${report.agent}`,
          `Quando: ${new Date(now).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
          "",
          stack ? `Detalhe técnico:\n${stack}` : "",
        ]
          .filter((line, index, all) => line !== "" || all[index - 1] !== "")
          .join("\n"),
      }).catch(() => undefined);
    }
  }
  return ok();
}
