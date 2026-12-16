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
  ChevronDown,
  ConciergeBell,
  FileText,
  Fingerprint,
  Landmark,
  ShieldCheck,
  Trash2,
  Truck,
  UserRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MessagesSquare,
  Monitor,
  Moon,
  Package,
  Repeat,
  Settings,
  ShoppingCart,
  Sparkles,
  Stamp,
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
  Search,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useState } from "react";
import { SessionProvider, useAuth, useSession, type Session } from "@/components/auth-provider";
import { BrandSplash } from "@/components/brand-loader";
import { BrandMark, FlowerWatermark } from "@/components/brand-mark";
import { ConfirmationSync } from "@/components/agenda/confirmation-sync";
import { AccountClientSync } from "@/components/clients/account-client-sync";
import { ConfirmEmailBanner, EmailConfirmationGate } from "@/components/email-confirmation";
import { NotificationsBell } from "@/components/notifications-bell";
import { CommandPalette } from "@/components/command-palette";
import { IdleGuard } from "@/components/idle-guard";
import { SecurityGate } from "@/components/mfa/security-gate";
import { SessionTracker } from "@/components/session-tracker";
import { UserAvatar } from "@/components/user-avatar";
import { PublicBookingSync } from "@/components/public-booking-sync";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useApprovals } from "@/hooks/use-approvals";
import { usePendingReturns } from "@/hooks/use-returns";
import { returnNeedsAttention } from "@/lib/returns";
import { useUnpaidAppointments } from "@/hooks/use-clinic";
import { useList, useValue } from "@/hooks/use-realtime";
import { BRAND } from "@/lib/brand";
import { storePreference } from "@/lib/cookie-consent";
import { createdAfterStaffCutoff } from "@/lib/email-confirmation";
import { amountRemaining } from "@/lib/finance";
import { firebase } from "@/lib/firebase";
import { billAttention } from "@/lib/bills";
import { formatMoney, shiftMonth, todayISO } from "@/lib/format";
import { canAccess, hasManagement, type AreaKey } from "@/lib/permissions";
import { homeFor, noticeVisible, ROLE_LABEL, type Bill, type BillPayment, type BookingRequest, type ChatThread, type IntakeLink, type Notice, type Pending, type Quote, type ReviewLink, type Role, type WaitlistEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  /** Area liberada pelo administrador em Configuracoes (permissoes por funcao). Sem `area`, o item e basico. */
  area?: AreaKey;
  /** So o administrador (liberacoes: equipe, convites, acessos); o gerente nao ve. */
  releaseOnly?: boolean;
  /** Se informado, so estes acessos veem o item. */
  roles?: Role[];
  /** Escondido para o acesso "apoio" (ex.: faxineira), que so usa avisos e compras. */
  hiddenForSupport?: boolean;
  /** Nome diferente para alguns acessos (ex.: o profissional ve a agenda como "Meu dia"). */
  labels?: Partial<Record<Role, string>>;
}

