"use client";

import { CircleHelp } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Icone "?" que abre o detalhe sob demanda. Permite deixar o texto principal curto (uma frase) e guardar a explicacao
 * longa aqui. Funciona com toque, mouse e teclado.
 */
export function Hint({ children, label = "Mais detalhes", className }: { children: React.ReactNode; label?: string; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "ml-1 inline-flex size-5 translate-y-0.5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            className,
          )}
        >
          <CircleHelp className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)] text-sm leading-relaxed text-popover-foreground">
        {children}
      </PopoverContent>
    </Popover>
  );
}
