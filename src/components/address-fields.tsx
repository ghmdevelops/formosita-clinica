"use client";

import { MapPin } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Hint } from "@/components/hint";
import { Field } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCep, lookupCep, STATES } from "@/lib/address";
import type { Address } from "@/lib/types";

export type AddressValues = Record<keyof Address, string>;

/** Endereco com busca automatica pelo CEP (servico publico ViaCEP). Opcional; so a clinica ve. */
export function AddressFields({ value, onChange }: { value: AddressValues; onChange: (patch: Partial<AddressValues>) => void }) {
  const [searching, setSearching] = useState(false);
  const numberInput = useRef<HTMLInputElement>(null);
  const text = (key: keyof AddressValues) => ({ value: value[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange({ [key]: event.target.value }) });

  async function changeCep(raw: string) {
    const cep = formatCep(raw);
    onChange({ cep });
    if (cep.length !== 9) return;
    setSearching(true);
    try {
      onChange(await lookupCep(cep.replace("-", "")));
      numberInput.current?.focus();
    } catch {
      toast.info("Não achei esse CEP. Preencha o endereço à mão.");
    }
    setSearching(false);
  }

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <p className="flex items-center gap-2 text-sm font-medium sm:col-span-6">
        <MapPin className="size-4" /> Endereço
        <Hint>Digite o CEP e o resto vem sozinho. É opcional e só a clínica vê.</Hint>
      </p>
      <div className="sm:col-span-2">
        <Field label="CEP" hint={searching ? "Buscando endereço..." : undefined}>
          {(id) => <Input id={id} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={value.cep} onChange={(event) => void changeCep(event.target.value)} />}
        </Field>
      </div>
      <div className="sm:col-span-4">
        <Field label="Rua">{(id) => <Input id={id} autoComplete="address-line1" {...text("street")} />}</Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Número">{(id) => <Input id={id} ref={numberInput} inputMode="numeric" {...text("number")} />}</Field>
      </div>
      <div className="sm:col-span-4">
        <Field label="Complemento">{(id) => <Input id={id} placeholder="Apto, bloco..." {...text("complement")} />}</Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Bairro">{(id) => <Input id={id} {...text("neighborhood")} />}</Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Cidade">{(id) => <Input id={id} autoComplete="address-level2" {...text("city")} />}</Field>
      </div>
      <div className="sm:col-span-1">
        <Field label="UF">
          {(id) => (
            <Select value={value.state} onValueChange={(state) => onChange({ state })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="UF" />
              </SelectTrigger>
              <SelectContent>
                {STATES.map((uf) => (
                  <SelectItem key={uf} value={uf}>
                    {uf}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
    </div>
  );
}
