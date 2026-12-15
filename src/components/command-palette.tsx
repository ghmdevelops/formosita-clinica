"use client";

import { CalendarDays, CornerDownLeft, Search, Sparkles, Users, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAppointmentsBetween, useClients, useProcedures } from "@/hooks/use-clinic";
import { catalogKey } from "@/lib/catalog";
import { addDaysISO } from "@/lib/finance";
import { formatDate, formatPhone, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PaletteScreen {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface Result {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  href: string;
}

const LIMITS: Record<string, number> = { Telas: 6, Clientes: 6, Atendimentos: 6, Procedimentos: 5 };

function PaletteBody({ screens, onPick }: { screens: PaletteScreen[]; onPick: (href: string) => void }) {
  const { can } = useSession();
  // So entra na busca o que a pessoa pode abrir (permissoes por funcao).
  const seesClients = can("clientes");
  const seesProcedures = can("procedimentos");
  const { clients } = useClients();
  const { procedures } = useProcedures();
  const [range] = useState(() => {
    const today = todayISO();
    return { from: addDaysISO(today, -7), to: addDaysISO(today, 45) };
  });
  const appointments = useAppointmentsBetween(range.from, range.to);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const results = useMemo<Result[]>(() => {
    const needle = catalogKey(query);
    const digits = query.replace(/\D/g, "");
    const all: Result[] = [
      ...screens.map((item) => ({ key: `t-${item.href}`, group: "Telas", title: item.label, icon: item.icon, href: item.href, text: item.label })),
      ...(needle
        ? [
            ...(seesClients ? clients : []).map((client) => ({
              key: `c-${client.id}`,
              group: "Clientes",
              title: client.name,
              subtitle: [formatPhone(client.phone), client.email].filter(Boolean).join(" · "),
              icon: Users,
              href: `/clientes?abrir=${client.id}`,
              text: `${client.name} ${client.email ?? ""} ${digits.length >= 3 ? client.phone.replace(/\D/g, "") : ""}`,
            })),
            ...[...appointments.data]
              .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
              .map((item) => ({
                key: `a-${item.id}`,
                group: "Atendimentos",
                title: `${item.clientName} · ${item.procedureName}`,
                subtitle: `${formatDate(item.date)} ${item.start} · ${item.professionalName}`,
                icon: CalendarDays,
                href: `/agenda?data=${item.date}&abrir=${item.id}`,
                text: `${item.clientName} ${item.procedureName} ${item.professionalName}`,
              })),
            ...(seesProcedures ? procedures : []).map((item) => ({
              key: `p-${item.id}`,
              group: "Procedimentos",
              title: item.name,
              subtitle: item.category,
              icon: Sparkles,
              href: `/procedimentos?q=${encodeURIComponent(item.name)}`,
              text: `${item.name} ${item.category}`,
            })),
          ]
        : []),
    ];
    const seen: Record<string, number> = {};
    return all.filter((item) => {
      const text = (item as Result & { text: string }).text;
      const matches = !needle || catalogKey(text).includes(needle) || (digits.length >= 3 && text.replace(/\D/g, "").includes(digits));
      if (!matches) return false;
      seen[item.group] = (seen[item.group] ?? 0) + 1;
      return seen[item.group] <= (LIMITS[item.group] ?? 5);
    });
  }, [query, screens, clients, procedures, appointments.data, seesClients, seesProcedures]);

  const groups = [...new Set(results.map((item) => item.group))];
  const index = Math.min(active, Math.max(results.length - 1, 0));

  return (
    <div className="flex max-h-[70dvh] flex-col">
      <div className="flex items-center gap-2 border-b px-3">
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
              setActive(Math.min(index + 1, results.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive(Math.max(index - 1, 0));
            } else if (event.key === "Enter" && results[index]) {
              event.preventDefault();
              onPick(results[index].href);
            }
          }}
          placeholder={seesClients ? "Buscar cliente, atendimento, procedimento ou tela" : "Buscar atendimento ou tela"}
          aria-label="Busca geral"
          className="h-12 w-full min-w-0 bg-transparent text-sm text-ellipsis outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground sm:block">Esc</kbd>
      </div>
      <div className="overflow-y-auto p-1.5" role="listbox" aria-label="Resultados">
        {results.length === 0 && <p className="px-3 py-8 text-center text-sm break-words text-muted-foreground">Nada encontrado para “{query}”.</p>}
        {groups.map((group) => (
          <div key={group} className="mb-1">
            <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{group}</p>
            {results.map((item, position) =>
              item.group !== group ? null : (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={position === index}
                  onMouseEnter={() => setActive(position)}
                  onClick={() => onPick(item.href)}
                  className={cn("flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm", position === index && "bg-accent text-accent-foreground")}
                >
                  <item.icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.title}</span>
                    {item.subtitle && <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span>}
                  </span>
                  {position === index && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              ),
            )}
          </div>
        ))}
        {!query && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {seesClients ? "Digite para achar clientes (nome ou telefone), atendimentos de 7 dias atrás a 45 dias à frente e procedimentos." : "Digite para achar atendimentos de 7 dias atrás a 45 dias à frente."}
          </p>
        )}
      </div>
    </div>
  );
}

/** Busca geral (Ctrl+K ou Cmd+K): telas, clientes, atendimentos e procedimentos de qualquer lugar do sistema. */
export function CommandPalette({ open, onOpenChange, screens }: { open: boolean; onOpenChange: (open: boolean) => void; screens: PaletteScreen[] }) {
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Busca geral</DialogTitle>
        <DialogDescription className="sr-only">Procure clientes, atendimentos, procedimentos e telas. Use as setas e Enter.</DialogDescription>
        {open && (
          <PaletteBody
            screens={screens}
            onPick={(href) => {
              onOpenChange(false);
              router.push(href);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
