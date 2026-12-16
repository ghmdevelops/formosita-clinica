/**
 * Cadastro em andamento: o intervalo entre o login existir (Google ou e-mail) e o perfil da pessoa ser gravado no banco. Enquanto ele
 * dura, o `AuthProvider` continua "carregando", para as telas esperarem em vez de mandar a pessoa para "Concluir cadastro" por um
 * instante (o que fazia a tela piscar), e a atualizacao automatica do sistema espera (a tela nao recarrega no meio do cadastro).
 */
import { holdUpdates } from "./app-update";

let pending = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Marca o inicio de um cadastro e devolve a funcao que marca o fim (pode ser chamada mais de uma vez sem efeito). */
export function beginSignup(): () => void {
  pending += 1;
  const release = holdUpdates();
  emit();
  let finished = false;
  return () => {
    if (finished) return;
    finished = true;
    pending -= 1;
    release();
    emit();
  };
}

export const signupPending = (): boolean => pending > 0;

export function subscribeSignup(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
