/**
 * Instalacao do aplicativo (PWA): o que o navegador oferece e em que aparelho a pessoa esta. Usado pelo botao "Instalar aplicativo" e
 * pelo convite que aparece sozinho no celular (components/install-prompt.tsx).
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// O navegador dispara `beforeinstallprompt` uma unica vez; guardamos o evento aqui para qualquer tela usar depois.
let deferred: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    emit();
  });
}

export function subscribeInstall(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

/** O navegador ja ofereceu a instalacao em um toque (Chrome, Edge, Samsung Internet)? */
export const canPromptInstall = (): boolean => deferred !== null;

/** Esta tela esta rodando como aplicativo instalado (sem a barra do navegador)? */
export function runningInstalled(): boolean {
  return window.matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Acabou de ser instalado nesta visita? */
export const justInstalled = (): boolean => installedNow;

/** Abre o instalador do navegador. "indisponivel": o navegador nao ofereceu (iPhone, Firefox...): a tela mostra o passo a passo. */
export async function promptInstall(): Promise<"aceito" | "recusado" | "indisponivel"> {
  if (!deferred) return "indisponivel";
  const event = deferred;
  await event.prompt();
  const { outcome } = await event.userChoice.catch(() => ({ outcome: "dismissed" as const }));
  deferred = null;
  emit();
  return outcome === "accepted" ? "aceito" : "recusado";
}

/**
 * O app ja esta instalado neste aparelho, mesmo abrindo o site pelo navegador? So o Chrome do Android responde (e precisa do
 * `related_applications` do manifesto); nos outros a resposta e "nao sei" (false).
 */
export async function alreadyInstalled(): Promise<boolean> {
  const related = (navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }).getInstalledRelatedApps;
  if (!related) return false;
  try {
    return (await related.call(navigator)).length > 0;
  } catch {
    return false;
  }
}

export type InstallDevice = {
  /** Sistema do aparelho. */
  os: "ios" | "android" | "outro";
  /** Navegador embutido de outro aplicativo (Instagram, Facebook, TikTok...): nao instala; precisa abrir no navegador do aparelho. */
  embedded: boolean;
  /** Celular ou tablet (tela de toque). */
  touch: boolean;
};

/** Em que aparelho e navegador a pessoa esta (pelo que o navegador informa). */
export function installDevice(): InstallDevice {
  const agent = navigator.userAgent;
  // O iPad moderno se apresenta como Mac; a tela de toque denuncia.
  const ios = /iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && navigator.maxTouchPoints > 1);
  const android = /android/i.test(agent);
  return {
    os: ios ? "ios" : android ? "android" : "outro",
    embedded: /FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|musical_ly|Snapchat|LinkedInApp|Pinterest|; wv\)/i.test(agent),
    touch: ios || android || window.matchMedia("(pointer: coarse)").matches,
  };
}
