export const BRAND = {
  name: "Formosita - Centro de Estética",
  short: "Formosita",
  /** Frase curta usada na pagina inicial, no login e na imagem de compartilhamento. */
  tagline: "Sua beleza com hora marcada.",
  /** Descricao para buscadores e para o texto que aparece ao compartilhar o link. */
  description:
    "Agende seu procedimento de estética online em minutos: escolha o dia, veja só os horários livres, acompanhe seu histórico e converse com a clínica pelo chat. Sem ligação e sem fila.",
  title: "Formosita - Centro de Estética | Agende online em minutos",
  keywords: [
    "centro de estética",
    "clínica de estética",
    "agendar procedimento estético",
    "agendamento online",
    "limpeza de pele",
    "tratamentos estéticos",
    "estética facial e corporal",
    "Formosita",
  ],
} as const;

/** Endereco publico do site (defina NEXT_PUBLIC_APP_URL em producao). */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3100").replace(/\/$/, "");

/** Dados da clinica (modo de uma clinica so). Aparecem na pagina inicial, na politica de privacidade e nos dados para buscadores. */
export const CLINIC = {
  street: "R. Cesário Dau, 573",
  district: "Jardim Maria Rosa",
  city: "Taboão da Serra",
  state: "SP",
  zip: "06763-080",
  phone: "(11) 98533-2879",
  phoneDigits: "5511985332879",
} as const;

export const CLINIC_ADDRESS = `${CLINIC.street} - ${CLINIC.district}, ${CLINIC.city} - ${CLINIC.state}, ${CLINIC.zip}`;
export const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${BRAND.name} ${CLINIC_ADDRESS}`)}`;
export const whatsappUrl = (text?: string): string => `https://wa.me/${CLINIC.phoneDigits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Versao da politica de privacidade aceita no cadastro (registrada junto com o consentimento). */
export const POLICY_VERSION = "2026-12";
