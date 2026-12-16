/**
 * Donos e socios da clinica. Pode haver mais de um. Vale a marca `owner` do cadastro da pessoa na equipe ("dono" ou "socio"); quem criou
 * a clinica (`Clinic.ownerId`) e dono sem precisar da marca, a nao ser que tenha dito que nao e ("nao").
 *
 * O que muda para um dono ou socio: aparece com o selo na Equipe, passa a ter o acesso Administrador ao ser marcado (`setOwnership`,
 * em lib/actions.ts), recebe o resumo mensal do dono (quando a lista de e-mails esta vazia) e so outro dono ou socio pode mudar o
 * acesso dele, desativa-lo ou exclui-lo (as regras do banco conferem). Definir donos e socios tambem e so deles. Funcoes puras.
 */
import type { Clinic, Member, WithId } from "./types";

export type Ownership = "dono" | "socio";

export const OWNERSHIP_LABEL: Record<Ownership, string> = { dono: "Dono(a)", socio: "Sócio(a)" };

type OwnerFields = Pick<Member, "owner">;

/** A pessoa e dona ou socia? `null` = nao. */
export function ownershipOf(member: OwnerFields | null | undefined, id: string, clinic: Pick<Clinic, "ownerId">): Ownership | null {
  if (member?.owner === "dono" || member?.owner === "socio") return member.owner;
  return !!member && clinic.ownerId === id && member.owner !== "nao" ? "dono" : null;
}

/**
 * Pode definir donos e socios e mexer no cadastro deles? Quem ja e dono ou socio, e tambem quem criou a clinica mesmo depois de dizer
 * que nao e dono (para a clinica nunca ficar sem ninguem que possa definir). Precisa ser administrador: a tela e as regras conferem.
 */
export function managesOwners(me: OwnerFields | null | undefined, uid: string, clinic: Pick<Clinic, "ownerId">): boolean {
  return clinic.ownerId === uid || me?.owner === "dono" || me?.owner === "socio";
}

/** O que gravar em `owner` para a escolha feita na tela (`null` apaga o campo). Quem criou a clinica guarda "nao" para deixar de ser dono. */
export function ownerValue(choice: Ownership | null, id: string, clinic: Pick<Clinic, "ownerId">): Member["owner"] | null {
  return choice ?? (clinic.ownerId === id ? "nao" : null);
}

/** Donos e socios ativos, com o dono primeiro. */
export function ownersOf(members: WithId<Member>[], clinic: Pick<Clinic, "ownerId">): (WithId<Member> & { ownership: Ownership })[] {
  return members
    .flatMap((member) => {
      const ownership = ownershipOf(member, member.id, clinic);
      return ownership && member.active ? [{ ...member, ownership }] : [];
    })
    .sort((a, b) => Number(b.ownership === "dono") - Number(a.ownership === "dono") || a.name.localeCompare(b.name, "pt-BR"));
}
