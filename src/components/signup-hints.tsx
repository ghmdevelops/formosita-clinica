import { PASSWORD_LABEL, passwordScore, suggestEmail } from "@/lib/signup-checks";
import { cn } from "@/lib/utils";

const BAR_TONE = ["bg-muted", "bg-destructive", "bg-warning", "bg-success/70", "bg-success"] as const;

/** Medidor da forca da senha, embaixo do campo: quatro barrinhas e a palavra (Fraca, Razoavel, Boa, Forte). Some com o campo vazio. */
export function PasswordStrength({ password }: { password: string }) {
  const score = passwordScore(password);
  if (score === 0) return null;
  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={cn("h-1 flex-1 rounded-full transition-colors", step <= score ? BAR_TONE[score] : "bg-muted")} />
        ))}
      </div>
      <span className="w-16 text-right text-xs text-muted-foreground">
        <span className="sr-only">Força da senha: </span>
        {PASSWORD_LABEL[score]}
      </span>
    </div>
  );
}

/** "Você quis dizer maria@gmail.com?": aparece quando o dominio do e-mail parece digitado errado; um toque corrige. */
export function EmailSuggestion({ email, onAccept }: { email: string; onAccept: (fixed: string) => void }) {
  const fixed = suggestEmail(email);
  if (!fixed) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Você quis dizer{" "}
      <button type="button" className="font-medium text-primary underline underline-offset-4" onClick={() => onAccept(fixed)}>
        {fixed}
      </button>
      ?
    </p>
  );
}
