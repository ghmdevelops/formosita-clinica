/**
 * Teste de integracao das operacoes de dominio (src/lib/actions.ts) contra o Firebase REAL do .env.local.
 * Cria uma clinica descartavel com dois usuarios, percorre o fluxo completo e apaga tudo no final.
 * Com a clinica do sistema ja criada, as regras do banco nao deixam ninguem criar outra pelo site (so a primeira instalacao): a clinica
 * descartavel e criada com a conta de servico (FIREBASE_SERVICE_ACCOUNT no .env.local, que ignora as regras) e, dali em diante, tudo
 * roda com os logins de teste, respeitando as regras.
 * Rode com: npm run test:integration
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteApp } from "firebase/app";
import { createUserWithEmailAndPassword, deleteUser, signInWithEmailAndPassword, type User } from "firebase/auth";
import { get, ref, remove } from "firebase/database";
import type { Session } from "@/components/auth-provider";
import * as actions from "@/lib/actions";
import { summarize } from "@/lib/finance";
import { firebase } from "@/lib/firebase";
import { adminDb, adminPatch, googleAccessToken, serviceAccount } from "@/lib/server/google-auth";
import type { Appointment, Client, Clinic, Member, Procedure, Product, Purchase, Transaction, UserProfile, WithId } from "@/lib/types";

const { auth, db } = firebase();
const stamp = Date.now();
const password = crypto.randomUUID();
const adminEmail = `e2e.script.admin.${stamp}@example.com`;
const staffEmail = `e2e.script.staff.${stamp}@example.com`;
const DATE = "2030-01-15";
/** JPEG minimo valido: a foto do recibo e obrigatoria quando o pagamento e registrado como recebido. */
const RECEIPT =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

const read = async <T>(path: string) => (await get(ref(db, path))).val() as T;
const list = async <T>(path: string): Promise<WithId<T>[]> =>
  Object.entries((await read<Record<string, T>>(path)) ?? {}).map(([id, value]) => ({ ...value, id }));

/** Token da conta de servico (acesso de administrador do Firebase, so para criar e apagar a clinica descartavel). */
async function serviceToken(): Promise<string> {
  const account = serviceAccount();
  if (!account) throw new Error("Configure FIREBASE_SERVICE_ACCOUNT no .env.local: o teste cria a clínica descartável com a conta de serviço.");
  return googleAccessToken(account);
}

/** Cria a clinica descartavel com `user` como dono e administrador (o mesmo que a primeira instalacao grava). */
async function seedClinic(token: string, user: { uid: string; email: string }, name: string, clinicName: string): Promise<string> {
  const clinicId = `e2e-script-${stamp}`;
  const now = Date.now();
  const info: Clinic = { name: clinicName, ownerId: user.uid, openTime: "08:00", closeTime: "19:00", slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6], createdAt: now };
  const member: Member = { name, email: user.email, role: "admin", attends: true, active: true, commissionPct: 0, joinedAt: now };
  const profile: UserProfile = { name, email: user.email, clinicId };
  await adminPatch(token, "", { [`clinics/${clinicId}/info`]: info, [`clinics/${clinicId}/members/${user.uid}`]: member, [`users/${user.uid}`]: profile });
  return clinicId;
}

async function sessionFor(user: User): Promise<Session> {
  const { clinicId } = await read<{ clinicId: string }>(`users/${user.uid}`);
  const clinic = await read<Clinic>(`clinics/${clinicId}/info`);
  const member = await read<Member>(`clinics/${clinicId}/members/${user.uid}`);
  return {
    uid: user.uid,
    name: member.name,
    email: member.email,
    clinicId,
    clinic,
    role: member.role,
    isAdmin: member.role === "admin" || member.role === "gerente",
    canRelease: member.role === "admin",
    commissionPct: member.commissionPct,
    permissions: null,
    can: () => true,
    base: `clinics/${clinicId}`,
  };
}

