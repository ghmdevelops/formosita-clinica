"use client";

import { signOut } from "firebase/auth";
import {
  BellRing,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Gift,
  HandCoins,
  Hourglass,
  Inbox,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MessagesSquare,
  Moon,
  Package,
  Settings,
  ShoppingCart,
  Sparkles,
  Sun,
  TriangleAlert,
  UserCog,
  ScrollText,
  Star,
  Ticket,
  Users,
  Wallet,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useState } from "react";
import { SessionProvider, useAuth, useSession, type Session } from "@/components/auth-provider";
import { ConfirmationSync } from "@/components/agenda/confirmation-sync";
import { NotificationsBell } from "@/components/notifications-bell";
import { DelinquencyAutoSms } from "@/components/payments/delinquency-auto-sms";
import { PublicBookingSync } from "@/components/public-booking-sync";
import { Spinner } from "@/components/shared";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useUnpaidAppointments } from "@/hooks/use-clinic";
import { useList, useValue } from "@/hooks/use-realtime";
import { BRAND } from "@/lib/brand";
import { amountRemaining } from "@/lib/finance";
import { firebase } from "@/lib/firebase";
import { formatMoney, initials } from "@/lib/format";
import { hasFullAccess, ROLE_LABEL, type BookingRequest, type ChatThread, type IntakeLink, type Notice, type Pending, type ReviewLink, type Role, type WaitlistEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  /** So o administrador (liberacoes: equipe, convites, acessos); o gerente nao ve. */
  releaseOnly?: boolean;
  /** Se informado, so estes acessos veem o item. */
  roles?: Role[];
  /** Escondido para o acesso "apoio" (ex.: faxineira), que so usa avisos e compras. */
  hiddenForSupport?: boolean;
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, hiddenForSupport: true },
  { href: "/chat", label: "Agendar por chat", short: "Chat", icon: MessageCircle, hiddenForSupport: true },
  { href: "/solicitacoes", label: "Solicitações", icon: Inbox, hiddenForSupport: true },
  { href: "/espera", label: "Lista de espera", icon: Hourglass, hiddenForSupport: true },
  { href: "/conversas", label: "Conversas", icon: MessagesSquare, hiddenForSupport: true },
  { href: "/clientes", label: "Clientes", icon: Users, hiddenForSupport: true },
  { href: "/pagamentos", label: "Pagamentos", icon: CreditCard, roles: ["admin", "gerente", "recepcao"] },
  { href: "/inadimplencias", label: "Inadimplências", icon: HandCoins, adminOnly: true },
  { href: "/pacotes", label: "Pacotes", icon: Ticket, roles: ["admin", "gerente", "recepcao"] },
  { href: "/avaliacoes", label: "Avaliações", icon: Star, adminOnly: true },
  { href: "/auditoria", label: "Auditoria", icon: ScrollText, releaseOnly: true },
  { href: "/relacionamento", label: "Relacionamento", short: "Relac.", icon: Gift, roles: ["admin", "gerente", "recepcao"] },
  { href: "/extrato", label: "Extrato de ganhos", short: "Extrato", icon: Wallet, roles: ["admin", "gerente", "profissional"] },
  { href: "/procedimentos", label: "Procedimentos", icon: Sparkles, adminOnly: true, hiddenForSupport: true },
  { href: "/estoque", label: "Estoque", icon: Package, hiddenForSupport: true },
  { href: "/compras", label: "Compras", icon: ShoppingCart },
  { href: "/financeiro", label: "Financeiro", icon: Wallet, adminOnly: true },
  { href: "/avisos", label: "Avisos", icon: Megaphone },
  { href: "/pendencias", label: "Pendências", icon: ClipboardCheck },
  { href: "/equipe", label: "Equipe", icon: UserCog, adminOnly: true, releaseOnly: true },
  { href: "/configuracoes", label: "Configurações", icon: Settings, adminOnly: true },
];

const BOTTOM_NAV = ["/dashboard", "/agenda", "/chat", "/avisos"];
const BOTTOM_NAV_SUPPORT = ["/dashboard", "/pendencias", "/compras", "/avisos"];