/** Grupos recolhiveis do menu. O Inicio fica solto no topo. */
const NAV_GROUPS: { id: string; label: string; hrefs: string[] }[] = [
  { id: "atendimento", label: "Atendimento", hrefs: ["/balcao", "/agenda", "/retornos", "/chat", "/orcamentos", "/solicitacoes", "/espera", "/conversas"] },
  { id: "clientes", label: "Clientes", hrefs: ["/clientes", "/pacotes", "/relacionamento", "/avaliacoes"] },
  { id: "financeiro", label: "Financeiro", hrefs: ["/pagamentos", "/aprovacoes", "/inadimplencias", "/financeiro", "/contas", "/folha", "/extrato"] },
  { id: "estoque", label: "Estoque e compras", hrefs: ["/procedimentos", "/estoque", "/compras", "/fornecedores"] },
  { id: "equipe", label: "Equipe e configurações", hrefs: ["/avisos", "/pendencias", "/perfil", "/equipe", "/auditoria", "/integridade", "/acessos", "/lixeira", "/configuracoes"] },
];

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/balcao", label: "Balcão", icon: ConciergeBell, area: "balcao" },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, area: "agenda", hiddenForSupport: true, labels: { profissional: "Meu dia" } },
  { href: "/retornos", label: "Retornos", icon: Repeat, area: "retornos", hiddenForSupport: true },
  { href: "/orcamentos", label: "Orçamentos", icon: FileText, area: "orcamentos" },
  { href: "/chat", label: "Agendar por chat", short: "Chat", icon: MessageCircle, area: "chat", hiddenForSupport: true },
  { href: "/solicitacoes", label: "Solicitações", icon: Inbox, area: "solicitacoes", hiddenForSupport: true },
  { href: "/espera", label: "Lista de espera", icon: Hourglass, area: "espera", hiddenForSupport: true },
  { href: "/conversas", label: "Conversas", icon: MessagesSquare, area: "conversas", hiddenForSupport: true },
  { href: "/clientes", label: "Clientes", icon: Users, area: "clientes", hiddenForSupport: true },
  { href: "/pagamentos", label: "Pagamentos", icon: CreditCard, area: "pagamentos" },
  { href: "/aprovacoes", label: "Aprovações", icon: Stamp, area: "aprovacoes" },
  { href: "/inadimplencias", label: "Inadimplências", icon: HandCoins, area: "financeiro" },
  { href: "/pacotes", label: "Pacotes", icon: Ticket, area: "pacotes" },
  { href: "/avaliacoes", label: "Avaliações", icon: Star, area: "avaliacoes" },
  { href: "/auditoria", label: "Auditoria", icon: ScrollText, releaseOnly: true },
  { href: "/relacionamento", label: "Relacionamento", short: "Relac.", icon: Gift, area: "relacionamento" },
  { href: "/extrato", label: "Extrato de ganhos", short: "Extrato", icon: Wallet, area: "extrato", roles: ["admin", "gerente", "profissional", "recepcao"], labels: { recepcao: "Meu extrato" } },
  { href: "/folha", label: "Pagamento e salários", short: "Salários", icon: HandCoins, area: "folha" },
  { href: "/procedimentos", label: "Procedimentos", icon: Sparkles, area: "procedimentos", hiddenForSupport: true },
  { href: "/estoque", label: "Estoque", icon: Package, area: "estoque", hiddenForSupport: true },
  { href: "/compras", label: "Compras", icon: ShoppingCart, area: "compras" },
  { href: "/fornecedores", label: "Fornecedores", icon: Truck, area: "fornecedores", hiddenForSupport: true },
  { href: "/financeiro", label: "Financeiro", icon: Wallet, area: "financeiro" },
  { href: "/contas", label: "Contas da empresa", short: "Contas", icon: Landmark, area: "contas" },
  { href: "/avisos", label: "Avisos", icon: Megaphone },
  { href: "/pendencias", label: "Pendências", icon: ClipboardCheck },
  { href: "/perfil", label: "Meu perfil", icon: UserRound },
  { href: "/equipe", label: "Equipe", icon: UserCog, releaseOnly: true },
  { href: "/integridade", label: "Integridade", icon: ShieldCheck, area: "integridade" },
  { href: "/lixeira", label: "Lixeira", icon: Trash2, area: "lixeira" },
  { href: "/acessos", label: "Acessos", icon: Fingerprint, releaseOnly: true },
  { href: "/configuracoes", label: "Configurações", icon: Settings, area: "configuracoes" },
];

const BOTTOM_NAV = ["/dashboard", "/agenda", "/chat", "/avisos"];
const BOTTOM_NAV_SUPPORT = ["/dashboard", "/pendencias", "/compras", "/avisos"];

function FullScreen({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</div>;
}

export function Brand({ name }: { name?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <div className="min-w-0 leading-tight">
        <p className="truncate font-heading font-semibold">{name ?? BRAND.name}</p>
        {name && <p className="truncate text-[11px] text-muted-foreground">{BRAND.short}</p>}
      </div>
    </div>
  );
}

/** Porteiro da area logada: resolve sessao, redireciona quem nao pode entrar e monta a navegacao. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, profile, clinic, member, permissions, loading } = useAuth();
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
    // `loading` cobre as permissoes: sem elas a pessoa veria so o basico por um instante (e cairia na tela errada).
    if (loading || !user || !profile || !clinic || !member || !member.active) return null;
    return {
      uid: user.uid,
      name: member.name,
      email: member.email,
      clinicId: profile.clinicId,
      clinic,
      role: member.role,
      jobTitle: member.jobTitle,
      isAdmin: hasManagement(permissions, member.role),
      canRelease: member.role === "admin",
      commissionPct: member.commissionPct ?? 0,
      permissions,
      can: (area) => canAccess(permissions, member.role, area),
      base: `clinics/${profile.clinicId}`,
    };
  }, [user, profile, clinic, member, permissions, loading]);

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

  if (!session) return <BrandSplash />;

  return (
    <SessionProvider session={session}>
      <IdleGuard />
      {/* Conta nova da equipe so entra com o e-mail confirmado; quem ja usava o sistema ve apenas o aviso (ConfirmEmailBanner). */}
      <EmailConfirmationGate strict={!!user && createdAfterStaffCutoff(user)}>
        <SecurityGate>
          <Chrome>{children}</Chrome>
        </SecurityGate>
      </EmailConfirmationGate>
    </SessionProvider>
  );
}

