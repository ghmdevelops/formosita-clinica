"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { useReauth } from "@/components/reauth-dialog";
import { Field, MoneyInput, SubmitButton } from "@/components/shared";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMembers } from "@/hooks/use-clinic";
import { useSecondFactor } from "@/hooks/use-second-factor";
import { saveSecuritySettings } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { approvalLimitFor, approvalMode, type ApprovalMode } from "@/lib/approvals";
import { IDLE_OPTIONS, idleLabel, idleLimitMinutes } from "@/lib/idle";

/**
 * Seguranca do acesso: aprovacao em dupla acima de um valor, encerramento por inatividade e verificacao em duas etapas
 * obrigatoria para a gestao. So o administrador muda (as regras do banco impoem); mudar pede a senha de novo, fica na
 * auditoria e os outros administradores recebem um aviso.
 */
export function SecuritySettings() {
  const session = useSession();
  const { clinic } = session;
  const { adminIds } = useMembers();
  const factor = useSecondFactor();
  const { ask: confirmIdentity, dialog } = useReauth("Mudar a segurança do acesso vale para toda a equipe. Por segurança, digite sua senha para continuar.");
  const editable = session.canRelease;
  const [mode, setMode] = useState<ApprovalMode>(approvalMode(clinic.approvalLimit));
  const [amount, setAmount] = useState(clinic.approvalLimit && clinic.approvalLimit > 1 ? clinic.approvalLimit : 0);
  const limit = approvalLimitFor(mode, amount);
  const [idle, setIdle] = useState(idleLimitMinutes(clinic.idleMinutes));
  const [require2fa, setRequire2fa] = useState(clinic.require2fa === true);
  const [pending, setPending] = useState(false);

  const before = { approvalLimit: clinic.approvalLimit, idleMinutes: clinic.idleMinutes, require2fa: clinic.require2fa };
  const changed = (clinic.approvalLimit ?? 0) !== limit || idleLimitMinutes(clinic.idleMinutes) !== idle || (clinic.require2fa === true) !== require2fa;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!changed) return;
    if (mode === "value" && limit < 2) return void toast.error("Informe a partir de que valor o administrador precisa aprovar.");
    if (!(await confirmIdentity())) return;
    setPending(true);
    try {
      await saveSecuritySettings(session, before, { approvalLimit: limit, idleMinutes: idle, require2fa }, adminIds.filter((id) => id !== session.uid));
      toast.success("Segurança atualizada. Os outros administradores foram avisados.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <form onSubmit={submit}>
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5" /> Segurança do acesso
            </CardTitle>
            <CardDescription>Protege o dinheiro e as contas da equipe. {editable ? "Mudanças pedem a sua senha e avisam os outros administradores." : "Só o administrador altera."}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Field label="Aprovação do administrador" hint="Estorno, pagamento de despesa ou conta e sangria feitos por gerente ou recepção precisam do ok do administrador.">
              {(id) => (
                <Select value={mode} onValueChange={(value) => setMode(value as ApprovalMode)} disabled={!editable}>
                  <SelectTrigger id={id} className="w-full sm:w-72">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Desligada</SelectItem>
                    <SelectItem value="value">A partir de um valor</SelectItem>
                    <SelectItem value="always">Sempre (qualquer valor)</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
            {mode === "value" && (
              <Field label="A partir de" hint="Operações deste valor para cima pedem o ok do administrador; abaixo dele, seguem normalmente.">
                {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} disabled={!editable} />}
              </Field>
            )}
            <p className="-mt-3 text-xs text-muted-foreground">
              Só o administrador aprova ou recusa. O pedido chega em{" "}
              <Link href="/aprovacoes" className="underline underline-offset-4">
                Aprovações
              </Link>
              ; quem pediu recebe o ok (com o adendo, se houver) ou o motivo da recusa. O administrador não precisa pedir.
            </p>

            <Field label="Encerrar a sessão após ficar sem usar" hint="Evita o computador aberto sozinho. A pessoa recebe um aviso de 1 minuto antes e pode continuar.">
              {(id) => (
                <Select value={String(idle)} onValueChange={(value) => setIdle(Number(value))} disabled={!editable}>
                  <SelectTrigger id={id} className="w-full sm:w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {IDLE_OPTIONS.map((minutes) => (
                      <SelectItem key={minutes} value={String(minutes)}>
                        {idleLabel(minutes)}
                        {minutes === 30 ? " (padrão)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>

            <div className="grid gap-2 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    Exigir verificação em duas etapas da gestão
                    <Hint>
                      Administradores e gerentes só usam o sistema depois de digitar o código do aplicativo autenticador (Google Authenticator, Microsoft Authenticator...). Mesmo com a senha roubada, ninguém
                      entra na gestão. As regras do banco também conferem.
                    </Hint>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {factor.signedIn
                      ? "Você entrou com a verificação em duas etapas."
                      : factor.enrolled
                        ? "Você já cadastrou a verificação, mas esta sessão entrou só com a senha: saia e entre de novo para ligar."
                        : "Antes de ligar, ative a sua verificação em Meu perfil."}{" "}
                    <Link href="/perfil" className="underline underline-offset-4">
                      Meu perfil
                    </Link>
                  </p>
                </div>
                <Switch checked={require2fa} onCheckedChange={setRequire2fa} disabled={!editable || (!require2fa && !factor.signedIn)} aria-label="Exigir verificação em duas etapas da gestão" />
              </div>
              {require2fa && !clinic.require2fa && (
                <p className="text-xs text-warning">Ao salvar, administradores e gerentes que ainda não cadastraram a verificação serão obrigados a cadastrar no próximo acesso.</p>
              )}
            </div>
          </CardContent>
          {editable && (
            <CardFooter className="justify-end">
              <SubmitButton pending={pending}>Salvar segurança</SubmitButton>
            </CardFooter>
          )}
        </Card>
      </form>
      {dialog}
    </>
  );
}
