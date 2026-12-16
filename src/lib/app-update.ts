/**
 * Atualizacao automatica do sistema: quando uma publicacao nova entra no ar, as telas abertas trocam sozinhas para ela, sem ninguem
 * limpar cache nem reinstalar o aplicativo. Aqui ficam as pecas que nao dependem do React; quem usa e `components/pwa-register.tsx`.
 *
 * Como uma tela descobre a versao nova: `public/version.json` (carimbado a cada build por scripts/stamp-build.mjs) e comparado com a
 * versao gravada dentro da propria tela (`BUILD`). Quando difere, a tela recarrega na primeira hora boa (ver `safeToReload`).
 */

/** A versao desta tela (carimbada no build). "dev" = sem carimbo (desenvolvimento): nada e conferido. */
export const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

/** Ultima versao para a qual esta aba recarregou, e quando: evita recarregar em laco se a rede entregar uma copia antiga. */
const UPDATED_KEY = "fmrt-updated-to";
/** Se recarregou e a tela continuou na versao antiga, so tenta de novo depois deste tempo (ms). */
const RETRY_AFTER = 10 * 60_000;
/** Ultima vez que esta aba recarregou por causa de um arquivo que sumiu do servidor. */
const CHUNK_KEY = "fmrt-chunk-reload";
/** Sem tocar em nada por este tempo (ms) antes de recarregar sozinho: protege um botao recem-apertado (gravacao em andamento). */
const IDLE_BEFORE_RELOAD = 20_000;
/** Texto digitado e deixado de lado por este tempo (ms) deixa de segurar a atualizacao. */
const ABANDONED_AFTER = 10 * 60_000;
/** Por quanto tempo (ms), no maximo, um `holdUpdates` segura a atualizacao. */
const HOLD_MAX = 30 * 60_000;

/** Quando a versao foi publicada: o carimbo comeca com a data e a hora (UTC) do build. `null` sem carimbo (desenvolvimento). */
export function buildDate(build: string = BUILD): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(build);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
}

const CHECK_EVENT = "fm-check-update";

/** Pede ao atualizador (components/pwa-register.tsx) para conferir agora se ha versao nova e trocar para ela. */
export function requestUpdateCheck(): void {
  window.dispatchEvent(new Event(CHECK_EVENT));
}

export function onUpdateCheckRequest(listener: () => void): () => void {
  window.addEventListener(CHECK_EVENT, listener);
  return () => window.removeEventListener(CHECK_EVENT, listener);
}

/** A versao que esta no ar agora (sempre lida da rede). `null` = nao deu para saber (sem internet, por exemplo). */
export async function publishedBuild(): Promise<string | null> {
  try {
    const response = await fetch("/version.json", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { build?: unknown };
    return typeof data.build === "string" && data.build ? data.build : null;
  } catch {
    return null;
  }
}

function readSession(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeSession(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Sem armazenamento: so nao lembramos.
  }
}

/** Esta aba ja recarregou para esta versao ha pouco (e continuou antiga)? */
export function recentlyReloadedTo(build: string): boolean {
  const [done, at] = readSession(UPDATED_KEY).split("|");
  return done === build && Date.now() - Number(at) < RETRY_AFTER;
}

/** Recarrega a tela para pegar a versao `build`. */
export function reloadTo(build: string): void {
  writeSession(UPDATED_KEY, `${build}|${Date.now()}`);
  window.location.reload();
}

/* ---------- Hora boa para recarregar ---------- */

const holds = new Set<{ at: number }>();

/**
 * Segura a atualizacao automatica enquanto algo que nao deve ser interrompido esta em andamento (ex.: os passos do agendamento).
 * Devolve a funcao que solta. Um pedido esquecido (aba deixada aberta no meio do caminho) deixa de valer depois de 30 minutos.
 */
export function holdUpdates(): () => void {
  const hold = { at: Date.now() };
  holds.add(hold);
  return () => void holds.delete(hold);
}

const held = (): boolean => [...holds].some((hold) => Date.now() - hold.at < HOLD_MAX);

let lastInteraction = 0;
let typedAt = 0;
let typedPath = "";

/** Liga o acompanhamento do uso da tela (toques, teclas, digitacao, envio de formulario). Devolve a funcao que desliga. */
export function watchActivity(): () => void {
  const touched = () => {
    lastInteraction = Date.now();
  };
  const typed = () => {
    lastInteraction = typedAt = Date.now();
    typedPath = window.location.pathname;
  };
  const submitted = () => {
    lastInteraction = Date.now();
    typedAt = 0;
  };
  const options = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", touched, options);
  document.addEventListener("keydown", touched, options);
  document.addEventListener("input", typed, options);
  document.addEventListener("submit", submitted, options);
  return () => {
    document.removeEventListener("pointerdown", touched, options);
    document.removeEventListener("keydown", touched, options);
    document.removeEventListener("input", typed, options);
    document.removeEventListener("submit", submitted, options);
  };
}

const TEXT_INPUTS = new Set(["text", "search", "email", "tel", "url", "password", "number", "date", "time", "datetime-local", "month"]);

/** A pessoa esta no meio de alguma coisa agora? Janela aberta (formulario, confirmacao) ou campo de texto em uso. */
function busyNow(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  return active.isContentEditable || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || (active instanceof HTMLInputElement && TEXT_INPUTS.has(active.type));
}

/**
 * Da para recarregar agora sem atrapalhar? Nao, se: algo pediu para segurar (`holdUpdates`: cadastro ou login em andamento, passos do
 * agendamento); ha uma janela aberta ou um campo em uso; a pessoa tocou na tela ha menos de 20 segundos; ou digitou algo nesta tela e
 * ainda nao enviou (ate 10 minutos parado).
 */
export function safeToReload(): boolean {
  if (held() || busyNow()) return false;
  const now = Date.now();
  if (now - lastInteraction < IDLE_BEFORE_RELOAD) return false;
  return !(typedAt > 0 && typedPath === window.location.pathname && now - typedAt < ABANDONED_AFTER);
}

/* ---------- Arquivo da versao antiga que sumiu do servidor ---------- */

/** O erro e de um pedaco do site que nao pode ser baixado? Depois de uma publicacao, os arquivos da versao anterior saem do servidor. */
export function isStaleChunkError(error: unknown): boolean {
  const failure = error as { name?: unknown; message?: unknown } | null | undefined;
  const text = `${typeof failure?.name === "string" ? failure.name : ""} ${typeof failure?.message === "string" ? failure.message : typeof error === "string" ? error : ""}`;
  return /ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed|Failed to load chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(text);
}

/** Vale recarregar por causa deste erro? So com internet e no maximo uma vez por minuto nesta aba (sem laco se o problema for outro). */
export function canRecoverFromStaleChunk(error: unknown): boolean {
  if (typeof window === "undefined" || !isStaleChunkError(error) || navigator.onLine === false) return false;
  return Date.now() - Number(readSession(CHUNK_KEY) || 0) > 60_000;
}

/** Recarrega a tela para trocar a versao antiga (com arquivo faltando) pela que esta no ar. Devolve se recarregou. */
export function recoverFromStaleChunk(error: unknown): boolean {
  if (!canRecoverFromStaleChunk(error)) return false;
  writeSession(CHUNK_KEY, String(Date.now()));
  window.location.reload();
  return true;
}