/**
 * Contadores do menu, por rota. Cada um so e lido por quem pode abrir a area (permissoes por funcao); o acesso "apoio" nao le
 * pedidos, fichas nem conversas (as regras do banco impedem).
 */
function useBadges(): { badges: Record<string, number>; overdue: { count: number; oldest?: string; total: number } } {
  const { base, uid, role, isAdmin, can } = useSession();
  // Quem registra pagamentos (ou cuida do financeiro) ve quantos atendimentos concluidos ainda nao foram pagos.
  const payments = useUnpaidAppointments(can("pagamentos") || can("financeiro"));
  const notices = useList<Notice>(`${base}/notices`);
  const requests = useList<BookingRequest>(can("solicitacoes") ? `${base}/bookingRequests` : null, { orderBy: "status", equalTo: "novo" });
  const intakes = useList<IntakeLink>(can("clientes") ? `${base}/intakeLinks` : null, { orderBy: "status", equalTo: "preenchido" });
  const chats = useList<ChatThread>(can("conversas") ? `${base}/chats` : null);
  const reviews = useList<ReviewLink>(can("avaliacoes") ? `${base}/reviewLinks` : null, { orderBy: "status", equalTo: "respondido" });
  const waiting = useList<WaitlistEntry>(can("espera") ? `${base}/waitlist` : null, { orderBy: "status", equalTo: "aguardando" });
  // Orcamentos aprovados pelo cliente que ainda esperam horario.
  const approvedQuotes = useList<Quote>(can("orcamentos") ? `${base}/quotes` : null, { orderBy: "status", equalTo: "aprovado" });
  // Pendencias dirigidas a mim que ainda nao confirmei ("Estou ciente"): todo mundo da equipe le as proprias.
  const mine = useList<Pending>(`${base}/pendings/${uid}`);
  // Contas da empresa (area de gestao): atrasadas ou vencendo em ate 3 dias.
  const seesBills = can("contas");
  const bills = useList<Bill>(seesBills ? `${base}/bills` : null);
  const billPayments = useList<BillPayment>(seesBills ? `${base}/billPayments` : null, { orderBy: "month", startAt: shiftMonth(todayISO().slice(0, 7), -4) });
  const billAlerts = seesBills ? billAttention(bills.data, billPayments.data, todayISO()) : { overdue: [], soon: [] };
  // Aprovacao do administrador: pedidos para eu decidir e aprovados prontos para eu concluir.
  const approvals = useApprovals().groups;
  // Retornos que ja podem (ou estao quase podendo) ser marcados e ainda nao tem data. O profissional ve so os dos proprios atendimentos.
  const returns = usePendingReturns(can("retornos"));
  const returnsToBook = returns.data.filter((item) => (role !== "profissional" || item.professionalId === uid) && returnNeedsAttention(item, todayISO())).length;
  return {
    badges: {
      "/retornos": returnsToBook,
      "/aprovacoes": approvals.toDecide.length + approvals.toRun.length,
      "/pendencias": mine.data.filter((pending) => !pending.ackAt).length,
      "/avisos": notices.data.filter((notice) => noticeVisible(notice, uid, isAdmin) && !notice.readBy?.[uid]).length,
      "/solicitacoes": requests.data.length,
      "/espera": waiting.data.length,
      "/orcamentos": approvedQuotes.data.length,
      "/avaliacoes": reviews.data.filter((item) => (item.response?.rating ?? 5) <= 3 && !item.handled).length,
      "/clientes": intakes.data.length,
      "/conversas": chats.data.filter((thread) => (thread.unreadStaff ?? 0) > 0).length,
      "/pagamentos": payments.unpaid.length,
      "/inadimplencias": can("financeiro") ? payments.overdue.length : 0,
      "/contas": billAlerts.overdue.length + billAlerts.soon.length,
    },
    // Inadimplencia: concluidos de dias anteriores sem pagamento registrado. O alerta e so de quem cuida do financeiro.
    overdue: {
      count: can("financeiro") ? payments.overdue.length : 0,
      oldest: payments.overdue[0]?.date,
      total: payments.overdue.reduce((sum, item) => sum + amountRemaining(item), 0),
    },
  };
}

