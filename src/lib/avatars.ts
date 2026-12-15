/**
 * Avatares prontos (sem foto), no estilo minimalista: fundo suave e o desenho na mesma cor, mais escura. O id guardado em
 * `Member.avatar` e `Account.avatar` e "desenho.tom" (ex.: "leaf.sage"); as regras do banco aceitam ate 20 letras, e o maior
 * id possivel ("stethoscope.stone") tem 17. As cores ficam em globals.css (`.fm-av-*`). Os ids antigos (rosa, coracao...) ainda valem.
 */

export const AVATAR_TONES = [
  { id: "marca", label: "Verde da marca" },
  { id: "sage", label: "Sálvia" },
  { id: "moss", label: "Musgo" },
  { id: "teal", label: "Verde-água" },
  { id: "sky", label: "Céu" },
  { id: "iris", label: "Lavanda" },
  { id: "rose", label: "Rosé" },
  { id: "clay", label: "Argila" },
  { id: "sand", label: "Areia" },
  { id: "stone", label: "Pedra" },
  { id: "ink", label: "Grafite" },
] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number]["id"];

/** Desenhos de linha fina (icones). Seis por linha no seletor, agrupados por assunto. */
export const AVATAR_ICONS = [
  { id: "sparkles", label: "Brilho" },
  { id: "wand", label: "Varinha" },
  { id: "brush", label: "Pincel" },
  { id: "palette", label: "Paleta" },
  { id: "scissors", label: "Tesoura" },
  { id: "spray", label: "Spray" },
  { id: "droplet", label: "Gota" },
  { id: "stethoscope", label: "Saúde" },
  { id: "syringe", label: "Seringa" },
  { id: "heart", label: "Coração" },
  { id: "eye", label: "Olhar" },
  { id: "smile", label: "Sorriso" },
  { id: "leaf", label: "Folha" },
  { id: "sprout", label: "Broto" },
  { id: "clover", label: "Trevo" },
  { id: "flower", label: "Flor" },
  { id: "feather", label: "Pena" },
  { id: "shell", label: "Concha" },
  { id: "sun", label: "Sol" },
  { id: "moon", label: "Lua" },
  { id: "cloud", label: "Nuvem" },
  { id: "rainbow", label: "Arco-íris" },
  { id: "snowflake", label: "Floco" },
  { id: "flame", label: "Chama" },
  { id: "star", label: "Estrela" },
  { id: "gem", label: "Gema" },
  { id: "crown", label: "Coroa" },
  { id: "ribbon", label: "Laço" },
  { id: "gift", label: "Presente" },
  { id: "camera", label: "Câmera" },
  { id: "mountain", label: "Montanha" },
  { id: "waves", label: "Ondas" },
  { id: "bird", label: "Pássaro" },
  { id: "cat", label: "Gato" },
  { id: "cherry", label: "Cereja" },
  { id: "citrus", label: "Limão" },
] as const;
export type AvatarIconId = (typeof AVATAR_ICONS)[number]["id"];

/** Formas geometricas simples (ainda mais minimalistas que os icones). */
export const AVATAR_SHAPES = [
  { id: "anel", label: "Anel" },
  { id: "meia", label: "Meia-lua" },
  { id: "pontos", label: "Pontos" },
  { id: "arco", label: "Arco" },
  { id: "listras", label: "Listras" },
  { id: "ondas", label: "Ondas" },
  { id: "duo", label: "Dupla" },
  { id: "losango", label: "Losango" },
] as const;
export type AvatarShapeId = (typeof AVATAR_SHAPES)[number]["id"];

export type AvatarSpec =
  | { kind: "icon"; name: AvatarIconId; tone: AvatarTone }
  | { kind: "shape"; name: AvatarShapeId; tone: AvatarTone }
  | { kind: "initials"; name: "iniciais"; tone: AvatarTone };

/** Ids da primeira versao (cores fortes): continuam valendo, agora no tom suave equivalente. */
const LEGACY: Record<string, string> = {
  rosa: "sparkles.rose",
  coracao: "heart.rose",
  flor: "flower.iris",
  estrela: "star.sand",
  folha: "leaf.sage",
  gema: "gem.iris",
  sol: "sun.clay",
  lua: "moon.sky",
  sorriso: "smile.sky",
  coroa: "crown.sand",
  gota: "droplet.teal",
  saude: "stethoscope.teal",
};

const TONE_IDS = new Set<string>(AVATAR_TONES.map((tone) => tone.id));
const ICON_IDS = new Set<string>(AVATAR_ICONS.map((icon) => icon.id));
const SHAPE_IDS = new Set<string>(AVATAR_SHAPES.map((shape) => shape.id));

export const avatarId = (name: string, tone: AvatarTone): string => `${name}.${tone}`;

/** Le o id guardado e devolve o desenho e o tom; undefined se nao for um avatar pronto (foto ou iniciais). */
export function parseAvatar(id?: string | null): AvatarSpec | undefined {
  if (!id) return undefined;
  const [name, tone] = (LEGACY[id] ?? id).split(".");
  if (!name || !tone || !TONE_IDS.has(tone)) return undefined;
  if (name === "iniciais") return { kind: "initials", name, tone: tone as AvatarTone };
  if (ICON_IDS.has(name)) return { kind: "icon", name: name as AvatarIconId, tone: tone as AvatarTone };
  if (SHAPE_IDS.has(name)) return { kind: "shape", name: name as AvatarShapeId, tone: tone as AvatarTone };
  return undefined;
}

const LABELS = new Map<string, string>([
  ["iniciais", "Iniciais"],
  ...AVATAR_ICONS.map((icon) => [icon.id, icon.label] as [string, string]),
  ...AVATAR_SHAPES.map((shape) => [shape.id, shape.label] as [string, string]),
]);
export const avatarLabel = (name: string): string => LABELS.get(name) ?? name;
