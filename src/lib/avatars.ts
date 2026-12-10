/** Avatares prontos (sem foto): cor de fundo + simbolo. O id fica em `Member.avatar`. */
export interface AvatarPreset {
  id: string;
  label: string;
  /** Classes de cor (fundo e texto). */
  className: string;
  /** Nome do icone (lucide) renderizado pelo componente. */
  icon: "sparkles" | "heart" | "flower" | "star" | "leaf" | "gem" | "sun" | "moon" | "smile" | "crown" | "droplet" | "stethoscope";
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: "rosa", label: "Rosa", className: "bg-pink-500 text-white", icon: "sparkles" },
  { id: "coracao", label: "Coração", className: "bg-rose-500 text-white", icon: "heart" },
  { id: "flor", label: "Flor", className: "bg-fuchsia-500 text-white", icon: "flower" },
  { id: "estrela", label: "Estrela", className: "bg-amber-500 text-white", icon: "star" },
  { id: "folha", label: "Folha", className: "bg-emerald-600 text-white", icon: "leaf" },
  { id: "gema", label: "Gema", className: "bg-violet-600 text-white", icon: "gem" },
  { id: "sol", label: "Sol", className: "bg-orange-500 text-white", icon: "sun" },
  { id: "lua", label: "Lua", className: "bg-indigo-600 text-white", icon: "moon" },
  { id: "sorriso", label: "Sorriso", className: "bg-sky-500 text-white", icon: "smile" },
  { id: "coroa", label: "Coroa", className: "bg-yellow-600 text-white", icon: "crown" },
  { id: "gota", label: "Gota", className: "bg-cyan-600 text-white", icon: "droplet" },
  { id: "saude", label: "Saúde", className: "bg-teal-600 text-white", icon: "stethoscope" },
];

export const avatarPreset = (id?: string): AvatarPreset | undefined => AVATAR_PRESETS.find((item) => item.id === id);
