"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { BUILD, onUpdateCheckRequest, publishedBuild, recentlyReloadedTo, reloadTo, safeToReload, watchActivity } from "@/lib/app-update";

/** De quanto em quanto tempo (ms) confere, com o app aberto, se ha publicacao nova. */
const CHECK_EVERY = 10 * 60 * 1000;
const WARMED_KEY = "fm-sw-warmed";
const UPDATE_TOAST = "app-update";

/**
 * A primeira visita baixa tudo ANTES de o service worker assumir a pagina, e por isso nada fica guardado: a segunda abertura baixaria
 * tudo de novo. Aqui, quando o service worker assume, pedimos de novo os arquivos que a tela acabou de carregar (saem do cache do
 * navegador, sem gastar internet) para que ele os guarde. Uma vez por sessao; da terceira abertura em diante o app abre do aparelho.
 */
async function warmCache(container: ServiceWorkerContainer) {
  await container.ready;
  if (!container.controller) {
    await Promise.race([new Promise<void>((resolve) => container.addEventListener("controllerchange", () => resolve(), { once: true })), new Promise((resolve) => setTimeout(resolve, 5000))]);
  }
  if (!container.controller || sessionStorage.getItem(WARMED_KEY)) return;
  sessionStorage.setItem(WARMED_KEY, "1");
  const urls = performance
    .getEntriesByType("resource")
    .map((entry) => new URL(entry.name, location.href))
    .filter((url) => url.origin === location.origin && url.pathname.startsWith("/_next/static/"));
  await Promise.allSettled(urls.map((url) => fetch(url, { cache: "force-cache" })));
}

/**
 * Registra o service worker (public/sw.js) e mantem o app sempre na ultima publicacao, sem ninguem precisar limpar cache nem reinstalar:
 *  - confere a versao no ar (/version.json) ao abrir, sempre que o app volta para a tela, quando a internet volta e a cada 10 minutos;
 *  - o service worker novo tambem avisa quando assume (e recarrega por conta propria as telas de versoes antigas, de antes deste
 *    atualizador);
 *  - com versao nova, a tela recarrega sozinha na primeira hora boa: ao sair da tela (app em segundo plano), ao trocar de tela, ou parada
 *    ha alguns segundos. Com a pessoa digitando ou com uma janela aberta, espera ela terminar e oferece "Atualizar agora".
 * So em producao, para o cache nao atrapalhar o desenvolvimento.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const container = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    let registration: ServiceWorkerRegistration | undefined;
    /** Versao nova esperando a hora de recarregar, e a tela em que a pessoa estava quando ela foi descoberta. */
    let pending: { build: string; path: string } | null = null;
    let waiting: ReturnType<typeof setInterval> | undefined;
    let leaving = false;

    const apply = () => {
      if (!pending || leaving) return;
      leaving = true;
      clearInterval(waiting);
      reloadTo(pending.build);
    };

    /** Roda a cada segundo enquanto ha versao nova esperando: recarrega quando a pessoa troca de tela ou fica livre. */
    const tryApply = () => {
      if (!pending) return;
      if (window.location.pathname !== pending.path || safeToReload()) apply();
    };

    /** Ha versao nova no ar. `force`: tenta mesmo que esta aba ja tenha recarregado para ela ha pouco (o service worker acabou de trocar). */
    const update = (build: string, force = false) => {
      if (BUILD === "dev" || build === BUILD || pending?.build === build) return;
      if (!force && recentlyReloadedTo(build)) return;
      pending = { build, path: window.location.pathname };
      void registration?.update().catch(() => undefined);
      clearInterval(waiting);
      if (safeToReload()) {
        if (document.visibilityState === "hidden") return apply();
        toast("Atualizando para a versão nova…", { id: UPDATE_TOAST, duration: 3000 });
        setTimeout(apply, 900);
        return;
      }
      toast("Há uma versão nova do sistema.", {
        id: UPDATE_TOAST,
        description: "Ela entra sozinha assim que você terminar o que está fazendo.",
        duration: Infinity,
        action: { label: "Atualizar agora", onClick: apply },
      });
      waiting = setInterval(tryApply, 1000);
    };

    const check = (force = false) =>
      void publishedBuild().then((build) => {
        if (build) update(build, force);
      });
    const onVisibility = () => {
      if (document.visibilityState === "visible") check();
      else tryApply();
    };
    const onOnline = () => check();
    /**
     * O service worker novo assumiu e pergunta quem esta aberto: a tela responde (e por isso ele nao a recarrega a forca) e confere a
     * versao no ar. Vale tentar de novo mesmo depois de uma tentativa recente: as copias guardadas das telas acabaram de ser trocadas.
     */
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type !== "SW_ACTIVATED") return;
      event.ports[0]?.postMessage("ok");
      check(true);
    };

    // A versao desta tela fica visivel para o suporte (e para os testes): <html data-build="...">.
    document.documentElement.dataset.build = BUILD;
    const stopWatching = watchActivity();
    // "Procurar atualização" (Configuracoes): confere agora e troca de versao mesmo que ja tenha tentado ha pouco.
    const stopRequests = onUpdateCheckRequest(() => check(true));
    container?.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    const timer = setInterval(check, CHECK_EVERY);
    // Logo ao abrir: uma tela antiga (aba restaurada, copia guardada) troca de versao antes de a pessoa comecar a usar.
    const first = setTimeout(check, 1500);
    container
      ?.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((value) => {
        registration = value;
      })
      .catch((error) => console.warn("Falha ao registrar o service worker", error));
    // Espera a tela terminar de carregar (e de pedir arquivos) antes de olhar o que foi baixado.
    const warm = container ? setTimeout(() => void warmCache(container).catch(() => undefined), 2500) : undefined;

    return () => {
      stopWatching();
      stopRequests();
      container?.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      clearInterval(timer);
      clearInterval(waiting);
      clearTimeout(first);
      clearTimeout(warm);
    };
  }, []);
  return null;
}
