import { cn } from "@/lib/utils";

const isHeading = (line: string): boolean => /^\d{1,2}\.\s+\p{Lu}[\p{Lu}\s()/,-]+$/u.test(line.trim());

/** Mostra o texto do termo com o titulo e os itens numerados em destaque. */
export function ConsentTextView({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("grid gap-1.5 text-[13px] leading-relaxed", className)}>
      {text.split("\n").map((line, index) =>
        line.trim() === "" ? (
          <div key={index} className="h-1" />
        ) : index === 0 || isHeading(line) ? (
          <p key={index} className="mt-1 font-semibold">
            {line}
          </p>
        ) : (
          <p key={index} className="break-words">
            {line}
          </p>
        ),
      )}
    </div>
  );
}
