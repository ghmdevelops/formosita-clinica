"use client";

import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/shared";
import { AvatarFace, PresetFace } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AVATAR_ICONS, AVATAR_SHAPES, AVATAR_TONES, avatarId, avatarLabel, parseAvatar, type AvatarSpec, type AvatarTone } from "@/lib/avatars";
import { errorMessage } from "@/lib/firebase";
import { toAvatarDataUrl } from "@/lib/image";
import { cn } from "@/lib/utils";

/**
 * Escolha do desenho pronto: primeiro a cor (a mudanca vale na hora se ja ha um desenho escolhido), depois o desenho (icones de linha
 * fina, formas simples ou as iniciais). Tudo em tons suaves, no estilo minimalista do sistema.
 */
function PresetPicker({ name, avatar, photo, pending, onPick }: { name: string; avatar?: string; photo?: string | null; pending: boolean; onPick: (id: string, label: string) => void }) {
  const current = photo ? undefined : parseAvatar(avatar);
  const [tone, setTone] = useState<AvatarTone>(current?.tone ?? "sage");

  const chooseTone = (next: AvatarTone) => {
    setTone(next);
    if (current) onPick(avatarId(current.name, next), avatarLabel(current.name));
  };
  const tile = (spec: AvatarSpec, label: string) => {
    const selected = current?.kind === spec.kind && current.name === spec.name;
    return (
      <button
        key={`${spec.kind}-${spec.name}`}
        type="button"
        disabled={pending}
        title={label}
        aria-label={`Avatar ${label}`}
        aria-pressed={selected}
        onClick={() => onPick(avatarId(spec.name, spec.tone), label)}
        className={cn(
          "aspect-square rounded-full ring-offset-2 ring-offset-background transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
          selected && "ring-2 ring-primary",
        )}
      >
        <PresetFace spec={spec} name={name} />
      </button>
    );
  };

  return (
    <div className="grid gap-3">
      <p className="text-sm font-medium">Ou escolha um desenho</p>
      <div role="radiogroup" aria-label="Cor do desenho" className="flex flex-wrap gap-2">
        {AVATAR_TONES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={tone === item.id}
            aria-label={item.label}
            title={item.label}
            disabled={pending}
            onClick={() => chooseTone(item.id)}
            className={cn(
              "fm-av size-7 rounded-full ring-1 ring-foreground/15 ring-offset-2 ring-offset-background transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              `fm-av-${item.id}`,
              tone === item.id && "ring-2 ring-primary",
            )}
          />
        ))}
      </div>
      <Tabs defaultValue={current && current.kind !== "icon" ? "formas" : "icones"}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="icones">Ícones</TabsTrigger>
          <TabsTrigger value="formas">Formas e iniciais</TabsTrigger>
        </TabsList>
        <TabsContent value="icones">
          <div className="grid grid-cols-6 gap-2.5 p-1">{AVATAR_ICONS.map((icon) => tile({ kind: "icon", name: icon.id, tone }, icon.label))}</div>
        </TabsContent>
        <TabsContent value="formas">
          <div className="grid grid-cols-6 gap-2.5 p-1">
            {tile({ kind: "initials", name: "iniciais", tone }, "Iniciais")}
            {AVATAR_SHAPES.map((shape) => tile({ kind: "shape", name: shape.id, tone }, shape.label))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * Escolher o avatar: foto da galeria, foto na hora (camera do celular ou webcam) ou um desenho pronto. Serve a equipe e aos
 * clientes: quem chama entrega a foto atual e como salvar (`onPhoto`: JPEG em data URL ou `null` para remover; `onAvatar`: id do
 * desenho ou `null`). A foto e recortada em quadrado e reduzida (poucos KB) antes de salvar.
 */
export function AvatarEditor({
  open,
  onOpenChange,
  name,
  avatar,
  photo,
  onPhoto,
  onAvatar,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  avatar?: string;
  photo?: string | null;
  onPhoto: (dataUrl: string | null) => Promise<void>;
  onAvatar: (id: string | null) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [camera, setCamera] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setCamera(false);
  };
  useEffect(() => () => stream.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => {
    if (!open && stream.current) {
      stream.current.getTracks().forEach((track) => track.stop());
      stream.current = null;
    }
  }, [open]);

  async function run(action: () => Promise<void>, message: string) {
    setPending(true);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const saveFile = (file?: File) => {
    if (!file) return;
    void run(async () => {
      await onPhoto(await toAvatarDataUrl(file));
      await onAvatar(null);
    }, "Foto atualizada.");
  };

  async function openCamera() {
    // No celular, a camera nativa (com a opcao de tirar na hora) e o caminho mais simples e confiavel.
    if (window.matchMedia("(pointer: coarse)").matches || !navigator.mediaDevices?.getUserMedia) return phoneCamera.current?.click();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      setCamera(true);
      // O <video> so existe depois de `camera` ficar true.
      requestAnimationFrame(() => {
        if (video.current && stream.current) {
          video.current.srcObject = stream.current;
          void video.current.play();
        }
      });
    } catch {
      toast.error("Não consegui abrir a câmera (permissão negada ou sem câmera). Use “Escolher foto”.");
    }
  }

  function snapshot() {
    const element = video.current;
    if (!element) return;
    void run(async () => {
      const dataUrl = await toAvatarDataUrl(element);
      stopCamera();
      await onPhoto(dataUrl);
      await onAvatar(null);
    }, "Foto atualizada.");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) stopCamera();
        onOpenChange(value);
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Foto de perfil</DialogTitle>
          <DialogDescription>Tire uma foto, escolha uma da galeria ou use um desenho.</DialogDescription>
        </DialogHeader>

        {camera ? (
          <div className="grid gap-3">
            <video ref={video} muted playsInline className="aspect-square w-full -scale-x-100 rounded-xl bg-black object-cover" />
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={stopCamera} disabled={pending}>
                Cancelar
              </Button>
              <Button type="button" className="flex-1" onClick={snapshot} disabled={pending}>
                {pending ? <Spinner /> : <Camera />} Tirar foto
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-3">
              <AvatarFace name={name} avatar={avatar} photo={photo} className="size-28 text-2xl" />
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" disabled={pending} onClick={openCamera}>
                  <Camera /> Tirar foto
                </Button>
                <Button type="button" variant="outline" disabled={pending} onClick={() => gallery.current?.click()}>
                  <ImagePlus /> Escolher foto
                </Button>
                {(photo || avatar) && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        await onPhoto(null);
                        await onAvatar(null);
                      }, "Voltamos para as iniciais.")
                    }
                  >
                    <Trash2 /> Remover
                  </Button>
                )}
              </div>
              {pending && <Spinner className="text-primary" />}
              <input
                ref={gallery}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Escolher foto da galeria"
                onChange={(event) => {
                  saveFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <input
                ref={phoneCamera}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                aria-label="Tirar foto com a câmera"
                onChange={(event) => {
                  saveFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </div>

            <PresetPicker
              name={name}
              avatar={avatar}
              photo={photo}
              pending={pending}
              onPick={(id, label) =>
                run(async () => {
                  if (photo) await onPhoto(null);
                  await onAvatar(id);
                }, `Avatar “${label}” escolhido.`)
              }
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
