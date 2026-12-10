"use client";

import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Spinner } from "@/components/shared";
import { PresetFace, UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useValue } from "@/hooks/use-realtime";
import { setMemberAvatar, setMemberPhoto } from "@/lib/actions";
import { AVATAR_PRESETS } from "@/lib/avatars";
import { errorMessage } from "@/lib/firebase";
import { toAvatarDataUrl } from "@/lib/image";
import { cn } from "@/lib/utils";

/**
 * Escolher o avatar: foto da galeria, foto na hora (camera do celular ou webcam) ou um desenho pronto.
 * A foto e recortada em quadrado e reduzida (poucos KB) antes de salvar.
 */
export function AvatarEditor({ open, onOpenChange, name, avatar }: { open: boolean; onOpenChange: (open: boolean) => void; name: string; avatar?: string }) {
  const session = useSession();
  const { uid, base } = session;
  const photo = useValue<string>(open ? `${base}/memberPhotos/${uid}` : null).data;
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
    void run(async () => setMemberPhoto(session, uid, await toAvatarDataUrl(file)).then(() => setMemberAvatar(session, uid, null)), "Foto atualizada.");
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
      await setMemberPhoto(session, uid, dataUrl);
      await setMemberAvatar(session, uid, null);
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
              <UserAvatar uid={uid} name={name} avatar={avatar} photo={photo ?? null} className="size-28 text-2xl" />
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
                    onClick={() => run(() => setMemberPhoto(session, uid, null).then(() => setMemberAvatar(session, uid, null)), "Voltamos para as iniciais.")}
                  >
                    <Trash2 /> Remover
                  </Button>
                )}
              </div>
              {pending && <Spinner className="text-primary" />}
              <input ref={gallery} type="file" accept="image/*" className="hidden" aria-label="Escolher foto da galeria" onChange={(event) => { saveFile(event.target.files?.[0]); event.target.value = ""; }} />
              <input ref={phoneCamera} type="file" accept="image/*" capture="user" className="hidden" aria-label="Tirar foto com a câmera" onChange={(event) => { saveFile(event.target.files?.[0]); event.target.value = ""; }} />
            </div>

            <div className="grid gap-2">
              <p className="text-sm font-medium">Ou escolha um desenho</p>
              <div className="grid grid-cols-6 gap-2">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={pending}
                    title={preset.label}
                    aria-label={`Avatar ${preset.label}`}
                    aria-pressed={!photo && avatar === preset.id}
                    onClick={() => run(() => setMemberPhoto(session, uid, null).then(() => setMemberAvatar(session, uid, preset.id)), `Avatar “${preset.label}” escolhido.`)}
                    className={cn("aspect-square rounded-full ring-offset-2 ring-offset-background transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", !photo && avatar === preset.id && "ring-2 ring-primary")}
                  >
                    <PresetFace preset={preset} />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
