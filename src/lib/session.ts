/** Sessoes (aparelhos) e registro de acessos: funcoes puras. */
import type { SessionRecord } from "./types";

/** "Chrome · Windows", "Safari · iPhone"... a partir do user-agent (sem bibliotecas; basta para reconhecer o aparelho). */
export function describeDevice(userAgent: string): string {
  const ua = userAgent || "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser\//.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS\//.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Navegador";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone/.test(ua)
      ? "iPhone"
      : /iPad/.test(ua)
        ? "iPad"
        : /Android/.test(ua)
          ? "Android"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "sistema desconhecido";
  return `${browser} · ${os}`;
}

/** IP sem o final (privacidade): 189.12.34.x ou 2804:14c:aa::. Vazio se nao for um IP. */
export function maskIp(ip: string): string {
  const value = ip.trim();
  const v4 = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (value.includes(":")) return `${value.split(":").filter(Boolean).slice(0, 3).join(":")}::`;
  return "";
}

export type SessionState = "ativa" | "inativa" | "encerrada";

const ACTIVE_MS = 15 * 60_000;
const STALE_MS = 24 * 3_600_000;

/** Ativa: visto nos ultimos 15 min. Inativa: sem atividade (mais de 24 h ou so aberta ha algum tempo). Encerrada: derrubada. */
export function sessionState(record: Pick<SessionRecord, "lastSeenAt" | "revokedAt">, now: number): SessionState {
  if (record.revokedAt) return "encerrada";
  return now - record.lastSeenAt <= ACTIVE_MS ? "ativa" : now - record.lastSeenAt > STALE_MS ? "inativa" : "ativa";
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias". */
export function ago(timestamp: number, now: number): string {
  const minutes = Math.max(Math.floor((now - timestamp) / 60_000), 0);
  if (minutes < 2) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} dia${days === 1 ? "" : "s"}`;
}
