"use client";

import { Eye, EyeOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/auth-provider";
import { BrandLoader, BrandSplash, MiniLoader } from "@/components/brand-loader";
import { formatPhone, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-heading text-2xl font-semibold tracking-tight break-words">{title}</h1>
        {description && <p className="text-sm break-words text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Carregando pequeno (dentro de botoes e linhas): a flor da marca com as petalas se acendendo em sequencia. */
export function Spinner({ className }: { className?: string }) {
  return <MiniLoader className={className} />;
}

/** Tela cheia de carregamento: a flor da marca desabrocha sobre um brilho, com o nome da marca. */
export function FullScreenSpinner() {
  return <BrandSplash />;
}

/** Carregando um bloco da tela (lista, quadro): a flor da marca desabrocha. */
export function LoadingBlock() {
  return (
    <div className="flex justify-center py-16">
      <BrandLoader className="size-14" />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Icon className="size-5" />
      </div>
      <p className="font-medium wrap-anywhere">{title}</p>
      {description && <p className="max-w-sm text-sm wrap-anywhere text-muted-foreground">{description}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function StatCard({
  title,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  title: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: "default" | "success" | "warning" | "destructive";
}) {
  const tones = {
    default: "bg-accent text-accent-foreground",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    destructive: "bg-destructive/10 text-destructive",
  };
  return (
    <Card size="sm">
      <CardContent className="flex items-center gap-3">
        <div className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl", tones[tone])}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{title}</p>
          <p className="truncate text-xl font-semibold tracking-tight tabular-nums">{value}</p>
          {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Rotulo + controle. Passa o id gerado para o filho via render prop. */
export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("grid min-w-0 gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Campo de senha com botao para mostrar/ocultar o texto digitado. */
export function PasswordInput({ className, ...props }: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-10", className)} />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-1/2 right-0.5 -translate-y-1/2 text-muted-foreground"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

/** Campo de valor em reais que entrega centavos (inteiro) para quem usa. */
export function MoneyInput({
  id,
  value,
  onChange,
  required,
  disabled,
}: {
  id?: string;
  value: number;
  onChange: (cents: number) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => (value ? (value / 100).toFixed(2).replace(".", ",") : ""));
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
        R$
      </span>
      <Input
        id={id}
        inputMode="decimal"
        placeholder="0,00"
        className="pl-9"
        required={required}
        disabled={disabled}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(parseMoney(event.target.value));
        }}
      />
    </div>
  );
}

export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Confirmar",
  destructive,
  onConfirm,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Abas das telas de acesso: "Entrar" e "Agendar consulta" (publica, sem login). */
export function AuthTabs({ active }: { active: "entrar" | "agendar" }) {
  const tab = (selected: boolean) =>
    cn(
      "flex-1 rounded-full px-3 py-2 text-center text-sm font-medium transition-colors",
      selected ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
    );
  return (
    <div className="mb-8 flex rounded-full bg-muted p-1">
      <Link href="/login" className={tab(active === "entrar")}>
        Entrar
      </Link>
      <Link href="/agendar" className={tab(active === "agendar")}>
        Agendar consulta
      </Link>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.8V6.5H1.4a12 12 0 0 0 0 11l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.5l4 3.1C6.3 6.9 8.900 4.800 12 4.800z" />
    </svg>
  );
}

export function GoogleButton({ pending, onClick, label = "Continuar com Google" }: { pending: boolean; onClick: () => void; label?: string }) {
  return (
    <Button type="button" variant="outline" className="h-11 w-full text-base" disabled={pending} onClick={onClick}>
      {pending ? <Spinner /> : <GoogleIcon />} {label}
    </Button>
  );
}

/** Acompanha o botao do Google: no primeiro acesso a conta de cliente ja e criada, entao o aceite da Politica de Privacidade fica aqui. */
export function GoogleConsent() {
  return (
    <p className="text-center text-xs text-muted-foreground">
      Ao continuar com o Google, você concorda com a{" "}
      <Link href="/privacidade" target="_blank" className="underline underline-offset-4 hover:text-foreground">
        Política de Privacidade
      </Link>
      .
    </p>
  );
}

export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      ou
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function AuthHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="grid gap-1.5">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export function SubmitButton({
  pending,
  children,
  className,
}: {
  pending: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Button type="submit" disabled={pending} className={className}>
      {pending && <Spinner />}
      {children}
    </Button>
  );
}

/** Bloqueia telas de gestao para quem nao tem a "Gestao" (o administrador, ou a funcao em que ele ligou). As regras do banco bloqueiam os dados de qualquer forma. */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useSession();
  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
        Esta área é restrita aos administradores da clínica.
      </div>
    );
  }
  return <>{children}</>;
}

/** Liberacoes (equipe, convites, acessos): so o administrador, nem o gerente. */
export function ReleaseOnly({ children }: { children: React.ReactNode }) {
  const { canRelease } = useSession();
  if (!canRelease) {
    return (
      <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
        Somente o administrador libera pessoas para a equipe e define os acessos de cada um.
      </div>
    );
  }
  return <>{children}</>;
}

/** Campo de telefone com mascara automatica "(11) 98183-5197". Aceita as mesmas propriedades do Input (value/onChange). */
export function PhoneInput({ onChange, value, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="(11) 90000-0000"
      maxLength={20}
      {...props}
      value={typeof value === "string" ? formatPhone(value) : value}
      onChange={(event) => {
        event.target.value = formatPhone(event.target.value);
        onChange?.(event);
      }}
    />
  );
}
