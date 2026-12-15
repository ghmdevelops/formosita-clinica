"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Supplier, WithId } from "@/lib/types";

const NONE = "__nenhum__";
const OTHER = "__outro__";

/**
 * Escolha de fornecedor entre os cadastrados (os ativos e, se for o caso, o que ja estava escolhido, mesmo arquivado). Com `allowText`
 * tambem aceita digitar um nome fora do cadastro: os produtos antigos guardavam o fornecedor so como texto.
 * `onChange` recebe o fornecedor escolhido (ou null) e o texto digitado.
 */
export function SupplierSelect({
  id,
  suppliers,
  value,
  text = "",
  allowText = false,
  noneLabel = "Nenhum",
  onChange,
}: {
  id?: string;
  suppliers: WithId<Supplier>[];
  value: string;
  text?: string;
  allowText?: boolean;
  noneLabel?: string;
  onChange: (supplier: { id: string; name: string } | null, text: string) => void;
}) {
  const [custom, setCustom] = useState(allowText && !value && text.trim().length > 0);
  const options = suppliers.filter((supplier) => supplier.active || supplier.id === value);
  return (
    <div className="grid gap-2">
      <Select
        value={custom ? OTHER : value || NONE}
        onValueChange={(next) => {
          if (next === OTHER) {
            setCustom(true);
            onChange(null, text);
            return;
          }
          setCustom(false);
          const supplier = options.find((item) => item.id === next);
          onChange(supplier ? { id: supplier.id, name: supplier.name } : null, supplier?.name ?? "");
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)]">
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map((supplier) => (
            <SelectItem key={supplier.id} value={supplier.id}>
              {supplier.name}
              {!supplier.active && " (arquivado)"}
            </SelectItem>
          ))}
          {allowText && <SelectItem value={OTHER}>Outro (digitar o nome)</SelectItem>}
        </SelectContent>
      </Select>
      {custom && <Input aria-label="Nome do fornecedor" maxLength={80} placeholder="Nome do fornecedor" value={text} onChange={(event) => onChange(null, event.target.value)} />}
    </div>
  );
}
