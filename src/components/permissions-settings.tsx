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
import { AREA_BY_KEY, AREA_GROUPS, AREAS, CONFIGURABLE_ROLES, describePermissionChange, isImplied, normalizePermissions, ROLE_NAME, type AreaKey, type ConfigurableRole, type Permissions } from "@/lib/permissions";

/** As funcoes que aparecem na tabela. O apoio tem acesso fixo (Inicio, Avisos, Pendencias, Compras e Meu perfil): o banco nao deixa ele ler clientes, agenda nem dinheiro. */
const TABLE_ROLES = CONFIGURABLE_ROLES.filter((role) => role !== "apoio");

type ToggleKey = AreaKey | "gestao";

/** A marca esta ligada no rascunho? As areas do basico (Agenda, Extrato) valem ate serem desligadas. */
function isOn(draft: Permissions, role: ConfigurableRole, key: ToggleKey): boolean {
  if (key !== "gestao" && AREA_BY_KEY[key].basic) return draft[role]?.[key] !== false;
  return draft[role]?.[key] === true;
}

/**
 * Permissoes por funcao (so o administrador): cada funcao comeca com o basico e o administrador liga (ou desliga) o que ela pode acessar.
 * Vale para todos com a mesma funcao. "Gestao" libera os controles de gestao (aprovar compras, estornar, ajustar estoque...) e e o que o
 * banco exige para as areas de gestao (Financeiro, Contas, Salarios, Procedimentos...): ligar uma delas liga a Gestao junto.
 */
export function PermissionsSettings() {
  const session = useSession();
  const { adminIds } = useMembers();
  const { ask: confirmIdentity, dialog } = useReauth("Mudar as permissões vale para toda a equipe. Por segurança, digite sua senha para continuar.");
  const saved = normalizePermissions(session.permissions ?? {});
  const [draft, setDraft] = useState<Permissions>(saved);
  const [pending, setPending] = useState(false);
  const changes = describePermissionChange(saved, draft);

  function toggle(role: ConfigurableRole, key: ToggleKey, value: boolean) {
    const area = key === "gestao" ? null : AREA_BY_KEY[key];
    // Area de gestao: o banco so libera com a Gestao da funcao. Em vez de travar o botao, liga as duas e avisa.
    const turnsManagementOn = !!area?.management && value && !isOn(draft, role, "gestao");
    setDraft((prev) => {
      const current = { ...(prev[role] ?? {}) };
      if (area?.basic) {
        if (value) delete current[area.key];
        else current[area.key] = false;
      } else if (value) current[key] = true;
      else delete current[key];
      if (area?.management && value) current.gestao = true;
      // Desligar a Gestao desliga as areas que dependem dela.
      if (key === "gestao" && !value) for (const item of AREAS) if (item.management) delete current[item.key];
      return { ...prev, [role]: current };
    });
    if (turnsManagementOn && area) {
      toast.info(`Liguei também a Gestão para ${ROLE_NAME[role]}.`, {
        description: `É ela que libera “${area.label}” no banco. Com a Gestão, a função também aprova compras, estorna pagamentos e ajusta estoque e preços.`,
        duration: 9000,
      });
    }
  }

  async function save() {
    if (!(await confirmIdentity())) return;
    setPending(true);
    try {
      await savePermissions(session, session.permissions, draft, adminIds.filter((id) => id !== session.uid));
      toast.success("Permissões salvas. Valem na hora para quem está com o sistema aberto.");
    } catch (error) {
      toast.error(errorMessage(error), { duration: 12000 });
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
            Ligue ou desligue o que cada função pode acessar; vale para todas as pessoas daquela função. Agenda e Extrato já vêm ligados e você pode desligar. Início, Avisos, Pendências e Meu perfil ficam sempre. O administrador sempre
            acessa tudo.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="py-2 pr-3 font-medium">Área</th>
                  {TABLE_ROLES.map((role) => (
                    <th key={role} className="w-24 px-2 py-2 text-center font-medium">
                      {ROLE_NAME[role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b bg-muted/40">
                  <td className="py-2 pr-3 pl-2">
                    <p className="font-medium">Gestão</p>
                    <p className="text-xs text-muted-foreground">
                      Controles de gestão: aprovar compras, estornar, ajustar estoque, mexer em preço e reabrir atendimento. As áreas marcadas com “pede a Gestão” só valem com ela: ao ligar uma delas, a Gestão liga junto.
                    </p>
                  </td>
                  {TABLE_ROLES.map((role) => (
                    <td key={role} className="px-2 py-2 text-center">
                      <Switch aria-label={`Gestão para ${ROLE_NAME[role]}`} checked={isOn(draft, role, "gestao")} onCheckedChange={(value) => toggle(role, "gestao", value)} />
                    </td>
                  ))}
                </tr>
                {AREA_GROUPS.map((group) => (
                  <GroupRows key={group} group={group} draft={draft} toggle={toggle} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <strong className="font-medium text-foreground">Apoio</strong> (limpeza, serviços gerais) tem acesso fixo: Início, Avisos, Pendências, Compras e Meu perfil. Para liberar outras áreas a uma pessoa do apoio, mude a função dela em Equipe.{" "}
            <strong className="font-medium text-foreground">Equipe, Auditoria e Acessos</strong> são sempre só do administrador.
          </p>
        </CardContent>
        <CardFooter className="flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 text-xs text-muted-foreground">
            {changes.length === 0 ? (
              <p>Nada para salvar.</p>
            ) : (
              <>
                <p className="font-medium text-foreground">Mudanças ainda não salvas:</p>
                <ul className="mt-1 grid gap-0.5">
                  {changes.map((line) => (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {changes.length > 0 && (
              <Button type="button" variant="outline" disabled={pending} onClick={() => setDraft(saved)}>
                Desfazer
              </Button>
            )}
            <Button type="button" disabled={pending || changes.length === 0} onClick={save}>
              {pending && <Spinner />} Salvar permissões
            </Button>
          </div>
        </CardFooter>
      </Card>
      {dialog}
    </>
  );
}

function GroupRows({ group, draft, toggle }: { group: string; draft: Permissions; toggle: (role: ConfigurableRole, key: ToggleKey, value: boolean) => void }) {
  return (
    <>
      <tr>
        <td colSpan={TABLE_ROLES.length + 1} className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {group}
        </td>
      </tr>
      {AREAS.filter((area) => area.group === group).map((area) => (
        <tr key={area.key} className="border-b last:border-0">
          <td className="py-2 pr-3">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
              {area.label}
              {area.management && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">pede a Gestão</span>}
              {area.basic && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">básico</span>}
            </p>
            <p className="text-xs text-muted-foreground">{area.help}</p>
          </td>
          {TABLE_ROLES.map((role) => {
            // Pedidos de aprovacao acompanha Pagamentos e a Gestao: enquanto uma delas estiver ligada, nao ha o que escolher.
            const implied = isImplied(draft, role, area.key);
            return (
              <td key={role} className="px-2 py-2 text-center">
                <Switch
                  aria-label={`${area.label} para ${ROLE_NAME[role]}`}
                  title={implied ? "Já vem junto com Pagamentos ou com a Gestão" : undefined}
                  checked={implied || isOn(draft, role, area.key)}
                  disabled={implied}
                  onCheckedChange={(value) => toggle(role, area.key, value)}
                />
                {implied && <span className="mt-0.5 block text-[10px] leading-tight text-muted-foreground">já incluído</span>}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
