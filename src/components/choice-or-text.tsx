"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const OTHER = "__outra__";
const NONE = "__nenhuma__";

/**
 * Lista de opcoes prontas com "Outra (digitar)": escolhe-se uma opcao ou escreve-se um valor que nao esta na lista.
 * `noneLabel` acrescenta a opcao de deixar em branco (ex.: "Sem embalagem").
 */
export function ChoiceOrText({
  id,
  value,
  onChange,
  options,
  placeholder = "Escolha",
  otherLabel = "Outra (digitar)",
  noneLabel,
  inputPlaceholder,
  maxLength = 40,
  required,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  otherLabel?: string;
  noneLabel?: string;
  inputPlaceholder?: string;
  maxLength?: number;
  required?: boolean;
}) {
  const listed = options.some((option) => option.value === value);
  // Valor que nao esta na lista (cadastro antigo ou digitado): abre ja no modo "Outra".
  const [typing, setTyping] = useState(value !== "" && !listed);
  const custom = typing || (value !== "" && !listed);

  return (
    <div className="grid gap-2">
      <Select
        value={custom ? OTHER : value || (noneLabel ? NONE : "")}
        onValueChange={(next) => {
          if (next === OTHER) {
            setTyping(true);
            if (listed) onChange("");
            return;
          }
          setTyping(false);
          onChange(next === NONE ? "" : next);
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {noneLabel && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
          <SelectItem value={OTHER}>{otherLabel}</SelectItem>
        </SelectContent>
      </Select>
      {custom && <Input aria-label={otherLabel} autoFocus={typing} required={required} maxLength={maxLength} placeholder={inputPlaceholder} value={value} onChange={(event) => onChange(event.target.value)} />}
    </div>
  );
}
