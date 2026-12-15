"use client";

import { RouteError } from "@/components/route-error";

/** Erro inesperado numa tela do site ou do login: tela amigavel no lugar da tela generica do Next.js. */
export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError {...props} />;
}
