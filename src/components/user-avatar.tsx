"use client";

import {
  Bird,
  Brush,
  Camera,
  Cat,
  Cherry,
  Citrus,
  Cloud,
  Clover,
  Crown,
  Droplet,
  Eye,
  Feather,
  Flame,
  Flower2,
  Gem,
  Gift,
  Heart,
  Leaf,
  Moon,
  Mountain,
  Palette,
  Rainbow,
  Ribbon,
  Scissors,
  Shell,
  Smile,
  Snowflake,
  Sparkles,
  SprayCan,
  Sprout,
  Star,
  Stethoscope,
  Sun,
  Syringe,
  WandSparkles,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "@/components/auth-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useValue } from "@/hooks/use-realtime";
import { parseAvatar, type AvatarIconId, type AvatarShapeId, type AvatarSpec } from "@/lib/avatars";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export const AVATAR_ICON_COMPONENTS: Record<AvatarIconId, LucideIcon> = {
  sparkles: Sparkles,
  wand: WandSparkles,
  brush: Brush,
  palette: Palette,
  scissors: Scissors,
  spray: SprayCan,
  droplet: Droplet,
  stethoscope: Stethoscope,
  syringe: Syringe,
  heart: Heart,
  eye: Eye,
  smile: Smile,
  leaf: Leaf,
  sprout: Sprout,
  clover: Clover,
  flower: Flower2,
  feather: Feather,
  shell: Shell,
  sun: Sun,
  moon: Moon,
  cloud: Cloud,
  rainbow: Rainbow,
  snowflake: Snowflake,
  flame: Flame,
  star: Star,
  gem: Gem,
  crown: Crown,
  ribbon: Ribbon,
  gift: Gift,
  camera: Camera,
  mountain: Mountain,
  waves: Waves,
  bird: Bird,
  cat: Cat,
  cherry: Cherry,
  citrus: Citrus,
};

/** Formas geometricas de linha fina, na cor do avatar (viewBox 24x24). */
function ShapeGlyph({ shape, className }: { shape: AvatarShapeId; className?: string }) {
  const lines = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      {shape === "anel" && <circle cx="12" cy="12" r="6.5" {...lines} />}
      {shape === "meia" && (
        <>
          <path d="M5.5 12a6.5 6.5 0 0 1 13 0z" fill="currentColor" />
          <path d="M5.5 12a6.5 6.5 0 0 0 13 0" {...lines} />
        </>
      )}
      {shape === "pontos" && (
        <g fill="currentColor">
          <circle cx="7.5" cy="15.5" r="1.7" />
          <circle cx="12" cy="8.5" r="1.7" />
          <circle cx="16.5" cy="15.5" r="1.7" />
        </g>
      )}
      {shape === "arco" && (
        <>
          <path d="M4.5 16.5a7.5 7.5 0 0 1 15 0" {...lines} />
          <path d="M8.5 16.5a3.5 3.5 0 0 1 7 0" {...lines} />
        </>
      )}
      {shape === "listras" && <path d="M6 8h12M6 12h8M6 16h10" {...lines} />}
      {shape === "ondas" && <path d="M4 10c2.5-3 5.5-3 8 0s5.5 3 8 0M4 15c2.5-3 5.5-3 8 0s5.5 3 8 0" {...lines} />}
      {shape === "duo" && (
        <>
          <circle cx="9.5" cy="12" r="4.8" {...lines} />
          <circle cx="14.5" cy="12" r="4.8" {...lines} />
        </>
      )}
      {shape === "losango" && <path d="M12 5l7 7-7 7-7-7z" {...lines} />}
    </svg>
  );
}

/** Desenho de um avatar pronto (sem foto), no tamanho do pai. `name` so serve ao avatar de iniciais. */
export function PresetFace({ spec, name, className }: { spec: AvatarSpec; name?: string; className?: string }) {
  const Icon = spec.kind === "icon" ? AVATAR_ICON_COMPONENTS[spec.name] : null;
  return (
    <span className={cn("fm-av flex size-full items-center justify-center rounded-full", `fm-av-${spec.tone}`, className)}>
      {Icon ? <Icon className="size-[46%]" strokeWidth={1.6} /> : spec.kind === "shape" ? <ShapeGlyph shape={spec.name} className="size-[58%]" /> : <span className="font-semibold">{initials(name ?? "")}</span>}
    </span>
  );
}

/** O rosto: a foto (se tiver), senao o desenho escolhido, senao as iniciais. Sem acesso ao banco: quem chama entrega os dados. */
export function AvatarFace({ name, avatar, photo, className }: { name: string; avatar?: string; photo?: string | null; className?: string }) {
  const spec = parseAvatar(avatar);
  return (
    <Avatar className={className}>
      {photo && <AvatarImage src={photo} alt={`Foto de ${name}`} />}
      <AvatarFallback className={cn("p-0 text-xs font-semibold", !spec && "bg-primary text-primary-foreground")}>{spec ? <PresetFace spec={spec} name={name} /> : initials(name)}</AvatarFallback>
    </Avatar>
  );
}

/**
 * Avatar de um funcionario (area da equipe). `photo` pode ser informada quando ja foi lida; sem ela, le `memberPhotos/{uid}`.
 */
export function UserAvatar({ uid, name, avatar, photo, className }: { uid: string; name: string; avatar?: string; photo?: string | null; className?: string }) {
  const { base } = useSession();
  const stored = useValue<string>(photo === undefined ? `${base}/memberPhotos/${uid}` : null).data;
  return <AvatarFace name={name} avatar={avatar} photo={photo === undefined ? stored : photo} className={className} />;
}

/** Avatar de um cliente (foto em `accountPhotos/{uid}`). Serve a equipe e ao proprio cliente; `base` = `clinics/{clinicId}`. */
export function ClientAvatar({ base, uid, name, avatar, className }: { base: string; uid: string; name: string; avatar?: string; className?: string }) {
  const photo = useValue<string>(`${base}/accountPhotos/${uid}`).data;
  return <AvatarFace name={name} avatar={avatar} photo={photo} className={className} />;
}

/** Foto de um profissional vista pelo cliente (quem tem conta le a foto de cada profissional, uma a uma). */
export function ProfessionalAvatar({ base, uid, name, avatar, className }: { base: string; uid?: string; name: string; avatar?: string; className?: string }) {
  const photo = useValue<string>(uid ? `${base}/memberPhotos/${uid}` : null).data;
  return <AvatarFace name={name} avatar={avatar} photo={photo} className={className} />;
}
