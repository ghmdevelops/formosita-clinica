import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Indicador de passos do agendamento online: bolinhas numeradas, barra de progresso e o nome do passo atual. */
export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <nav aria-label="Passos do agendamento" className="grid gap-2">
      <ol className="flex items-center gap-1.5">
        {steps.map((label, index) => {
          const number = index + 1;
          const done = number < current;
          const active = number === current;
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5 last:flex-none" aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  done && "border-primary bg-primary text-primary-foreground",
                  active && "border-primary text-primary ring-2 ring-primary/30",
                  !done && !active && "text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : number}
              </span>
              <span className={cn("hidden truncate text-sm sm:block", active ? "font-medium" : "text-muted-foreground")}>{label}</span>
              {number < steps.length && <span className={cn("h-0.5 min-w-3 flex-1 rounded-full", done ? "bg-primary" : "bg-border")} />}
            </li>
          );
        })}
      </ol>
      <p className="text-sm sm:hidden">
        <span className="font-medium">
          Passo {current} de {steps.length}
        </span>{" "}
        <span className="text-muted-foreground">· {steps[current - 1]}</span>
      </p>
    </nav>
  );
}
