"use client";

import { LockKeyhole } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { useReauth } from "@/components/reauth-dialog";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useMembers } from "@/hooks/use-clinic";
import { savePermissions } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { AREA_GROUPS, AREAS, CONFIGURABLE_ROLES, describePermissionChange, isImplied, normalizePermissions, ROLE_NAME, type AreaKey, type ConfigurableRole, type Permissions } from "@/lib/permissions";

/**
 * Permissoes por funcao (so o administrador): cada funcao comeca so com o basico e o administrador liga o que ela pode acessar.
 * Vale para todos com a mesma funcao. "Gestao" libera os controles de gestao (aprovar compras, estornar, ajustar estoque...) e e
 * pre-requisito das areas de gestao (Financeiro, Contas, Salarios, Procedimentos...).
 */
export function PermissionsSettings() {
  const session = useSession();
  const { adminIds } = useMembers();
  const { ask: confirmIdentity, dialog } = useReauth("Mudar as permissões vale para toda a equipe. Por segurança, digite sua senha para continuar.");
  const saved = normalizePermissions(session.permissions ?? {});
  const [draft, setDraft] = useState<Permissions>(saved);
  const [pending, setPending] = useState(false);
  const next = normalizePermissions(draft);
  const changes = describePermissionChange(saved, next);

  const on = (role: ConfigurableRole, key: AreaKey | "gestao") => draft[role]?.[key] === true;
  const toggle = (role: ConfigurableRole, key: AreaKey | "gestao", value: boolean) =>
    setDraft((prev) => {
      const current = { ...(prev[role] ?? {}), [key]: value };
      // Desligar a Gestao desliga as areas que dependem dela.
      if (key === "gestao" && !value) for (const area of AREAS) if (area.management) delete current[area.key];
      return { ...prev, [role]: current };
    });

  async function save() {
    if (!(await confirmIdentity())) return;
    setPending(true);
    try {
      await savePermissions(session, session.permissions, draft, adminIds.filter((id) => id !== session.uid));
      toast.success("Permissões salvas. Valem na hora para quem está com o sistema aberto.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Card className="max-w-4xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LockKeyhole className="size-5" /> Permissões por função
          </CardTitle>
          <CardDescription>
            Cada função começa só com o básico: Início, Agenda, Extrato, Avisos, Pendências e Meu perfil (o apoio tem Início, Avisos, Pendências, Compras e Meu perfil). Ligue o que cada função pode acessar; vale para todas as pessoas daquela
            função. O administrador sempre acessa tudo.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-3 font-medium">Área</th>
                {CONFIGURABLE_ROLES.map((role) => (
                  <th key={role} className="w-24 px-2 py-2 text-center font-medium">
                    {ROLE_NAME[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b bg-muted/40">
                <td className="py-2 pr-3">
                  <p className="font-medium">Gestão</p>
                  <p className="text-xs text-muted-foreground">Controles de gestão: aprovar compras, estornar, ajustar estoque, mexer em preço e reabrir atendimento. Necessária para as áreas de “Gestão” abaixo.</p>
                </td>
                {CONFIGURABLE_ROLES.map((role) => (
                  <td key={role} className="px-2 py-2 text-center">
                    {role === "apoio" ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <Switch aria-label={`Gestão para ${ROLE_NAME[role]}`} checked={on(role, "gestao")} onCheckedChange={(value) => toggle(role, "gestao", value)} />
                    )}
                  </td>
                ))}
              </tr>
              {AREA_GROUPS.map((group) => (
                <GroupRows key={group} group={group} draft={draft} on={on} toggle={toggle} />
              ))}
            </tbody>
          </table>
        </CardContent>
        <CardFooter className="flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{changes.length ? `${changes.length} função(ões) com mudança não salva.` : "Nada para salvar."}</p>
          <Button type="button" disabled={pending || changes.length === 0} onClick={save}>
            {pending && <Spinner />} Salvar permissões
          </Button>
        </CardFooter>
      </Card>
      {dialog}
    </>
  );
}

function GroupRows({
  group,
  draft,
  on,
  toggle,
}: {
  group: string;
  draft: Permissions;
  on: (role: ConfigurableRole, key: AreaKey | "gestao") => boolean;
  toggle: (role: ConfigurableRole, key: AreaKey | "gestao", value: boolean) => void;
}) {
  return (
    <>
      <tr>
        <td colSpan={CONFIGURABLE_ROLES.length + 1} className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {group}
        </td>
      </tr>
      {AREAS.filter((area) => area.group === group).map((area) => (
        <tr key={area.key} className="border-b last:border-0">
          <td className="py-2 pr-3">
            <p className="font-medium">{area.label}</p>
            <p className="text-xs text-muted-foreground">{area.help}</p>
          </td>
          {CONFIGURABLE_ROLES.map((role) => {
            // Ja vem ligado: Compras e o basico do apoio; Pedidos de aprovacao acompanha Pagamentos e a Gestao.
            const implied = isImplied(draft, role, area.key);
            const forced = (role === "apoio" && area.key === "compras") || implied;
            const unavailable = (role === "apoio" && !area.support) || (!!area.management && !on(role, "gestao"));
            return (
              <td key={role} className="px-2 py-2 text-center">
                {role === "apoio" && !area.support ? (
                  <span className="text-xs text-muted-foreground">—</span>
                ) : (
                  <Switch
                    aria-label={`${area.label} para ${ROLE_NAME[role]}`}
                    title={unavailable ? "Ligue a Gestão desta função primeiro" : implied ? "Já vem junto com Pagamentos ou com a Gestão" : forced ? "Compras é o básico do apoio" : undefined}
                    checked={forced || on(role, area.key)}
                    disabled={forced || unavailable}
                    onCheckedChange={(value) => toggle(role, area.key, value)}
                  />
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
