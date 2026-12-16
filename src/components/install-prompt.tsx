"use client";

import { Download, EllipsisVertical, Share, SquarePlus, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { useCookieConsent } from "@/components/cookie-consent";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { INSTALL_LATER_KEY, storePreference } from "@/lib/cookie-consent";
import { alreadyInstalled, canPromptInstall, installDevice, justInstalled, promptInstall, runningInstalled, subscribeInstall, type InstallDevice } from "@/lib/pwa-install";

/** Depois de "Agora não", o convite so volta depois destes dias (com os cookies de preferencias; sem eles, na proxima visita). */
const LATER_DAYS = 30;

function dismissedRecently(): boolean {
  try {
    if (window.sessionStorage.getItem(INSTALL_LATER_KEY)) return true;
    const at = Number(window.localStorage.getItem(INSTALL_LATER_KEY) ?? 0);
    return at > 0 && Date.now() - at < LATER_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    // Vale para esta visita mesmo sem os cookies de preferencias (some ao fechar a aba).
    window.sessionStorage.setItem(INSTALL_LATER_KEY, "1");
  } catch {
    // Armazenamento bloqueado: o convite volta na proxima tela.
  }
  storePreference(INSTALL_LATER_KEY, String(Date.now()));
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Espera o navegador oferecer a instalacao em um toque, no maximo por `ms`. */
function installOffer(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const stop = subscribeInstall(() => {
      if (!canPromptInstall()) return;
      stop();
      resolve();
    });
    setTimeout(() => {
      stop();
      resolve();
    }, ms);
  });
}

/**
 * Confere, ao abrir o site, se vale convidar a pessoa a instalar: so no celular ou tablet, fora do aplicativo ja instalado, sem o app
 * ja instalado neste aparelho (o Chrome do Android informa) e se ela nao dispensou o convite ha pouco. Devolve o aparelho, ou `null`.
 */
async function inviteFor(): Promise<InstallDevice | null> {
  // Um instante depois de a tela abrir: o convite nao disputa com o carregamento da pagina.
  await sleep(1200);
  if (runningInstalled() || dismissedRecently()) return null;
  const device = installDevice();
  if (!device.touch || (await alreadyInstalled())) return null;
  // Android: o botao "Instalar" de um toque chega um pouco depois de a pagina abrir; vale esperar antes de mostrar o passo a passo.
  if (device.os === "android" && !device.embedded && !canPromptInstall()) await installOffer(3000);
  return device;
}

function Step({ number, children }: { number: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">{number}</span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

const inlineIcon = "mx-0.5 inline size-4 align-text-bottom";

/**
 * Convite para instalar o aplicativo, no celular. Aparece sozinho para quem abre o site pelo navegador e ainda nao tem o app:
 *  - Android (Chrome, Edge, Samsung): botao "Instalar", que abre o instalador do proprio navegador;
 *  - iPhone e iPad: o passo a passo de "Adicionar à Tela de Início" (o iOS nao deixa um site abrir o instalador);
 *  - navegador de dentro de outro aplicativo (Instagram, Facebook...): avisa que e preciso abrir no navegador do celular.
 * Espera a escolha dos cookies (um aviso de cada vez) e fica acima das barras fixas do celular.
 */
export function InstallPrompt() {
  const consent = useCookieConsent();
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const installed = useSyncExternalStore(subscribeInstall, justInstalled, () => false);
  const [device, setDevice] = useState<InstallDevice | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void inviteFor().then((value) => active && setDevice(value));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (installed) toast.success(`Aplicativo instalado. Procure o ícone da ${BRAND.short} na tela inicial.`);
  }, [installed]);

  if (!device || closed || installed || consent === "unknown" || consent === null) return null;
  const mode = device.embedded ? "embedded" : canPrompt ? "prompt" : device.os === "ios" ? "ios" : device.os === "android" ? "menu" : null;
  if (!mode) return null;

  function dismiss() {
    rememberDismissal();
    setClosed(true);
  }

  async function install() {
    setBusy(true);
    const result = await promptInstall();
    setBusy(false);
    // Recusou no instalador do navegador: nao insiste. Aceitou: o aviso some quando o navegador confirma a instalacao.
    if (result !== "aceito") dismiss();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copiado. Cole no navegador do celular.");
    } catch {
      toast.error("Não foi possível copiar. Copie o endereço da página manualmente.");
    }
  }

  return (
    <aside aria-label="Instalar o aplicativo" className="fm-floating-notice pointer-events-none fixed inset-x-0 z-40 px-3 pb-3 print:hidden">
      <div className="pointer-events-auto mx-auto grid max-w-md animate-in gap-3 rounded-2xl border bg-background p-4 shadow-2xl ring-1 ring-foreground/5 duration-300 fade-in-0 slide-in-from-bottom-4">
        <div className="flex items-start gap-3">
          <BrandMark className="size-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-heading font-semibold">Instale o app da {BRAND.short}</p>
            <p className="text-sm text-muted-foreground">Abre direto da tela inicial, em tela cheia e mais rápido. É gratuito e não precisa de loja de aplicativos.</p>
          </div>
          <Button size="icon-sm" variant="ghost" className="-mt-1 -mr-1 shrink-0" aria-label="Fechar o convite para instalar" onClick={dismiss}>
            <X />
          </Button>
        </div>

        {mode === "prompt" && (
          <div className="flex gap-2">
            <Button className="h-10 flex-1" disabled={busy} onClick={() => void install()}>
              <Download /> Instalar
            </Button>
            <Button variant="ghost" className="h-10" onClick={dismiss}>
              Agora não
            </Button>
          </div>
        )}

        {mode === "ios" && (
          <ol className="grid gap-2 text-sm">
            <Step number={1}>
              Toque em <Share className={inlineIcon} aria-hidden /> <strong className="font-medium">Compartilhar</strong>, na barra do navegador (se não aparecer, toque antes em “…”).
            </Step>
            <Step number={2}>
              Role a lista e escolha <SquarePlus className={inlineIcon} aria-hidden /> <strong className="font-medium">Adicionar à Tela de Início</strong>.
            </Step>
            <Step number={3}>
              Confirme em <strong className="font-medium">Adicionar</strong>.
            </Step>
          </ol>
        )}

        {mode === "menu" && (
          <ol className="grid gap-2 text-sm">
            <Step number={1}>
              Toque no menu <EllipsisVertical className={inlineIcon} aria-hidden /> do navegador.
            </Step>
            <Step number={2}>
              Escolha <strong className="font-medium">Instalar aplicativo</strong> ou <strong className="font-medium">Adicionar à tela inicial</strong>.
            </Step>
          </ol>
        )}

        {mode === "embedded" && (
          <p className="text-sm">
            Você abriu o site por dentro de outro aplicativo. Para instalar, abra esta página no navegador do celular: toque em “…” ou <EllipsisVertical className={inlineIcon} aria-hidden /> e escolha{" "}
            <strong className="font-medium">Abrir no navegador</strong>.
          </p>
        )}

        {mode !== "prompt" && (
          <div className="flex justify-end gap-2">
            {mode === "embedded" && (
              <Button variant="outline" className="h-9" onClick={() => void copyLink()}>
                Copiar o link
              </Button>
            )}
            <Button variant="ghost" className="h-9" onClick={dismiss}>
              Agora não
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
