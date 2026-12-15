"use client";

import { RouteError } from "@/components/route-error";

/** Erro numa tela do portal do cliente: o topo continua; so o conteudo vira a tela amigavel. */
export default function PortalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError {...props} inline />;
}