function FullScreen({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</div>;
}

export function Brand({ name }: { name?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Image src="/icons/icon-192.png" alt="" width={32} height={32} className="rounded-lg" />
      <div className="min-w-0 leading-tight">
        <p className="truncate font-heading font-semibold">{name ?? BRAND.name}</p>
        {name && <p className="text-[11px] text-muted-foreground">{BRAND.short}</p>}
      </div>
    </div>
  );
}

/** Porteiro da area logada: resolve sessao, redireciona quem nao pode entrar e monta a navegacao. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, profile, clinic, member, loading } = useAuth();
  const router = useRouter();

  const blocked = !!member && !member.active;
  // Cadastro sem perfil: falta concluir. Perfil sem membro: e um cliente (so o portal) ate o admin liberar.
  const incomplete = !loading && !!user && !profile;
  const isClient = !loading && !!user && !!profile && !member;

  useEffect(() => {
    if (user === null) router.replace("/login");
    else if (incomplete) router.replace("/conta");
    else if (isClient) router.replace("/portal");
  }, [user, incomplete, isClient, router]);

  const session = useMemo<Session | null>(() => {
    if (!user || !profile || !clinic || !member || !member.active) return null;
    return {
      uid: user.uid,
      name: member.name,
      email: member.email,
      clinicId: profile.clinicId,
      clinic,
      role: member.role,
      jobTitle: member.jobTitle,
      isAdmin: hasFullAccess(member.role),
      canRelease: member.role === "admin",
      commissionPct: member.commissionPct ?? 0,
      base: `clinics/${profile.clinicId}`,
    };
  }, [user, profile, clinic, member]);

  if (blocked) {
    return (
      <FullScreen>
        <p className="text-lg font-medium">Seu acesso foi desativado</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Fale com o administrador da clínica para reativar sua conta.
        </p>
        <Button variant="outline" onClick={() => signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </FullScreen>
    );
  }

  if (!session) {
    return (
      <FullScreen>
        <Spinner className="size-6 text-primary" />
      </FullScreen>
    );
  }

  return (
    <SessionProvider session={session}>
      <Chrome>{children}</Chrome>
    </SessionProvider>
  );
}

/** Contadores do menu, por rota. O acesso "apoio" nao le pedidos, fichas nem conversas (as regras do banco impedem). */
function useBadges(): { badges: Record<string, number>; overdue: { count: number; oldest?: string; total: number } } {
  const { base, uid, role, isAdmin } = useSession();
  const support = role === "apoio";
  // Recepcao e gestao registram pagamentos: veem quantos atendimentos concluidos ainda nao foram pagos.
  const payments = useUnpaidAppointments(isAdmin || role === "recepcao");
  const notices = useList<Notice>(`${base}/notices`);
  const requests = useList<BookingRequest>(support ? null : `${base}/bookingRequests`, { orderBy: "status", equalTo: "novo" });
  const intakes = useList<IntakeLink>(support ? null : `${base}/intakeLinks`, { orderBy: "status", equalTo: "preenchido" });
  const chats = useList<ChatThread>(support ? null : `${base}/chats`);
  const reviews = useList<ReviewLink>(isAdmin ? `${base}/reviewLinks` : null, { orderBy: "status", equalTo: "respondido" });
  const waiting = useList<WaitlistEntry>(support ? null : `${base}/waitlist`, { orderBy: "status", equalTo: "aguardando" });
  // Pendencias dirigidas a mim que ainda nao confirmei ("Estou ciente"): todo mundo da equipe le as proprias.
  const mine = useList<Pending>(`${base}/pendings/${uid}`);
  return {
    badges: {
      "/pendencias": mine.data.filter((pending) => !pending.ackAt).length,
      "/avisos": notices.data.filter((notice) => !notice.readBy?.[uid]).length,
      "/solicitacoes": requests.data.length,
      "/espera": waiting.data.length,
      "/avaliacoes": reviews.data.filter((item) => (item.response?.rating ?? 5) <= 3 && !item.handled).length,
      "/clientes": intakes.data.length,
      "/conversas": chats.data.filter((thread) => (thread.unreadStaff ?? 0) > 0).length,
      "/pagamentos": payments.unpaid.length,
      "/inadimplencias": isAdmin ? payments.overdue.length : 0,
    },
    // Inadimplencia: concluidos de dias anteriores sem pagamento registrado. O alerta e so da gestao.
    overdue: {
      count: isAdmin ? payments.overdue.length : 0,
      oldest: payments.overdue[0]?.date,
      total: payments.overdue.reduce((sum, item) => sum + amountRemaining(item), 0),
    },
  };
}

function NavLinks({ items, badges, onNavigate }: { items: NavItem[]; badges: Record<string, number>; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-0.5">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
              active && "bg-accent text-primary",
            )}
          >
            <Icon className="size-4.5 shrink-0" />
            <span className="flex-1 truncate">{label}</span>
            {(badges[href] ?? 0) > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4.5 font-semibold text-primary-foreground">
                {badges[href]}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function OfflineBadge() {
  // `.info/connected` e um caminho especial do Realtime Database que reflete a conexao do SDK.
  const connected = useValue<boolean>(".info/connected").data;
  const [everConnected, setEverConnected] = useState(false);
  if (connected && !everConnected) setEverConnected(true);
  if (!everConnected || connected) return null;
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium text-warning">
      <WifiOff className="size-3.5" /> <span className="hidden sm:inline">Sem conexão</span>
    </span>
  );
}

function UserMenu() {
  const session = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="rounded-full" aria-label="Menu do usuário">
          <Avatar>
            <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
              {initials(session.name)}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="truncate font-medium text-foreground">{session.name}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">
            {session.jobTitle || ROLE_LABEL[session.role]} · {session.email}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTheme(dark ? "light" : "dark")}>
          {dark ? <Sun /> : <Moon />} Tema {dark ? "claro" : "escuro"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => signOut(firebase().auth)}>
          <LogOut /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chrome({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const { badges, overdue } = useBadges();
  const [menuOpen, setMenuOpen] = useState(false);
  const support = session.role === "apoio";
  const items = NAV.filter(
    (item) =>
      (!item.adminOnly || session.isAdmin) &&
      (!item.releaseOnly || session.canRelease) &&
      (!item.roles || item.roles.includes(session.role)) &&
      !(support && item.hiddenForSupport),
  );
  const bottomHrefs = support ? BOTTOM_NAV_SUPPORT : BOTTOM_NAV;
  const bottomItems = bottomHrefs.flatMap((href) => items.filter((item) => item.href === href));
  const moreBadge = items.some((item) => !bottomHrefs.includes(item.href) && (badges[item.href] ?? 0) > 0);
  // Rota existente mas fora do acesso do usuario (ex.: apoio abrindo /agenda pelo endereco).
  const current = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const restricted = !!current && !items.includes(current);

  return (
    <div className="flex flex-1">
      {session.isAdmin && <PublicBookingSync />}
      {session.isAdmin && <DelinquencyAutoSms />}
      {session.role !== "apoio" && <ConfirmationSync />}
      {/* Desktop e tablet deitado: menu lateral fixo */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-4 border-r bg-card p-3 lg:flex">
        <div className="px-1.5 pt-1.5">
          <Brand name={session.clinic.name} />
        </div>
        <div className="flex-1 overflow-y-auto">
          <NavLinks items={items} badges={badges} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-5">
          <div className="min-w-0 flex-1 lg:hidden">
            <Brand name={session.clinic.name} />
          </div>
          <div className="hidden flex-1 lg:block" />
          <OfflineBadge />
          <NotificationsBell />
          <UserMenu />
        </header>

        {(badges["/pendencias"] ?? 0) > 0 && pathname !== "/pendencias" && (
          <Link
            href="/pendencias"
            className="flex items-center gap-2 border-b border-warning/40 bg-warning/15 px-4 py-2 text-sm font-medium hover:bg-warning/25"
          >
            <BellRing className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              Você tem {badges["/pendencias"]} {badges["/pendencias"] === 1 ? "pendência" : "pendências"} para confirmar.
            </span>
            <span className="shrink-0 underline underline-offset-4">Ver agora</span>
          </Link>
        )}

        {overdue.count > 0 && pathname !== "/inadimplencias" && pathname !== "/pagamentos" && (
          <Link
            href="/inadimplencias"
            className="flex items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-medium hover:bg-destructive/15"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">
              Pagamento em aberto: {overdue.count} atendimento(s) concluído(s) sem pagamento registrado ({formatMoney(overdue.total)}). O mais antigo é do dia{" "}
              {overdue.oldest?.split("-").reverse().slice(0, 2).join("/")}. Verifique com a equipe.
            </span>
            <span className="shrink-0 underline underline-offset-4">Ver</span>
          </Link>
        )}

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-3 pb-24 sm:p-5 sm:pb-24 lg:pb-8">
          {restricted ? (
            <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
              Esta área não está disponível para o seu acesso.
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Celular e tablet em pe: barra inferior ao alcance do polegar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${bottomItems.length + 1}, minmax(0, 1fr))` }}
      >
        {bottomItems.map(({ href, label, short, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground",
                active && "text-primary",
              )}
            >
              <Icon className="size-5" />
              {short ?? label}
              {(badges[href] ?? 0) > 0 && <span className="absolute top-1.5 left-1/2 ml-2 size-2 rounded-full bg-primary" />}
            </Link>
          );
        })}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger className="relative flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground">
            <Menu className="size-5" />
            Mais
            {moreBadge && <span className="absolute top-1.5 left-1/2 ml-2 size-2 rounded-full bg-primary" />}
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85vh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
            <SheetHeader>
              <SheetTitle>{session.clinic.name}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto px-3 pb-4">
              <NavLinks items={items} badges={badges} onNavigate={() => setMenuOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
