/**
 * Escolha de cookies do visitante (LGPD, seguindo o Guia Orientativo de Cookies da ANPD):
 *  - os necessarios funcionam sempre e nao pedem permissao (login, seguranca, funcionamento e o registro desta escolha);
 *  - os opcionais ficam DESLIGADOS ate a pessoa aceitar (nada de caixa ja marcada), recusar e tao facil quanto aceitar, o site funciona
 *    igual sem eles e a escolha pode ser mudada quando a pessoa quiser ("Preferências de cookies", no rodape e na politica).
 *
 * O site so tem uma categoria opcional, a de preferencias. NAO usa cookies de estatistica, de publicidade nem de terceiros para
 * rastrear. Se um dia entrar uma ferramenta dessas: crie a categoria aqui (com o que ela guarda), so a carregue com `hasConsent` e
 * mude `COOKIE_POLICY_VERSION`, que faz o aviso aparecer de novo para todo mundo (o consentimento tem de ser para algo especifico).
 *
 * A escolha fica num cookie proprio (`fm_cookies`: versao, data e o que foi aceito), por 6 meses.
 */
export const COOKIE_POLICY_VERSION = "2026-12";

/** Categorias opcionais (as que dependem de permissao). */
export type CookieCategory = "preferences";
export const OPTIONAL_CATEGORIES: CookieCategory[] = ["preferences"];

export type CookieChoice = Record<CookieCategory, boolean>;

export interface CookieConsent extends CookieChoice {
  /** Versao da politica de cookies sobre a qual a pessoa escolheu. */
  version: string;
  /** Quando a pessoa escolheu (ms). */
  at: number;
}

const COOKIE_NAME = "fm_cookies";
export const CONSENT_MONTHS = 6;
const MAX_AGE_SECONDS = CONSENT_MONTHS * 30 * 86_400;

export const ACCEPT_ALL: CookieChoice = { preferences: true };
export const REJECT_OPTIONAL: CookieChoice = { preferences: false };

/** Convite para instalar o aplicativo dispensado ("Agora não"): quando foi. */
export const INSTALL_LATER_KEY = "fmrt-install-later";

export interface StoredItem {
  /** Nome do cookie ou da chave guardada no aparelho. */
  name: string;
  purpose: string;
  duration: string;
}

export interface CookieGroup {
  id: "necessary" | CookieCategory;
  title: string;
  summary: string;
  items: StoredItem[];
}

const UNTIL_CLEARED = "Até você limpar os dados do navegador";

/** Tudo o que o site guarda no aparelho, por categoria. E a mesma lista da janela de preferencias e da Politica de Privacidade. */
export const COOKIE_GROUPS: CookieGroup[] = [
  {
    id: "necessary",
    title: "Necessários",
    summary: "Fazem o site funcionar: manter você conectado(a), proteger a sua conta, abrir o agendamento certo e guardar esta escolha. Não dependem de permissão e não são usados para publicidade.",
    items: [
      { name: "fm_cookies", purpose: "Guarda a sua escolha sobre cookies, para não perguntar de novo a cada visita.", duration: `${CONSENT_MONTHS} meses` },
      { name: "firebase:authUser…, firebaseLocalStorageDb", purpose: "Login (Google Firebase Authentication): mantém você conectado(a) depois de entrar.", duration: "Até você sair da conta" },
      { name: "firebase:host:…", purpose: "Conexão com o banco de dados, para os horários e as mensagens aparecerem em tempo real.", duration: UNTIL_CLEARED },
      { name: "formosita:clinic", purpose: "Lembra de qual clínica é o link de agendamento que você abriu.", duration: UNTIL_CLEARED },
      { name: "theme", purpose: "Tema claro ou escuro. Só é guardado se você trocar o tema no botão do site.", duration: UNTIL_CLEARED },
      { name: "fmrt-sid, fmrt-last-activity, fmrt-login-notice", purpose: "Segurança da conta: identifica este aparelho na lista de acessos, encerra a sessão por inatividade e explica por que ela foi encerrada.", duration: "Até você sair da conta" },
      { name: "fmrt-integrity-ok, fmrt-dup-ignored", purpose: "Equipe: itens que a pessoa marcou como já conferidos dentro do sistema.", duration: UNTIL_CLEARED },
      { name: "Cache do aplicativo (static, assets, pages, fm-meta)", purpose: "Guarda os arquivos do site no aparelho para abrir rápido e funcionar com a internet ruim. Não identifica você.", duration: "Trocado a cada atualização do site" },
      { name: "Dados da visita (sessionStorage)", purpose: "Controles técnicos da visita atual, como a troca de versão do site e o reenvio do link de confirmação de e-mail.", duration: "Até fechar a aba" },
    ],
  },
  {
    id: "preferences",
    title: "Preferências",
    summary: "Lembram as suas escolhas neste aparelho para a próxima visita ser mais prática. Sem eles o site funciona igual, só não lembra.",
    items: [
      { name: "formosita:remembered-email", purpose: "Lembra o seu e-mail na tela de entrar.", duration: UNTIL_CLEARED },
      { name: "fmrt-nav-open", purpose: "Lembra quais grupos do menu você deixou abertos ou fechados.", duration: UNTIL_CLEARED },
      { name: "formosita:portal-notices-seen", purpose: "Lembra quais avisos da clínica você já viu no seu painel.", duration: UNTIL_CLEARED },
      { name: INSTALL_LATER_KEY, purpose: "Lembra que você dispensou o convite para instalar o aplicativo, para não repetir a cada visita.", duration: "30 dias" },
    ],
  },
];

