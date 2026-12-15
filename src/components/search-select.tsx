"use client";

import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { catalogKey } from "@/lib/catalog";
import { cn } from "@/lib/utils";

export interface SearchOption {
  value: string;
  label: string;
  /** Texto de apoio ao lado do nome (ex.: telefone, cargo). Tambem entra na busca. */
  hint?: string;
}

const MAX_SHOWN = 60;
const digits = (text: string) => text.replace(/\D/g, "");

/**
 * Campo de selecao com busca: digite para filtrar (por nome, apoio e, se for numero, por telefone). Substitui listas
 * longas (clientes, produtos) que ficam inviaveis com centenas de itens. `pinned` fica sempre no topo (ex.: "+ Novo cliente").
 */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  pinned = [],
  placeholder = "Selecione",
  searchPlaceholder = "Buscar...",
  emptyText = "Nada encontrado.",
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchOption[];
  pinned?: SearchOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const selected = [...pinned, ...options].find((item) => item.value === value);
  const { shown, total } = useMemo(() => {
    const needle = catalogKey(query);
    const needleDigits = digits(query);
    const matches = options.filter(
      (item) => !needle || catalogKey(`${item.label} ${item.hint ?? ""}`).includes(needle) || (needleDigits.length >= 3 && digits(item.hint ?? "").includes(needleDigits)),
    );
    return { shown: [...(needle ? [] : pinned), ...matches.slice(0, MAX_SHOWN)], total: matches.length };
  }, [options, pinned, query]);

  function pick(item: SearchOption) {
    onChange(item.value);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery("");
          setActive(0);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-sm whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            {selected ? selected.label : placeholder}
            {selected?.hint && <span className="ml-2 text-xs text-muted-foreground">{selected.hint}</span>}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <div className="flex items-center gap-2 border-b px-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, shown.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (shown[active]) pick(shown[active]);
              }
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {shown.length === 0 && <li className="px-2 py-3 text-center text-sm text-muted-foreground">{emptyText}</li>}
          {shown.map((item, index) => (
            <li
              key={item.value}
              role="option"
              aria-selected={item.value === value}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(item)}
              className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm", index === active && "bg-accent text-accent-foreground")}
            >
              <Check className={cn("size-4 shrink-0", item.value === value ? "opacity-100" : "opacity-0")} />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.hint && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.hint}</span>}
            </li>
          ))}
        </ul>
        {total > MAX_SHOWN && <p className="border-t px-2.5 py-1.5 text-xs text-muted-foreground">Mostrando {MAX_SHOWN} de {total}. Digite para filtrar.</p>}
      </PopoverContent>
    </Popover>
  );
}
