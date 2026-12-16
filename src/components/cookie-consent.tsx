"use client";

import { Cookie } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  ACCEPT_ALL,
  CONSENT_MONTHS,
  COOKIE_GROUPS,
  onOpenCookiePreferences,
  openCookiePreferences,
  readConsent,
  REJECT_OPTIONAL,
  saveConsent,
  subscribeConsent,
  type CookieChoice,
  type CookieConsent,
} from "@/lib/cookie-consent";
import { cn } from "@/lib/utils";

/** No servidor (e na hidratacao) ainda nao se sabe a escolha: nada aparece, para o HTML ser o mesmo para todo mundo. */
const UNKNOWN = "unknown" as const;
const serverSnapshot = (): CookieConsent | null | typeof UNKNOWN => UNKNOWN;

/** A escolha de cookies deste aparelho: a guardada, `null` (ainda nao escolheu) ou "unknown" (antes de a tela ligar). */
export function useCookieConsent(): CookieConsent | null | typeof UNKNOWN {
  return useSyncExternalStore<CookieConsent | null | typeof UNKNOWN>(subscribeConsent, readConsent, serverSnapshot);
}

/** Janela "Preferências de cookies": cada categoria com o que guarda, por quanto tempo, e a chave para ligar ou desligar as opcionais. */
function PreferencesDialog({ consent, onClose }: { consent: CookieConsent | null; onClose: () => void }) {
  // As opcionais comecam desligadas (nada de caixa ja marcada); com escolha anterior, comecam como a pessoa deixou.
  const [draft, setDraft] = useState<CookieChoice>({ preferences: consent?.preferences === true });
  const finish = (choice: CookieChoice) => {
    saveConsent(choice);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Preferências de cookies</DialogTitle>
          <DialogDescription>
            Escolha o que este site pode guardar no seu aparelho. Você pode mudar quando quiser, e o site funciona igual sem os opcionais. Não usamos cookies de publicidade, de estatística nem de terceiros para rastrear você.{" "}
            <Link href="/privacidade#cookies" onClick={onClose}>
              Saiba mais
            </Link>
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {COOKIE_GROUPS.map((group) => {
            const category = group.id === "necessary" ? null : group.id;
            return (
              <section key={group.id} className="rounded-xl border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-medium">{group.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{group.summary}</p>
                  </div>
                  {category ? (
                    <Switch checked={draft[category]} onCheckedChange={(value) => setDraft((prev) => ({ ...prev, [category]: value }))} aria-label={`Permitir cookies de ${group.title.toLowerCase()}`} className="mt-0.5" />
                  ) : (
                    <span className="mt-0.5 shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Sempre ativos</span>
                  )}
                </div>
                <details className="mt-2 text-xs">
                  <summary className="w-fit cursor-pointer rounded text-primary underline-offset-4 hover:underline">Ver o que é guardado ({group.items.length})</summary>
                  <ul className="mt-2 grid gap-2">
                    {group.items.map((item) => (
                      <li key={item.name} className="grid gap-0.5">
                        <span className="font-mono text-[11px] break-all text-foreground">{item.name}</span>
                        <span className="text-muted-foreground">
                          {item.purpose} Duração: {item.duration.toLowerCase()}.
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            );
          })}
          {consent && (
            <p className="text-xs text-muted-foreground">
              Sua escolha atual foi feita em {new Date(consent.at).toLocaleDateString("pt-BR")} e vale por {CONSENT_MONTHS} meses. Depois disso perguntamos de novo.
            </p>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => finish(REJECT_OPTIONAL)}>
              Recusar opcionais
            </Button>
            <Button variant="outline" onClick={() => finish(ACCEPT_ALL)}>
              Aceitar todos
            </Button>
          </div>
          <Button onClick={() => finish(draft)}>Salvar minha escolha</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Aviso de cookies (LGPD, Guia de Cookies da ANPD). Aparece ate a pessoa escolher: "Aceitar todos" e "Recusar opcionais" tem o mesmo
 * destaque, nada opcional vem ligado e o site continua funcionando sem escolher (nao tranca a tela). "Personalizar" abre as categorias;
 * a mesma janela reabre a qualquer momento por "Preferências de cookies" (rodape, politica, telas de entrar, menu do usuario).
 */
export function CookieBanner() {
  const consent = useCookieConsent();
  const [preferences, setPreferences] = useState(false);
  useEffect(() => onOpenCookiePreferences(() => setPreferences(true)), []);
  if (consent === UNKNOWN) return null;

  return (
    <>
      {consent === null && !preferences && (
        <section aria-label="Aviso de cookies" className="fm-floating-notice pointer-events-none fixed inset-x-0 z-50 px-3 pb-3 sm:px-4 sm:pb-4 print:hidden">
          <div className="pointer-events-auto mx-auto grid max-w-3xl animate-in gap-3 rounded-2xl border bg-background p-4 shadow-2xl ring-1 ring-foreground/5 duration-300 fade-in-0 slide-in-from-bottom-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary sm:flex">
                <Cookie className="size-4.5" />
              </span>
              <div className="grid gap-1">
                <p className="font-heading font-semibold">Cookies e privacidade</p>
                <p className="text-sm text-muted-foreground">
                  Usamos cookies necessários para o site funcionar (login, segurança e agendamento). Com a sua permissão, usamos também os de preferências, para lembrar as suas escolhas neste aparelho. Não usamos cookies de
                  publicidade nem de rastreamento.{" "}
                  <Link href="/privacidade#cookies" className="underline underline-offset-4 hover:text-foreground">
                    Política de Privacidade
                  </Link>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <Button variant="ghost" className="col-span-2 sm:mr-auto" onClick={() => setPreferences(true)}>
                Personalizar
              </Button>
              <Button className="h-10" onClick={() => saveConsent(REJECT_OPTIONAL)}>
                Recusar opcionais
              </Button>
              <Button className="h-10" onClick={() => saveConsent(ACCEPT_ALL)}>
                Aceitar todos
              </Button>
            </div>
          </div>
        </section>
      )}
      {preferences && <PreferencesDialog consent={consent} onClose={() => setPreferences(false)} />}
    </>
  );
}

/** "Preferências de cookies": reabre a escolha de qualquer lugar do site. */
export function CookiePreferencesButton({ className, children = "Preferências de cookies" }: { className?: string; children?: React.ReactNode }) {
  return (
    <button type="button" className={cn("cursor-pointer underline-offset-4 hover:underline", className)} onClick={openCookiePreferences}>
      {children}
    </button>
  );
}
