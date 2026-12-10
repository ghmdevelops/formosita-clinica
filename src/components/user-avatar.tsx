"use client";

import { Crown, Droplet, Flower2, Gem, Heart, Leaf, Moon, Smile, Sparkles, Star, Stethoscope, Sun, type LucideIcon } from "lucide-react";
import { useSession } from "@/components/auth-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useValue } from "@/hooks/use-realtime";
import { avatarPreset, type AvatarPreset } from "@/lib/avatars";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export const AVATAR_ICONS: Record<AvatarPreset["icon"], LucideIcon> = {
  sparkles: Sparkles,
  heart: Heart,
  flower: Flower2,
  star: Star,
  leaf: Leaf,
  gem: Gem,
  sun: Sun,
  moon: Moon,
  smile: Smile,
  crown: Crown,
  droplet: Droplet,
  stethoscope: Stethoscope,
};

/** Desenho de um avatar pronto (sem foto), no tamanho do pai. */
export function PresetFace({ preset, className }: { preset: AvatarPreset; className?: string }) {
  const Icon = AVATAR_ICONS[preset.icon];
  return (
    <span className={cn("flex size-full items-center justify-center rounded-full", preset.className, className)}>
      <Icon className="size-1/2" />
    </span>
  );
}

/**
 * Avatar de um funcionario: a foto (se tiver), senao o desenho escolhido, senao as iniciais.
 * `photo` pode ser informada quando ja foi lida (ex.: tela de edicao); sem ela, le `memberPhotos/{uid}`.
 */
export function UserAvatar({
  uid,
  name,
  avatar,
  photo,
  className,
}: {
  uid: string;
  name: string;
  avatar?: string;
  photo?: string | null;
  className?: string;
}) {
  const { base } = useSession();
  const stored = useValue<string>(photo === undefined ? `${base}/memberPhotos/${uid}` : null).data;
  const src = photo === undefined ? stored : photo;
  const preset = avatarPreset(avatar);
  return (
    <Avatar className={className}>
      {src && <AvatarImage src={src} alt={`Foto de ${name}`} />}
      <AvatarFallback className={cn("p-0 text-xs font-semibold", !preset && "bg-primary text-primary-foreground")}>
        {preset ? <PresetFace preset={preset} /> : initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
