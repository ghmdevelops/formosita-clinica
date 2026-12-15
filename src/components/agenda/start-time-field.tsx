"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { nearestStarts } from "@/lib/schedule";

const OTHER = "__outro__";

/**
 * Horario de inicio: os da grade da agenda e, no fim da lista, "Outro horario": qualquer horario de 15 em 15 minutos que esteja livre
 * (a agenda trava de 15 em 15, entao so esses protegem de marcar duas pessoas no mesmo horario). `value` e o que a pessoa escolheu ou
 * digitou; `fineStarts` sao os horarios de 15 em 15 realmente livres.
 */
export function StartTimeField({
  id,
  value,
  onChange,
  gridStarts,
  fineStarts,
  disabled,
  placeholder = "Horários disponíveis",
}: {
  id?: string;
  value: string;
  onChange: (time: string) => void;
  gridStarts: string[];
  fineStarts: string[];
  disabled?: boolean;
  placeholder?: string;
}) {
  const [custom, setCustom] = useState(false);
  const outOfGrid = !!value && !gridStarts.includes(value);
  const showCustom = custom || outOfGrid;
  const invalid = !!value && !fineStarts.includes(value);
  const notQuarter = !!value && Number(value.slice(3, 5)) % 15 !== 0;
  const suggestions = invalid ? nearestStarts(value, fineStarts, 3) : [];

  return (
    <div className="grid gap-2">
      <Select
        value={showCustom ? OTHER : value}
        onValueChange={(next) => {
          if (next === OTHER) return setCustom(true);
          setCustom(false);
          onChange(next);
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {gridStarts.map((time) => (
            <SelectItem key={time} value={time}>
              {time}
            </SelectItem>
          ))}
          <SelectItem value={OTHER}>Outro horário…</SelectItem>
        </SelectContent>
      </Select>
      {showCustom && (
        <div className="grid gap-1.5 rounded-lg border bg-muted/30 p-2.5">
          <Input type="time" step={900} aria-label="Outro horário" aria-invalid={invalid} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
          <p className="text-xs text-muted-foreground">Qualquer horário de 15 em 15 minutos (ex.: 10:15), desde que esteja livre e dentro do expediente.</p>
          {invalid && (
            <p className="text-xs font-medium text-destructive">{notQuarter ? "Use horários de 15 em 15 minutos (ex.: 10:15)." : "Esse horário não está livre: já tem atendimento, bloqueio ou fica fora do expediente."}</p>
          )}
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Livres mais perto:</span>
              {suggestions.map((time) => (
                <Button key={time} type="button" size="xs" variant="outline" onClick={() => onChange(time)}>
                  {time}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
