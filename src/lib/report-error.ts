/**
 * Aviso de falhas (navegador): quando uma tela quebra, manda um relato curto para /api/report-error, que registra nos logs da
 * hospedagem e, se o e-mail estiver configurado, avisa o responsavel. So vai o que ajuda a achar o problema: mensagem, trecho do
 * erro, nome da tela (sem os dados depois do "?"), navegador e a hora. Nada de nome, e-mail ou dados de cliente.
 */

/** Erros que nao sao defeito do sistema (internet caindo, extensoes do navegador, versao antiga da pagina) e so fariam barulho. */
const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i, /Failed to fetch/i, /Load failed/i, /NetworkError/i, /AbortError/i, /ChunkLoadError/i, /Loading (CSS )?chunk/i, /Non-Error promise rejection/i, /The operation was aborted/i];

const sent = new Set<string>();
let total = 0;

export function reportError(error: unknown, source: string, extra: { digest?: string } = {}): void {
  if (typeof window === "undefined") return;
  const failure = error instanceof Error ? error : new Error(typeof error === "string" ? error : (() => {
    try {
      return JSON.stringify(error) ?? "erro sem detalhe";
    } catch {
      return "erro sem detalhe";
    }
  })());
  const message = (failure.message || "erro sem mensagem").slice(0, 300);
  if (NOISE.some((pattern) => pattern.test(message) || pattern.test(failure.name))) return;
  // No maximo 5 relatos por visita, e o mesmo erro so uma vez: um defeito num laco nao enche a caixa de e-mail.
  const key = `${source}:${message}`;
  if (sent.has(key) || total >= 5) return;
  sent.add(key);
  total += 1;

  const body = JSON.stringify({
    message,
    stack: (failure.stack ?? "").slice(0, 2000),
    digest: extra.digest,
    source,
    path: window.location.pathname,
    agent: navigator.userAgent.slice(0, 160),
    at: Date.now(),
  });
  try {
    if (navigator.sendBeacon?.("/api/report-error", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // cai no fetch abaixo
  }
  void fetch("/api/report-error", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
}