const NAV_OPEN_KEY = "fmrt-nav-open";

function NavLinks({ items, badges, onNavigate }: { items: NavItem[]; badges: Record<string, number>; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { role } = useSession();
  // O que a pessoa abriu/fechou fica guardado neste aparelho; sem escolha, abre o grupo da tela atual e o de Atendimento.
  const [stored, setStored] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(window.localStorage.getItem(NAV_OPEN_KEY) ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const grouped = new Set(NAV_GROUPS.flatMap((group) => group.hrefs));

  const link = ({ href, label, labels, icon: Icon }: NavItem) => (
    <Link
      key={href}
      href={href}
      onClick={onNavigate}
      aria-current={isActive(href) ? "page" : undefined}
      className={cn(
        "group/nav flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground",
        isActive(href) && "bg-primary/10 font-semibold text-foreground hover:bg-primary/10 dark:bg-primary/15 dark:hover:bg-primary/15",
      )}
    >
      <Icon className={cn("size-4.5 shrink-0 transition-colors group-hover/nav:text-primary", isActive(href) && "text-primary")} />
      <span className="flex-1 truncate">{labels?.[role] ?? label}</span>
      {(badges[href] ?? 0) > 0 && (
        <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4.5 font-semibold text-primary-foreground">{badges[href]}</span>
      )}
    </Link>
  );

  return (
    <nav className="grid gap-0.5">
      {items.filter((item) => !grouped.has(item.href)).map(link)}
      {NAV_GROUPS.map((group) => {
        const groupItems = items.filter((item) => group.hrefs.includes(item.href));
        if (groupItems.length === 0) return null;
        const open = stored[group.id] ?? (group.id === "atendimento" || groupItems.some((item) => isActive(item.href)));
        const pending = groupItems.reduce((sum, item) => sum + (badges[item.href] ?? 0), 0);
        return (
          <div key={group.id} className="mt-3">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => {
                const next = { ...stored, [group.id]: !open };
                setStored(next);
                storePreference(NAV_OPEN_KEY, JSON.stringify(next));
              }}
              className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground/80 uppercase transition-colors hover:text-foreground"
            >
              <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
              <span className="flex-1 truncate text-left">{group.label}</span>
              {!open && pending > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4.5 font-semibold tracking-normal text-primary-foreground normal-case">{pending}</span>
              )}
            </button>
            {open && <div className="grid gap-0.5">{groupItems.map(link)}</div>}
          </div>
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
  const { theme, setTheme } = useTheme();
  const { member } = useAuth();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="rounded-full" aria-label="Menu do usuário">
          <UserAvatar uid={session.uid} name={session.name} avatar={member?.avatar} />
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
        <DropdownMenuItem asChild>
          <Link href="/perfil">
            <UserRound /> Meu perfil
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Aparência</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light">
            <Sun /> Claro
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon /> Escuro
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor /> Automático
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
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
  const [searchOpen, setSearchOpen] = useState(false);
  const router = useRouter();
  const support = session.role === "apoio";
  // O basico (sem `area`) e de todos; o resto so aparece se o administrador liberou a area para a funcao da pessoa.
  const items = NAV.filter(
    (item) =>
      (!item.adminOnly || session.isAdmin) &&
      (!item.releaseOnly || session.canRelease) &&
      (!item.area || session.can(item.area)) &&
      (!item.roles || item.roles.includes(session.role)) &&
      !(support && item.hiddenForSupport),
  );
  const bottomHrefs = support ? BOTTOM_NAV_SUPPORT : BOTTOM_NAV;
  const bottomItems = bottomHrefs.flatMap((href) => items.filter((item) => item.href === href));
  const moreBadge = items.some((item) => !bottomHrefs.includes(item.href) && (badges[item.href] ?? 0) > 0);
  // Rota existente mas fora do acesso do usuario (ex.: apoio abrindo /agenda pelo endereco).
  const current = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const restricted = !!current && !items.includes(current);

  // Primeira tela da sessao: recepcao e profissionais caem na agenda; a gestao no Inicio. So no primeiro acesso: depois, "Inicio" vai para o Inicio.
  useEffect(() => {
    if (window.sessionStorage.getItem("fmrt-landed")) return;
    window.sessionStorage.setItem("fmrt-landed", "1");
    const home = homeFor(session.role);
    if (pathname === "/dashboard" && home !== "/dashboard" && items.some((item) => item.href === home)) router.replace(home);
    // `items` so muda quando as permissoes mudam; a primeira tela e escolhida uma unica vez por sessao.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, session.role, router]);

  // Busca geral: Ctrl+K (ou Cmd+K) em qualquer tela.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex flex-1">
      <SessionTracker />
      {session.isAdmin && <PublicBookingSync />}
      {session.role !== "apoio" && <ConfirmationSync />}
      {session.role !== "apoio" && <AccountClientSync />}
      {!support && <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} screens={items.map(({ href, label, labels, icon }) => ({ href, label: labels?.[session.role] ?? label, icon }))} />}
      {/* Desktop e tablet deitado: menu lateral fixo */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-5 overflow-hidden border-r border-border/70 bg-menu px-3 py-4 lg:flex">
        <FlowerWatermark className="-bottom-28 -left-32 -z-10 size-96 text-leaf opacity-[0.1] dark:opacity-[0.08]" />
        <div className="px-2">
          <Brand name={session.clinic.name} />
        </div>
        <div className="rolagem-fina -mr-2 flex-1 overflow-y-auto pr-2">
          <NavLinks items={items} badges={badges} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border/60 bg-background/80 px-3 backdrop-blur-md sm:px-6">
          <div className="min-w-0 flex-1 lg:hidden">
            <Brand name={session.clinic.name} />
          </div>
          <div className="hidden flex-1 lg:block" />
          <OfflineBadge />
          {!support && (
            <Button variant="ghost" size="sm" onClick={() => setSearchOpen(true)} aria-label="Buscar (Ctrl+K)" className="h-8 rounded-full bg-foreground/5 px-3 text-muted-foreground hover:bg-foreground/10 hover:text-foreground">
              <Search /> <span className="hidden sm:inline">Buscar</span>
              <kbd className="hidden rounded-md bg-background/80 px-1.5 text-[10px] md:inline">Ctrl K</kbd>
            </Button>
          )}
          <NotificationsBell />
          <UserMenu />
        </header>

        <ConfirmEmailBanner />

        {(badges["/pendencias"] ?? 0) > 0 && pathname !== "/pendencias" && (
          <Link
            href="/pendencias"
            className="flex items-start gap-2 border-b border-warning/40 bg-warning/15 px-3 py-2 text-sm font-medium hover:bg-warning/25 sm:items-center sm:px-4"
          >
            <BellRing className="mt-0.5 size-4 shrink-0 sm:mt-0" />
            <span className="min-w-0 flex-1 break-words">
              Você tem {badges["/pendencias"]} {badges["/pendencias"] === 1 ? "pendência" : "pendências"} para confirmar.
            </span>
            <span className="shrink-0 underline underline-offset-4">Ver agora</span>
          </Link>
        )}

        {overdue.count > 0 && pathname !== "/inadimplencias" && pathname !== "/pagamentos" && (
          <Link
            href="/inadimplencias"
            className="flex items-start gap-2 border-b border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium hover:bg-destructive/15 sm:items-center sm:px-4"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive sm:mt-0" />
            <span className="min-w-0 flex-1 break-words">
              Pagamento em aberto: {overdue.count} atendimento(s) concluído(s) sem pagamento registrado ({formatMoney(overdue.total)}). O mais antigo é do dia{" "}
              {overdue.oldest?.split("-").reverse().slice(0, 2).join("/")}. Verifique com a equipe.
            </span>
            <span className="shrink-0 underline underline-offset-4">Ver</span>
          </Link>
        )}

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-3 pb-24 sm:p-6 sm:pb-24 lg:px-8 lg:pb-10">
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
        className="fm-bottom-nav fixed inset-x-0 bottom-0 z-30 grid border-t border-border/60 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        style={{ gridTemplateColumns: `repeat(${bottomItems.length + 1}, minmax(0, 1fr))` }}
      >
        {bottomItems.map(({ href, label, short, labels, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[10px] font-medium text-muted-foreground [overflow-wrap:anywhere] min-[360px]:text-[11px]",
                active && "font-semibold text-foreground",
              )}
            >
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-primary/12 text-primary dark:bg-primary/20")}>
                <Icon className="size-5" />
              </span>
              {labels?.[session.role] ?? short ?? label}
              {(badges[href] ?? 0) > 0 && <span className="absolute top-1.5 left-1/2 ml-2 size-2 rounded-full bg-primary" />}
            </Link>
          );
        })}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger className="relative flex h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[10px] font-medium text-muted-foreground min-[360px]:text-[11px]">
            <span className="flex h-7 w-12 items-center justify-center rounded-full">
              <Menu className="size-5" />
            </span>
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