test("fluxo completo: cadastro, agenda, estoque, financeiro, compras, avisos e convites", async (t) => {
  const token = await serviceToken();
  const admin = (await createUserWithEmailAndPassword(auth, adminEmail, password)).user;
  let staff: User | undefined;
  let clinicId: string | undefined;
  let inviteCode: string | undefined;

  try {
    clinicId = await seedClinic(token, { uid: admin.uid, email: adminEmail }, "Admin Script", `Clínica Script ${stamp}`);
    const session = await sessionFor(admin);
    clinicId = session.clinicId;
    const { base } = session;
    assert.equal(session.isAdmin, true);

    await actions.seedDemoData(session);
    const procedures = await list<Procedure>(`${base}/procedures`);
    const clients = await list<Client>(`${base}/clients`);
    const facial = procedures.find((item) => item.name === "Limpeza de pele") as WithId<Procedure>;
    const professional = { ...(await read<Member>(`${base}/members/${admin.uid}`)), id: admin.uid };
    const productsByName = async () => new Map((await list<Product>(`${base}/products`)).map((item) => [item.name, item]));
    const productsById = async () => new Map((await list<Product>(`${base}/products`)).map((item) => [item.id, item]));
    const book = (start: string) => actions.createAppointment(session, { date: DATE, start, client: clients[0], procedure: facial, professional });
    const appointment = async (id: string) => ({ ...(await read<Appointment>(`${base}/appointments/${id}`)), id });

    let firstId = "";
    await t.test("agenda: reserva, bloqueia conflito e libera ao cancelar", async () => {
      firstId = await book("09:00");
      const locks = await read<Record<string, string>>(`${base}/slots/${DATE}/${admin.uid}`);
      assert.deepEqual(Object.keys(locks).sort(), ["0900", "0915", "0930", "0945"]);
      await assert.rejects(book("09:30"), actions.SlotTakenError, "09:30 conflita com 09:00-10:00");
      const secondId = await book("10:00");
      await actions.setAppointmentStatus(session, await appointment(secondId), "cancelado");
      const after = await read<Record<string, string>>(`${base}/slots/${DATE}/${admin.uid}`);
      assert.equal("1000" in after, false, "cancelamento libera o horario");
      await book("10:00");
    });

    await t.test("conclusao: baixa estoque, calcula comissao e lanca receita", async () => {
      const before = await productsByName();
      await actions.completeAppointment(session, await appointment(firstId), {
        method: "pix",
        paid: true,
        receipt: RECEIPT,
        materials: facial.materials ?? {},
        products: await productsById(),
        commissionPct: 40,
        adminIds: [admin.uid],
      });
      const done = await appointment(firstId);
      assert.equal(done.status, "concluido");
      assert.equal(done.commission, 7200, "40% de R$ 180,00");
      const after = await productsByName();
      const mask = "Máscara facial calmante";
      assert.equal(after.get(mask)?.quantity, (before.get(mask)?.quantity ?? 0) - 1);
      assert.equal(after.get("Luvas descartáveis")?.quantity, (before.get("Luvas descartáveis")?.quantity ?? 0) - 1);
      assert.equal((await list(`${base}/stockMovements`)).length, 2);
      const [income] = await list<Transaction>(`${base}/transactions`);
      assert.deepEqual([income.type, income.amount, income.status, income.appointmentId], ["receita", 18000, "pago", firstId]);
      assert.equal(income.receipt, true, "o recibo e guardado junto com o lancamento");
      assert.equal((await read<{ image: string }>(`${base}/receipts/${income.id}`)).image, RECEIPT);
      assert.equal(done.paymentStatus, "pago");
    });

    await t.test("estoque: ajuste manual e alerta ao cruzar o minimo", async () => {
      const mask = (await productsByName()).get("Máscara facial calmante") as WithId<Product>;
      await actions.moveStock(session, mask, "ajuste", mask.minQuantity + 1, "Contagem de inventário");
      const id = await book("11:00");
      await actions.completeAppointment(session, await appointment(id), {
        method: "dinheiro",
        paid: false,
        materials: facial.materials ?? {},
        products: await productsById(),
        commissionPct: 0,
        adminIds: [admin.uid],
      });
      assert.equal((await productsByName()).get(mask.name)?.quantity, mask.minQuantity);
      const alerts = await list<{ title: string }>(`${base}/notifications/${admin.uid}`);
      assert.ok(alerts.some((item) => item.title === "Estoque baixo"));
      // Sem pagamento recebido: nao vira lancamento, o atendimento fica pendente (inadimplencia) ate alguem registrar.
      const unpaid = await appointment(id);
      assert.deepEqual([unpaid.status, unpaid.paymentStatus, unpaid.paidAmount], ["concluido", "pendente", 0]);
    });

    await t.test("compras: solicitar, aprovar e receber atualiza estoque e financeiro", async () => {
      const mask = (await productsByName()).get("Máscara facial calmante") as WithId<Product>;
      await actions.createPurchase(
        session,
        {
          items: [
            { productId: mask.id, name: mask.name, quantity: 20, unitCost: 900 },
            { name: "Item novo de teste", quantity: 2, unitCost: 5000 },
          ],
          justification: "Estoque no mínimo e agenda cheia na próxima semana.",
          urgency: "alta",
        },
        [admin.uid],
      );
      const [purchase] = await list<Purchase>(`${base}/purchases`);
      assert.deepEqual([purchase.status, purchase.total], ["pendente", 28000]);
      await actions.decidePurchase(session, purchase, true, "Pode comprar.");
      await actions.receivePurchase(session, purchase);
      const products = await productsByName();
      assert.equal(products.get(mask.name)?.quantity, mask.quantity + 20);
      assert.equal(products.get("Item novo de teste")?.quantity, 2);
      assert.equal((await read<Purchase>(`${base}/purchases/${purchase.id}`)).status, "recebida");
      const summary = summarize(await list<Transaction>(`${base}/transactions`));
      assert.deepEqual(summary, { income: 18000, expense: 28000, profit: -10000, receivable: 0, payable: 0 });
    });

    await t.test("avisos: publicar e confirmar leitura", async () => {
      await actions.publishNotice(session, { title: "Reunião", body: "Sexta às 8h.", priority: "importante", pinned: true }, [admin.uid]);
      const [notice] = await list<{ readBy?: Record<string, number> }>(`${base}/notices`);
      await actions.markNoticeRead(session, notice.id);
      assert.ok((await read<Record<string, number>>(`${base}/notices/${notice.id}/readBy`))[admin.uid]);
    });

    await t.test("convite: funcionario entra na equipe e o agendamento dele notifica o profissional", async () => {
      inviteCode = await actions.createInvite(session, "recepcao");
      staff = (await createUserWithEmailAndPassword(auth, staffEmail, password)).user;
      await actions.joinClinic({ uid: staff.uid, email: staffEmail }, "Recepção Script", inviteCode.toLowerCase());
      const staffSession = await sessionFor(staff);
      assert.deepEqual([staffSession.clinicId, staffSession.role, staffSession.isAdmin], [clinicId, "recepcao", false]);
      await actions.createAppointment(staffSession, { date: DATE, start: "14:00", client: clients[1], procedure: facial, professional });
      const inbox = await list<{ title: string }>(`${base}/notifications/${admin.uid}`);
      assert.ok(inbox.some((item) => item.title === "Novo agendamento"));
      await assert.rejects(actions.joinClinic({ uid: staff.uid, email: staffEmail }, "X", "ZZZZ-ZZZZ"), /Convite não encontrado/);
    });
  } finally {
    // Limpeza: remove tudo o que este teste criou, inclusive as contas. A clinica sai com a conta de servico, que a criou.
    if (clinicId) await adminDb(token, `clinics/${clinicId}`, "DELETE");
    if (inviteCode) await remove(ref(db, `invites/${inviteCode}`));
    await remove(ref(db, `users/${admin.uid}`));
    if (staff) {
      await remove(ref(db, `users/${staff.uid}`));
      await deleteUser(staff);
    }
    await deleteUser((await signInWithEmailAndPassword(auth, adminEmail, password)).user);
    // Fecha a conexao em tempo real; sem isso o processo do Node nao termina.
    await deleteApp(auth.app);
  }
});
