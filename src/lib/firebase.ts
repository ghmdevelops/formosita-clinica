import { getApps, initializeApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getDatabase, type Database } from "firebase/database";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let services: { auth: Auth; db: Database } | undefined;

/** Inicializacao preguicosa: so roda no navegador, dentro de efeitos e handlers. */
export function firebase() {
  if (!services) {
    if (!config.apiKey || !config.databaseURL) {
      throw new Error("Firebase não configurado: copie .env.example para .env.local e preencha as chaves.");
    }
    const app = getApps()[0] ?? initializeApp(config);
    const auth = getAuth(app);
    // Os e-mails do Firebase (confirmar o e-mail, redefinir a senha) saem em portugues.
    auth.languageCode = "pt-BR";
    services = { auth, db: getDatabase(app) };
  }
  return services;
}

const AUTH_ERRORS: Record<string, string> = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/user-disabled": "Este usuário foi desativado.",
  "auth/email-already-in-use": "Já existe uma conta com este e-mail.",
  "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
  "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  "auth/network-request-failed": "Sem conexão com o servidor. Verifique a internet.",
  "auth/configuration-not-found":
    "O Firebase Authentication não está ativado neste projeto. Ative o provedor E-mail/senha no console do Firebase.",
  "auth/operation-not-allowed": "Este tipo de login não está ativado no console do Firebase (Authentication → Método de login).",
  "auth/popup-closed-by-user": "O login com Google foi cancelado.",
  "auth/cancelled-popup-request": "O login com Google foi cancelado.",
  "auth/popup-blocked": "O navegador bloqueou a janela do Google. Libere pop-ups para este site e tente de novo.",
  "auth/unauthorized-domain": "Este endereço não está autorizado no Firebase (Authentication → Configurações → Domínios autorizados).",
  "auth/account-exists-with-different-credential": "Já existe uma conta com este e-mail usando outro tipo de login.",
  PERMISSION_DENIED: "Você não tem permissão para esta operação.",
};

export function errorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  if (AUTH_ERRORS[code]) return AUTH_ERRORS[code];
  if (error instanceof Error) {
    if (/permission[_ ]denied/i.test(error.message)) return AUTH_ERRORS.PERMISSION_DENIED;
    return error.message;
  }
  return "Algo deu errado. Tente novamente.";
}
