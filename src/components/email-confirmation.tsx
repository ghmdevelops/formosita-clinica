"use client";

import { signOut, type User } from "firebase/auth";
import { LogOut, MailCheck, MailWarning, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { BrandLoader } from "@/components/brand-loader";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { confirmationInFlight, lastConfirmationSentAt, needsEmailConfirmation, refreshEmailConfirmation, RESEND_SECONDS, sendConfirmationEmail } from "@/lib/email-confirmation";
import { errorMessage, firebase } from "@/lib/firebase";

/**
 * Envio e conferencia do link de confirmacao para uma conta. `user.reload()` muda o proprio objeto do usuario (o React nao percebe
 * sozinho), entao `onConfirmed` avisa quem usa. Enquanto a tela esta aberta, confere sozinho: a cada 5 segundos e quando a pessoa volta
 * para a aba (depois de abrir o link no e-mail, a tela libera sem ela tocar em nada).
 */
function useConfirmation(user: User, onConfirmed: () => void) {
  const [sentAt, setSentAt] = useState(() => lastConfirmationSentAt(user.uid));
  const [busy, setBusy] = useState<"send" | "check" | null>(null);
  // A primeira conferencia ja terminou? Antes disso nada aparece: quem confirmou em outro aparelho nao ve o aviso piscar.
  const [ready, setReady] = useState(false);
  const now = useNow(1000);
  const wait = Math.max(0, Math.ceil((sentAt + RESEND_SECONDS * 1000 - now) / 1000));

  useEffect(() => {
    let active = true;
    // Primeira olhada: espera o envio que a tela de entrar acabou de disparar (se houver) e pergunta ao Firebase se ja foi confirmado.
    void Promise.allSettled([confirmationInFlight(user.uid), refreshEmailConfirmation(user)]).then(([, first]) => {
      if (!active) return;
      if (first.status === "fulfilled" && first.value) return onConfirmed();
      setSentAt(lastConfirmationSentAt(user.uid));
      setReady(true);
    });
    const again = () => {
      if (document.visibilityState !== "visible") return;
      refreshEmailConfirmation(user).then(
        (confirmed) => confirmed && active && onConfirmed(),
        () => undefined,
      );
    };
    const timer = setInterval(again, 5000);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
    // `onConfirmed` so muda o estado de quem chamou; refazer o efeito a cada render reiniciaria o relogio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function send() {
    setBusy("send");
    try {
      const result = await sendConfirmationEmail(user);
      setSentAt(lastConfirmationSentAt(user.uid));
      if (result === "enviado") toast.success(`Link enviado para ${user.email}. Veja também a caixa de spam.`);
      else if (result === "limite") toast.info("Muitos envios em pouco tempo. Use o link que já está no seu e-mail ou tente de novo em alguns minutos.");
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
    setBusy(null);
  }

  async function check() {
    setBusy("check");
    try {
      if (await refreshEmailConfirmation(user)) onConfirmed();
      else toast.info("Ainda não consta como confirmado. Abra o link do e-mail e tente de novo.");
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
    setBusy(null);
  }

  return { ready, sent: sentAt > 0, wait, busy, send, check };
}

function ConfirmEmailScreen({ user, onConfirmed }: { user: User; onConfirmed: () => void }) {
  const { ready, sent, wait, busy, send, check } = useConfirmation(user, onConfirmed);
  if (!ready) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <BrandLoader />
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 p-6">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MailCheck className="size-6" />
      </span>
      <div className="grid gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Confirme seu e-mail</h1>
        <p className="text-sm text-muted-foreground">
          {sent ? "Enviamos um link de confirmação para " : "Falta confirmar o e-mail "}
          <strong className="font-medium break-all text-foreground">{user.email}</strong>
          {sent ? ". Abra o e-mail e toque no link para liberar o seu acesso." : ". Toque em “Enviar link” e abra o link que chegar no seu e-mail para liberar o acesso."}
        </p>
        <p className="text-sm text-muted-foreground">Não achou? Veja a caixa de spam ou lixo eletrônico. Esta tela libera sozinha assim que o e-mail for confirmado.</p>
      </div>
      <div className="grid gap-2">
        <Button className="h-11 text-base" disabled={busy !== null} onClick={() => void check()}>
          {busy === "check" && <Spinner />} Já confirmei
        </Button>
        <Button variant="outline" className="h-11" disabled={busy !== null || wait > 0} onClick={() => void send()}>
          {busy === "send" && <Spinner />}
          {wait > 0 ? `Reenviar link em ${wait}s` : sent ? "Reenviar link" : "Enviar link"}
        </Button>
        <Button variant="ghost" onClick={() => void signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">E-mail errado? Saia e crie a conta de novo com o e-mail certo, ou fale com a clínica.</p>
    </div>
  );
}

/**
 * Porteiro da confirmacao de e-mail: quem criou a conta com e-mail e senha so passa depois de abrir o link enviado. `strict` desligado
 * deixa passar (uso: equipe que ja usava o sistema antes desta regra, que ve so o aviso `ConfirmEmailBanner`).
 */
export function EmailConfirmationGate({ children, strict = true }: { children: React.ReactNode; strict?: boolean }) {
  const { user } = useAuth();
  // Guarda a conta confirmada nesta sessao: forca a tela a olhar de novo depois do `reload()` e nao vale para outra conta.
  const [confirmedUid, setConfirmedUid] = useState<string | null>(null);
  if (!strict || !user || !needsEmailConfirmation(user) || confirmedUid === user.uid) return <>{children}</>;
  return <ConfirmEmailScreen key={user.uid} user={user} onConfirmed={() => setConfirmedUid(user.uid)} />;
}

const DISMISS_KEY = "fmrt-confirm-later";

function Banner({ user, onDone }: { user: User; onDone: () => void }) {
  const { ready, sent, wait, busy, send, check } = useConfirmation(user, onDone);
  if (!ready) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-warning/40 bg-warning/15 px-3 py-2 text-sm sm:px-4">
      <MailWarning className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 basis-52 break-words">
        {sent ? "Link enviado para " : "Confirme o seu e-mail "}
        <strong className="font-medium">{user.email}</strong>
        {sent ? ". Abra o link e toque em “Já confirmei”." : ": é ele que recupera a sua senha."}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {sent && (
          <Button size="sm" disabled={busy !== null} onClick={() => void check()}>
            {busy === "check" && <Spinner />} Já confirmei
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={busy !== null || wait > 0} onClick={() => void send()}>
          {busy === "send" && <Spinner />}
          {wait > 0 ? `Reenviar em ${wait}s` : sent ? "Reenviar" : "Enviar link"}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Agora não"
          onClick={() => {
            try {
              window.sessionStorage.setItem(DISMISS_KEY, user.uid);
            } catch {
              // Armazenamento bloqueado: o aviso volta na proxima tela.
            }
            onDone();
          }}
        >
          <X />
        </Button>
      </div>
    </div>
  );
}

/** Aviso (sem bloquear) para quem ja usava o sistema e ainda nao confirmou o e-mail. "Agora nao" esconde ate a proxima vez que abrir. */
export function ConfirmEmailBanner() {
  const { user } = useAuth();
  const [doneUid, setDoneUid] = useState<string | null>(() => {
    try {
      return typeof window === "undefined" ? null : window.sessionStorage.getItem(DISMISS_KEY);
    } catch {
      return null;
    }
  });
  if (!user || !needsEmailConfirmation(user) || doneUid === user.uid) return null;
  return <Banner key={user.uid} user={user} onDone={() => setDoneUid(user.uid)} />;
}
