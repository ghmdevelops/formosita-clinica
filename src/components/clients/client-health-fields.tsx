"use client";

import { HeartPulse } from "lucide-react";
import { Hint } from "@/components/hint";
import { Field } from "@/components/shared";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { PREGNANCY_LABEL, type HealthValues } from "@/lib/client-record";
import type { ClientHealth } from "@/lib/types";

/** Anamnese: alergias, medicamentos, condicoes e cuidados. Dado sensivel (LGPD): so abre para quem o administrador liberou. */
export function ClientHealthFields({ value, onChange, record }: { value: HealthValues; onChange: (next: HealthValues) => void; record?: ClientHealth | null }) {
  const set = (patch: Partial<HealthValues>) => onChange({ ...value, ...patch });
  const area = (key: keyof HealthValues, label: string, hint: string, rows = 2) => (
    <Field label={label} hint={hint}>
      {(id) => <Textarea id={id} rows={rows} maxLength={key === "previousProcedures" ? 800 : key === "notes" ? 1000 : 600} value={value[key]} onChange={(event) => set({ [key]: event.target.value })} />}
    </Field>
  );
  return (
    <div className="grid gap-4">
      <p className="flex items-start gap-2 text-sm font-medium">
        <HeartPulse className="mt-0.5 size-4 shrink-0" />
        <span>
          Saúde e cuidados
          <Hint>
            Dado sensível pela LGPD: só aparece para quem o administrador liberou (Configurações → Permissões por função). A atualização fica registrada (quem e quando); o conteúdo não vai para a auditoria.
          </Hint>
        </span>
      </p>
      {area("allergies", "Alergias", "Medicamentos, látex, cosméticos, alimentos... Aparece como aviso no atendimento.")}
      {area("medications", "Medicamentos em uso", "Inclui anticoagulantes, isotretinoína, anticoncepcional...")}
      {area("conditions", "Doenças e condições", "Diabetes, hipertensão, herpes, queloide, doenças autoimunes, marca-passo...")}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Gestação ou amamentação">
          {(id) => (
            <Select value={value.pregnancy} onValueChange={(pregnancy) => set({ pregnancy: pregnancy as HealthValues["pregnancy"] })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Não informado" />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PREGNANCY_LABEL) as (keyof typeof PREGNANCY_LABEL)[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {PREGNANCY_LABEL[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Tipo de pele / fototipo" hint="Ex.: fototipo III, pele oleosa.">
          {(id) => <Input id={id} maxLength={80} value={value.skinType} onChange={(event) => set({ skinType: event.target.value })} />}
        </Field>
      </div>
      {area("previousProcedures", "Procedimentos e cirurgias anteriores", "Inclui intercorrências e reações que já teve.", 3)}
      {area("habits", "Hábitos", "Fuma, exposição ao sol, uso de protetor, hidratação...")}
      {area("notes", "Observações clínicas", "Qualquer outra informação importante para o atendimento.", 3)}
      {record?.updatedAt ? (
        <p className="text-xs text-muted-foreground">
          Última atualização: {formatDateTime(record.updatedAt)} por {record.updatedByName}.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Ainda não preenchido.</p>
      )}
    </div>
  );
}