/** O que cada categoria opcional guarda neste aparelho: recusada, o que ja existia e apagado. */
const STORED_BY: Record<CookieCategory, string[]> = {
  preferences: ["formosita:remembered-email", "fmrt-nav-open", "formosita:portal-notices-seen", INSTALL_LATER_KEY],
};

const listeners = new Set<() => void>();
let cache: { raw: string; value: CookieConsent | null } | null = null;

function rawCookie(): string {
  if (typeof document === "undefined") return "";
  return (
    document.cookie
      .split("; ")
      .find((item) => item.startsWith(`${COOKIE_NAME}=`))
      ?.slice(COOKIE_NAME.length + 1) ?? ""
  );
}

/** Le o texto do cookie: a escolha guardada, ou `null` se nao ha escolha valida (sem cookie, cookie de outra versao ou ilegivel). */
export function parseConsent(raw: string): CookieConsent | null {
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<CookieConsent> | null;
    if (!parsed || parsed.version !== COOKIE_POLICY_VERSION || typeof parsed.at !== "number") return null;
    return { version: parsed.version, at: parsed.at, preferences: parsed.preferences === true };
  } catch {
    return null;
  }
}

/** A escolha guardada, ou `null` se a pessoa ainda nao escolheu (ou a politica de cookies mudou de versao). */
export function readConsent(): CookieConsent | null {
  const raw = rawCookie();
  if (cache?.raw !== raw) cache = { raw, value: parseConsent(raw) };
  return cache.value;
}

/** A categoria opcional foi aceita? Antes de a pessoa escolher, a resposta e nao. */
export function hasConsent(category: CookieCategory): boolean {
  return readConsent()?.[category] === true;
}

/** Guarda a escolha e apaga o que as categorias recusadas ja tinham guardado neste aparelho. */
export function saveConsent(choice: CookieChoice): void {
  const consent: CookieConsent = { version: COOKIE_POLICY_VERSION, at: Date.now(), preferences: choice.preferences === true };
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(consent))}; Max-Age=${MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
  for (const category of OPTIONAL_CATEGORIES) {
    if (consent[category]) continue;
    for (const key of STORED_BY[category]) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Armazenamento bloqueado: nao ha o que apagar.
      }
    }
  }
  listeners.forEach((listener) => listener());
}

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const OPEN_EVENT = "fm-cookie-preferences";

/** Abre as preferencias de cookies de qualquer lugar do site (rodape, politica, telas de entrar). */
export function openCookiePreferences(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenCookiePreferences(listener: () => void): () => void {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}

/**
 * Guarda uma preferencia neste aparelho so se a pessoa aceitou os cookies de preferencias. Sem a permissao (ou com `null`) nada e
 * guardado, e o que houver e apagado.
 */
export function storePreference(key: string, value: string | null): void {
  try {
    if (value === null || !hasConsent("preferences")) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Armazenamento bloqueado (modo privado): so nao lembramos.
  }
}
