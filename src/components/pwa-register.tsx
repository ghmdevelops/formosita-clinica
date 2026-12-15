"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/** De quanto em quanto tempo (ms) procura uma versao nova com o app aberto. */
const CHECK_EVERY = 30 * 60 * 1000;
const WARMED_KEY = "fm-sw-warmed";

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
 * Registra o service worker (public/sw.js) so em producao, para o cache nao atrapalhar o hot reload, e o mantem em dia: procura
 * versao nova sempre que o app volta para a tela e a cada 30 minutos. Quando uma versao nova assume, avisa com um botao para recarregar.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;
    // Na primeira instalacao ninguem controla a pagina ainda: a troca de "dono" nao e uma atualizacao e nao pede aviso.
    const hadController = !!container.controller;
    let announced = false;
    let registration: ServiceWorkerRegistration | undefined;

    const onControllerChange = () => {
      if (!hadController || announced) return;
      announced = true;
      toast("O aplicativo foi atualizado.", {
        description: "Toque em recarregar para usar a versão nova.",
        duration: 15_000,
        action: { label: "Recarregar", onClick: () => window.location.reload() },
      });
    };
    const check = () => void registration?.update().catch(() => undefined);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    container.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, CHECK_EVERY);
    container
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((value) => {
        registration = value;
      })
      .catch((error) => console.warn("Falha ao registrar o service worker", error));
    // Espera a tela terminar de carregar (e de pedir arquivos) antes de olhar o que foi baixado.
    const warm = setTimeout(() => void warmCache(container).catch(() => undefined), 2500);

    return () => {
      container.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
      clearTimeout(warm);
    };
  }, []);
  return null;
}
