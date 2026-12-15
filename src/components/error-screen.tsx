"use client";

import { Check, Copy, Home, RefreshCw, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

/**
 * Tela de erro amigavel (no lugar da tela generica do Next.js): explica sem susto, oferece tentar de novo, recarregar ou voltar ao
 * inicio e mostra o codigo do erro para a equipe tecnica achar o registro. `plain`: versao sem o roteador do Next (usada no erro
 * da pagina inteira, onde o resto do sistema nem carregou). `inline`: dentro de uma tela que ja tem menu e <main> (area logada e portal).
 */
export function ErrorScreen({ digest, onRetry, plain = false, inline = false }: { digest?: string; onRetry?: () => void; plain?: boolean; inline?: boolean }) {
  // Sem toast: no erro da pagina inteira o sistema de avisos nem carregou.
  const [copied, setCopied] = useState(false);
  async function copyCode() {
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
      setCopied(true);
    } catch {
      // o codigo esta na tela: da para anotar
    }
  }

  const Root = inline ? "div" : "main";
  return (
    <Root className={inline ? "flex flex-col items-center justify-center gap-7 px-4 py-14 text-center" : "flex flex-1 flex-col items-center justify-center gap-7 p-6 text-center"}>
      <span className="relative grid place-items-center">
        <span aria-hidden className="fm-glow absolute size-56 rounded-full" />
        <BrandMark className="relative size-20 shadow-lg shadow-primary/20" />
      </span>
      <div className="grid max-w-md gap-2">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance">Algo deu errado por aqui</h1>
        <p className="text-muted-foreground">
          Não foi culpa sua. O erro foi registrado e a equipe técnica é avisada. Muitas vezes basta tentar de novo; se não resolver, recarregue a página ou volte ao início.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {onRetry && (
          <Button size="lg" className="rounded-full px-6" onClick={onRetry}>
            <RotateCcw /> Tentar de novo
          </Button>
        )}
        <Button size="lg" variant="outline" className="rounded-full px-5" onClick={() => window.location.reload()}>
          <RefreshCw /> Recarregar a página
        </Button>
        {plain ? (
          <Button size="lg" variant="ghost" className="rounded-full px-5" asChild>
            {/* Aqui o roteador do Next pode ser a causa do erro: navegacao completa de proposito. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">
              <Home /> Ir para o início
            </a>
          </Button>
        ) : (
          <Button size="lg" variant="ghost" className="rounded-full px-5" asChild>
            <Link href="/">
              <Home /> Ir para o início
            </Link>
          </Button>
        )}
      </div>
      {digest && (
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
          Se continuar, fale com a administração e informe o código:
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{digest}</code>
          <Button variant="ghost" size="icon-xs" aria-label={copied ? "Código copiado" : "Copiar o código do erro"} onClick={copyCode}>
            {copied ? <Check /> : <Copy />}
          </Button>
        </p>
      )}
    </Root>
  );
}
