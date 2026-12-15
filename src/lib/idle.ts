/** Bloqueio por inatividade: quando a sessao deve avisar e encerrar. Funcoes puras; o componente cuida dos eventos e do relogio. */

export const IDLE_DEFAULT_MINUTES = 30;
/** Antes de encerrar, o sistema avisa por este tempo e deixa a pessoa continuar. */
export const IDLE_WARNING_SECONDS = 60;
/** Opcoes do administrador (0 = nunca encerrar). */
export const IDLE_OPTIONS = [5, 10, 15, 30, 60, 120, 0] as const;

/** Configurado na clinica: ausente vale o padrao; 0 desliga. */
export function idleLimitMinutes(setting: number | undefined): number {
  return typeof setting === "number" && setting >= 0 ? setting : IDLE_DEFAULT_MINUTES;
}

export type IdleState = { status: "ativo" } | { status: "aviso"; secondsLeft: number } | { status: "expirado" };

export function idleState(now: number, lastActivity: number, limitMinutes: number, warningSeconds = IDLE_WARNING_SECONDS): IdleState {
  if (limitMinutes <= 0) return { status: "ativo" };
  const limit = limitMinutes * 60_000;
  const idle = Math.max(0, now - lastActivity);
  if (idle >= limit) return { status: "expirado" };
  // Limites curtos nunca avisam por mais da metade do tempo.
  const warning = Math.min(warningSeconds * 1000, limit / 2);
  return idle >= limit - warning ? { status: "aviso", secondsLeft: Math.ceil((limit - idle) / 1000) } : { status: "ativo" };
}

export function idleLabel(minutes: number): string {
  if (minutes === 0) return "Nunca";
  if (minutes < 60) return `${minutes} minutos`;
  return minutes === 60 ? "1 hora" : `${minutes / 60} horas`;
}
