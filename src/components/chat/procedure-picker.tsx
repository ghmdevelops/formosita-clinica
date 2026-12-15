"use client";

import { Clock, Search, SearchX } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { catalogKey } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const OTHER = "Outros";

export interface PickerProcedure {
  id: string;
  name: string;
  category?: string;
  durationMin: number;
  price: number;
  photoUrl?: string;
}

/** So aceita imagens https (os links vem do cadastro da clinica). */
export const safeImage = (url?: string): string | undefined => (url && /^https:\/\/\S+$/i.test(url) ? url : undefined);

/**
 * Escolha de procedimento: categorias em abas e cartoes compactos (foto, nome, duracao e preco). Serve ao chat da equipe
 * (a busca vem da barra de mensagem, via `query`) e ao agendamento online (`showSearch` mostra a propria busca).
 */
export function ProcedurePicker<T extends PickerProcedure>({
  procedures,
  query: external,
  onPick,
  selectedId,
  showSearch = false,
}: {
  procedures: T[];
  query?: string;
  onPick: (procedure: T) => void;
  selectedId?: string;
  showSearch?: boolean;
}) {
  const [category, setCategory] = useState("todas");
  const [typed, setTyped] = useState("");
  const query = external ?? typed;
  const categoryOf = (item: T) => item.category?.trim() || OTHER;
  const categories = [...new Set(procedures.map(categoryOf))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const needle = catalogKey(query);
  const visible = procedures.filter((item) => (category === "todas" || categoryOf(item) === category) && (!needle || catalogKey(`${item.name} ${categoryOf(item)}`).includes(needle)));

  return (
    <div className="grid w-full gap-3">
      {showSearch && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-11 pl-9" placeholder="Buscar procedimento" aria-label="Buscar procedimento" value={typed} onChange={(event) => setTyped(event.target.value)} />
        </div>
      )}
      {categories.length > 1 && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Categorias de procedimento">
          {["todas", ...categories].map((item) => {
            const active = category === item;
            const count = item === "todas" ? procedures.length : procedures.filter((procedure) => categoryOf(procedure) === item).length;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(item)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-sm whitespace-nowrap transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {item === "todas" ? "Todos" : item} <span className={cn("text-xs", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          <SearchX className="size-4 shrink-0" /> Nenhum procedimento encontrado{query ? ` para “${query}”` : ""}. Limpe a busca ou troque a categoria.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => {
            const photo = safeImage(item.photoUrl);
            const selected = selectedId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onPick(item)}
                className={cn(
                  "group flex items-center gap-3 rounded-xl border bg-background px-3 py-2 text-left transition-colors hover:border-primary hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selected && "border-primary bg-accent/50 ring-1 ring-primary",
                )}
              >
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element -- links externos cadastrados pela clinica
                  <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-12 shrink-0 rounded-lg object-cover" />
                )}
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm leading-snug font-medium">{item.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5" /> {item.durationMin} min
                    {item.price > 0 && <span className="ml-auto font-medium text-foreground tabular-nums">{formatMoney(item.price)}</span>}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {visible.length} de {procedures.length} procedimento(s){external !== undefined ? " · digite na barra abaixo para buscar" : ""}
      </p>
    </div>
  );
}
