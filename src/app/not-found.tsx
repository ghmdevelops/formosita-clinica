import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, whatsappUrl } from "@/lib/brand";

export const metadata = { title: "Página não encontrada", robots: { index: false, follow: false } };

/** 404 com a cara do site: em vez da tela padrao, leva a pessoa de volta para onde ela queria ir. */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-linear-to-br from-[oklch(0.5_0.18_355)] to-[oklch(0.27_0.09_345)] px-6 py-16 text-center text-white">
      <Image src="/icons/icon-192.png" alt="" width={64} height={64} priority className="rounded-2xl shadow-lg shadow-black/20" />
      <p className="mt-6 text-sm font-semibold tracking-[0.18em] uppercase text-white/75">Erro 404</p>
      <h1 className="mt-2 max-w-xl font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Não encontramos esta página</h1>
      <p className="mt-3 max-w-md text-white/80">
        O endereço pode ter mudado ou estar incompleto. Escolha para onde quer ir: o {BRAND.short} continua aqui para você.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button size="lg" className="h-12 bg-white px-6 text-base text-[oklch(0.35_0.12_350)] hover:bg-white/90" asChild>
          <Link href="/agendar">Agendar consulta</Link>
        </Button>
        <Button size="lg" variant="outline" className="h-12 border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white" asChild>
          <Link href="/login">Entrar</Link>
        </Button>
        <Button size="lg" variant="ghost" className="h-12 px-6 text-base text-white hover:bg-white/10 hover:text-white" asChild>
          <Link href="/">Página inicial</Link>
        </Button>
      </div>
      <a href={whatsappUrl("Olá! Tentei abrir uma página do site e não consegui.")} target="_blank" rel="noreferrer" className="mt-8 text-sm text-white/75 underline underline-offset-4 hover:text-white">
        Precisa de ajuda? Fale com a clínica no WhatsApp {CLINIC.phone}
      </a>
    </main>
  );
}
