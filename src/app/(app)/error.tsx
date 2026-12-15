"use client";

import { RouteError } from "@/components/route-error";

/** Erro numa tela da area da equipe: o menu e o topo continuam; so o conteudo vira a tela amigavel. */
export default function AppError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError {...props} inline />;
}
