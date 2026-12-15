"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/auth-provider";

/**
 * Faz a tela de abertura do app instalado (components/boot-splash.tsx) sumir: quando o login e os dados da clinica terminam de carregar
 * (dois quadros depois, para a tela de verdade ja estar desenhada por baixo) ou, no maximo, em 7 segundos, mesmo que algo demore. O
 * esmaecer e o `visibility` ficam no CSS (`html[data-boot="done"]`). No navegador comum a abertura nem aparece; marcar nao muda nada.
 */
export function BootSplashGate() {
  const { loading } = useAuth();
  useEffect(() => {
    const done = () => document.documentElement.setAttribute("data-boot", "done");
    if (!loading) {
      const frame = requestAnimationFrame(() => requestAnimationFrame(done));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(done, 7000);
    return () => clearTimeout(timer);
  }, [loading]);
  return null;
}
