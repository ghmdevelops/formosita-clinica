"use client";

import { DoorOpen, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useResources } from "@/hooks/use-clinic";
import { patchItem, removeItem, saveItem } from "@/lib/actions";
import type { Resource } from "@/lib/agenda-rules";
import { errorMessage } from "@/lib/firebase";

const KIND_LABEL: Record<Resource["kind"], string> = { sala: "Sala", equipamento: "Equipamento" };

/**
 * Salas e equipamentos (ex.: "Sala 1", "Laser"). Ligados a um procedimento, impedem dois atendimentos ao mesmo tempo
 * na mesma sala ou com o mesmo aparelho, mesmo com profissionais diferentes.
 */
export function ResourcesManager() {
  const { base } = useSession();
  const { resources } = useResources();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", kind: "equipamento" as Resource["kind"] });
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) return;
    setPending(true);
    try {
      await saveItem(`${base}/resources`, null, { name: form.name.trim(), kind: form.kind, active: true, createdAt: Date.now() } satisfies Resource);
      toast.success(`${KIND_LABEL[form.kind]} “${form.name.trim()}” cadastrado(a). Ligue aos procedimentos que usam.`);
      setForm((prev) => ({ ...prev, name: "" }));
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <DoorOpen /> Salas e equipamentos {resources.length > 0 && <Badge variant="secondary">{resources.length}</Badge>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Salas e equipamentos</DialogTitle>
            <DialogDescription>
              Cadastre o que não pode ser usado por dois atendimentos ao mesmo tempo.
              <Hint>Ex.: Sala 1, Laser, Criolipólise. Depois, em cada procedimento, marque o que ele usa: enquanto um atendimento ocupa o recurso, os outros não conseguem o mesmo horário, mesmo com outro profissional.</Hint>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
            <Field label="Nome" className="w-full sm:w-auto">{(id) => <Input id={id} className="sm:w-52" maxLength={40} placeholder="Ex.: Laser, Sala 2" value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />}</Field>
            <Field label="Tipo" className="min-w-0 flex-1 sm:flex-none">
              {(id) => (
                <Select value={form.kind} onValueChange={(kind) => setForm((prev) => ({ ...prev, kind: kind as Resource["kind"] }))}>
                  <SelectTrigger id={id} className="w-full sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="equipamento">Equipamento</SelectItem>
                    <SelectItem value="sala">Sala</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
            <SubmitButton pending={pending}>
              <Plus /> Adicionar
            </SubmitButton>
          </form>
          <div className="grid gap-2">
            {resources.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma sala ou equipamento cadastrado.</p>
            ) : (
              resources.map((item) => (
                <div key={item.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 break-words">
                    <strong>{item.name}</strong> <span className="text-xs text-muted-foreground">· {KIND_LABEL[item.kind]}</span>
                  </span>
                  <Switch
                    checked={item.active}
                    aria-label={`${item.name} em uso`}
                    onCheckedChange={(active) => patchItem(`${base}/resources/${item.id}`, { active }).catch((error) => toast.error(errorMessage(error)))}
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Excluir ${item.name}`}
                    onClick={() =>
                      removeItem(`${base}/resources/${item.id}`).then(
                        () => toast.success("Excluído. Procedimentos que usavam ficam sem essa restrição."),
                        (error) => toast.error(errorMessage(error)),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
