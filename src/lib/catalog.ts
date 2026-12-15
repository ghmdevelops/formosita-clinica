/**
 * Catalogo de referencia de uma clinica de estetica: produtos de estoque (por categoria) e procedimentos comuns,
 * ja ligados aos materiais que consomem. Os VALORES (custo e preco) sao apenas referencias de mercado para o cadastro
 * nao comecar do zero: cada clinica deve ajustar para a sua realidade. Funcoes puras, sem rede.
 */

export interface CatalogProduct {
  category: string;
  name: string;
  unit: string;
  /** Estoque minimo sugerido. */
  min: number;
  /** Custo de referencia por medida de uso (ml, U, un...), em centavos. */
  cost: number;
  /** Embalagem em que vem (ex.: seringa de 1 ml, frasco de 100 U), quando ha. */
  packLabel?: string;
  packSize?: number;
}

export interface CatalogProcedure {
  category: string;
  name: string;
  durationMin: number;
  /** Preco de referencia, em centavos. */
  price: number;
  /** [nome do produto do catalogo, quantidade consumida por atendimento] */
  materials: [string, number][];
}

type P = [category: string, name: string, unit: string, min: number, costReais: number, packLabel?: string, packSize?: number];
type S = [category: string, name: string, minutes: number, priceReais: number, materials: [string, number][]];

const cents = (reais: number) => Math.round(reais * 100);

const DESC = "Descartáveis e EPI";
const HIG = "Higiene e esterilização";
const INJ = "Injetáveis e harmonização";
const FAC = "Facial";
const COR = "Corporal";
const DEP = "Depilação";
const SOB = "Sobrancelhas e cílios";
const LIMP = "Limpeza e copa";
const REC = "Recepção e escritório";

const PRODUCTS: P[] = [
  [DESC, "Luvas descartáveis", "par", 100, 0.6],
  [DESC, "Luva estéril", "par", 20, 3.5],
  [DESC, "Máscara descartável", "un", 100, 0.4],
  [DESC, "Touca descartável", "un", 100, 0.15],
  [DESC, "Lençol descartável", "un", 60, 1.6],
  [DESC, "Propé descartável", "par", 50, 0.3],
  [DESC, "Avental descartável", "un", 20, 4],
  [DESC, "Gaze estéril (pacote)", "pct", 20, 2],
  [DESC, "Algodão (rolo 500 g)", "rolo", 3, 24],
  [DESC, "Cotonete (caixa)", "cx", 5, 5],
  [DESC, "Espátula de madeira (pacote)", "pct", 4, 10],
  [DESC, "Seringa 1 ml", "un", 50, 0.9],
  [DESC, "Seringa 3 ml", "un", 50, 1.1],
  [DESC, "Agulha 30G 13 mm", "un", 100, 0.4],
  [DESC, "Agulha 27G", "un", 100, 0.4],
  [DESC, "Cânula 25G", "un", 10, 14],
  [DESC, "Fita microporosa", "rolo", 5, 8],
  [DESC, "Curativo adesivo (caixa)", "cx", 3, 12],
  [DESC, "Óculos de proteção", "un", 4, 15],
  [DESC, "Papel toalha interfolhado (pacote)", "pct", 6, 22],
  [DESC, "Lenço umedecido (pacote)", "pct", 6, 8],
  [DESC, "Coletor de perfurocortantes 7 L", "un", 3, 9],

  [HIG, "Álcool 70% (litro)", "litro", 6, 9],
  [HIG, "Álcool 70% gel (500 ml)", "frasco", 4, 11],
  [HIG, "Clorexidina degermante 2% (1 L)", "frasco", 2, 38],
  [HIG, "Clorexidina alcoólica 0,5% (1 L)", "frasco", 2, 32],
  [HIG, "Soro fisiológico 0,9% (500 ml)", "frasco", 6, 6],
  [HIG, "Detergente enzimático (1 L)", "frasco", 2, 45],
  [HIG, "Envelope grau cirúrgico", "un", 100, 0.9],
  [HIG, "Fita indicadora de esterilização", "rolo", 3, 10],
  [HIG, "Saco de lixo infectante (pacote)", "pct", 4, 28],
  [HIG, "Desinfetante hospitalar (1 L)", "frasco", 3, 18],

  // Injetaveis: contados na medida em que sao usados (U, ml) e comprados em embalagem (frasco, seringa).
  [INJ, "Toxina botulínica 100U", "U", 200, 6.5, "frasco", 100],
  [INJ, "Toxina botulínica 50U", "U", 100, 7.6, "frasco", 50],
  [INJ, "Ácido hialurônico 1ml", "ml", 4, 380, "seringa", 1],
  [INJ, "Skinbooster (ácido hialurônico 1 ml)", "ml", 3, 320, "seringa", 1],
  [INJ, "Bioestimulador de colágeno", "un", 2, 900],
  [INJ, "Fios de PDO", "un", 10, 15],
  [INJ, "Hialuronidase (ampola)", "ampola", 2, 120],
  [INJ, "Enzimas para gordura localizada (ampola)", "ampola", 6, 60],
  [INJ, "Anestésico tópico (pomada 30 g)", "un", 4, 35],
  [INJ, "Lidocaína injetável (tubete)", "un", 20, 4],

  [FAC, "Sabonete facial de limpeza (1 L)", "frasco", 2, 55],
  [FAC, "Loção tônica (500 ml)", "frasco", 2, 30],
  [FAC, "Esfoliante facial (500 g)", "pote", 2, 45],
  [FAC, "Máscara facial calmante", "un", 20, 9],
  [FAC, "Máscara de argila (500 g)", "pote", 2, 40],
  [FAC, "Sérum de vitamina C (30 ml)", "frasco", 3, 90],
  [FAC, "Sérum de ácido hialurônico (30 ml)", "frasco", 3, 80],
  [FAC, "Peeling de ácido glicólico (30 ml)", "frasco", 2, 70],
  [FAC, "Peeling de ácido salicílico (30 ml)", "frasco", 2, 70],
  [FAC, "Peeling de ácido mandélico (30 ml)", "frasco", 2, 75],
  [FAC, "Protetor solar FPS 50 (cabine)", "frasco", 3, 60],
  [FAC, "Hidratante facial pós-procedimento", "pote", 3, 55],
  [FAC, "Creme regenerador (50 g)", "un", 4, 40],
  [FAC, "Ponteira de microagulhamento", "un", 20, 18],
  [FAC, "Ampola de ativos faciais", "un", 30, 7],

  [COR, "Gel condutor (1 kg)", "pote", 4, 28],
  [COR, "Creme de massagem (1 kg)", "pote", 3, 55],
  [COR, "Óleo de massagem (1 L)", "frasco", 3, 45],
  [COR, "Creme para drenagem linfática (1 kg)", "pote", 2, 55],
  [COR, "Esfoliante corporal (1 kg)", "pote", 2, 50],
  [COR, "Argila corporal (1 kg)", "pote", 2, 35],
  [COR, "Gel redutor termoativo (1 kg)", "pote", 2, 60],
  [COR, "Filme PVC (rolo)", "rolo", 3, 25],
  [COR, "Gel pad antifreeze (criolipólise)", "un", 6, 20],
  [COR, "Eletrodo adesivo (par)", "par", 20, 5],

  [DEP, "Cera quente (kg)", "kg", 3, 70],
  [DEP, "Cera roll-on (refil)", "un", 12, 9],
  [DEP, "Faixa de depilação (pacote)", "pct", 4, 15],
  [DEP, "Óleo pós-depilação (120 ml)", "frasco", 3, 22],
  [DEP, "Gel pós-laser de aloe vera (500 g)", "pote", 3, 38],
  [DEP, "Gel condutor para laser (1 kg)", "pote", 3, 30],

  [SOB, "Henna para sobrancelha", "un", 6, 22],
  [SOB, "Tinta para sobrancelha (kit)", "kit", 4, 28],
  [SOB, "Cola para cílios (5 ml)", "un", 3, 60],
  [SOB, "Cílios fio a fio (bandeja)", "un", 6, 45],
  [SOB, "Removedor de cola para cílios", "frasco", 2, 35],
  [SOB, "Pigmento para micropigmentação", "frasco", 4, 90],
  [SOB, "Cartucho de micropigmentação", "un", 20, 18],
  [SOB, "Kit lash lifting / brow lamination", "kit", 3, 85],

  [LIMP, "Detergente líquido (5 L)", "galão", 2, 25],
  [LIMP, "Água sanitária (5 L)", "galão", 1, 15],
  [LIMP, "Desinfetante multiuso (5 L)", "galão", 1, 28],
  [LIMP, "Pano multiuso (pacote)", "pct", 3, 14],
  [LIMP, "Esponja de limpeza (pacote)", "pct", 3, 8],
  [LIMP, "Saco de lixo 100 L (pacote)", "pct", 4, 22],
  [LIMP, "Saco de lixo 15 L (pacote)", "pct", 4, 8],
  [LIMP, "Papel higiênico (fardo)", "fardo", 2, 45],
  [LIMP, "Sabonete líquido para mãos (5 L)", "galão", 1, 38],
  [LIMP, "Café (500 g)", "pct", 3, 22],
  [LIMP, "Açúcar / adoçante", "pct", 2, 8],
  [LIMP, "Copo descartável para água (pacote 100)", "pct", 4, 9],
  [LIMP, "Água mineral (garrafão 20 L)", "un", 2, 14],

  [REC, "Papel A4 (resma)", "resma", 3, 28],
  [REC, "Caneta esferográfica (caixa)", "cx", 2, 25],
  [REC, "Bobina térmica para maquininha", "rolo", 5, 6],
];

/** Materiais basicos de qualquer atendimento (campo estreito: luva, lençol e touca). */
const BASE: [string, number][] = [
  ["Luvas descartáveis", 1],
  ["Lençol descartável", 1],
];
const FACE_BASE: [string, number][] = [...BASE, ["Touca descartável", 1]];

const PROCEDURES: S[] = [
  ["Consulta", "Avaliação inicial", 30, 0, []],
  ["Consulta", "Retorno / revisão", 15, 0, []],

  ["Facial", "Limpeza de pele", 60, 180, [...FACE_BASE, ["Máscara facial calmante", 1]]],
  ["Facial", "Limpeza de pele profunda", 90, 220, [...FACE_BASE, ["Máscara facial calmante", 1], ["Peeling de ácido salicílico (30 ml)", 0.05], ["Hidratante facial pós-procedimento", 0.02]]],
  ["Facial", "Hidratação facial", 45, 140, [...FACE_BASE, ["Máscara facial calmante", 1], ["Ampola de ativos faciais", 1]]],
  ["Facial", "Peeling químico", 45, 250, [...FACE_BASE, ["Peeling de ácido glicólico (30 ml)", 0.1], ["Protetor solar FPS 50 (cabine)", 0.02], ["Hidratante facial pós-procedimento", 0.02], ["Gaze estéril (pacote)", 1]]],
  ["Facial", "Peeling de diamante", 45, 180, [...FACE_BASE, ["Hidratante facial pós-procedimento", 0.02], ["Protetor solar FPS 50 (cabine)", 0.02]]],
  ["Facial", "Microagulhamento facial", 60, 380, [...FACE_BASE, ["Ponteira de microagulhamento", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Ampola de ativos faciais", 1], ["Creme regenerador (50 g)", 0.1], ["Gaze estéril (pacote)", 1], ["Soro fisiológico 0,9% (500 ml)", 0.2]]],
  ["Facial", "Radiofrequência facial", 45, 220, [...FACE_BASE, ["Gel condutor (1 kg)", 0.02]]],
  ["Facial", "Revitalização com LED", 30, 120, [...FACE_BASE, ["Máscara facial calmante", 1]]],

  ["Injetáveis", "Aplicação de toxina botulínica", 30, 950, [["Toxina botulínica 100U", 50], ["Luvas descartáveis", 1], ["Seringa 1 ml", 1], ["Agulha 30G 13 mm", 2], ["Clorexidina alcoólica 0,5% (1 L)", 0.02], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Preenchimento labial", 45, 1200, [["Ácido hialurônico 1ml", 1], ["Luvas descartáveis", 1], ["Cânula 25G", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Clorexidina alcoólica 0,5% (1 L)", 0.02], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Preenchimento de olheiras", 45, 1300, [["Ácido hialurônico 1ml", 1], ["Luvas descartáveis", 1], ["Cânula 25G", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Preenchimento de sulco nasogeniano", 45, 1300, [["Ácido hialurônico 1ml", 1], ["Luvas descartáveis", 1], ["Cânula 25G", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Skinbooster", 45, 1100, [["Skinbooster (ácido hialurônico 1 ml)", 1], ["Luvas descartáveis", 1], ["Seringa 1 ml", 1], ["Agulha 30G 13 mm", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Bioestimulador de colágeno", 60, 1800, [["Bioestimulador de colágeno", 1], ["Luvas descartáveis", 1], ["Cânula 25G", 1], ["Seringa 3 ml", 1], ["Anestésico tópico (pomada 30 g)", 0.1], ["Lidocaína injetável (tubete)", 1], ["Gaze estéril (pacote)", 1]]],
  ["Injetáveis", "Fios de PDO", 60, 1200, [["Fios de PDO", 10], ["Luvas descartáveis", 1], ["Lidocaína injetável (tubete)", 1], ["Clorexidina alcoólica 0,5% (1 L)", 0.02], ["Gaze estéril (pacote)", 1], ["Curativo adesivo (caixa)", 0.02]]],
  ["Injetáveis", "Enzimas para papada", 30, 600, [["Enzimas para gordura localizada (ampola)", 4], ["Luvas descartáveis", 1], ["Seringa 3 ml", 1], ["Agulha 30G 13 mm", 4], ["Gaze estéril (pacote)", 1]]],

  ["Corporal", "Drenagem linfática", 60, 150, [["Creme para drenagem linfática (1 kg)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Massagem modeladora", 60, 160, [["Creme de massagem (1 kg)", 0.05], ["Óleo de massagem (1 L)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Massagem relaxante", 60, 140, [["Óleo de massagem (1 L)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Radiofrequência corporal", 60, 220, [["Gel condutor (1 kg)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Ultrassom cavitacional", 45, 200, [["Gel condutor (1 kg)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Criolipólise", 60, 450, [["Gel pad antifreeze (criolipólise)", 2], ...BASE]],
  ["Corporal", "Carboxiterapia", 45, 250, [["Agulha 30G 13 mm", 4], ["Luvas descartáveis", 1], ["Gaze estéril (pacote)", 1], ["Álcool 70% (litro)", 0.02]]],
  ["Corporal", "Endermoterapia", 45, 160, [["Gel redutor termoativo (1 kg)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Eletroestimulação (corrente russa)", 45, 130, [["Eletrodo adesivo (par)", 4], ["Gel condutor (1 kg)", 0.02], ["Lençol descartável", 1]]],
  ["Corporal", "Esfoliação e hidratação corporal", 60, 190, [["Esfoliante corporal (1 kg)", 0.1], ["Creme de massagem (1 kg)", 0.05], ["Lençol descartável", 1]]],
  ["Corporal", "Argiloterapia com enfaixamento", 60, 180, [["Argila corporal (1 kg)", 0.2], ["Filme PVC (rolo)", 0.1], ["Lençol descartável", 1]]],

  ["Depilação", "Depilação a laser - axilas", 15, 110, [["Gel condutor para laser (1 kg)", 0.01], ["Gel pós-laser de aloe vera (500 g)", 0.01], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação a laser - virilha", 30, 180, [["Gel condutor para laser (1 kg)", 0.02], ["Gel pós-laser de aloe vera (500 g)", 0.02], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação a laser - meia perna", 30, 200, [["Gel condutor para laser (1 kg)", 0.03], ["Gel pós-laser de aloe vera (500 g)", 0.03], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação a laser - perna completa", 45, 320, [["Gel condutor para laser (1 kg)", 0.05], ["Gel pós-laser de aloe vera (500 g)", 0.05], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação a laser - buço", 15, 80, [["Gel condutor para laser (1 kg)", 0.01], ["Gel pós-laser de aloe vera (500 g)", 0.01], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação com cera - axilas", 15, 35, [["Cera quente (kg)", 0.02], ["Faixa de depilação (pacote)", 0.02], ["Espátula de madeira (pacote)", 0.02], ["Óleo pós-depilação (120 ml)", 0.01], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação com cera - virilha", 30, 70, [["Cera quente (kg)", 0.04], ["Faixa de depilação (pacote)", 0.04], ["Espátula de madeira (pacote)", 0.04], ["Óleo pós-depilação (120 ml)", 0.02], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação com cera - perna completa", 45, 90, [["Cera quente (kg)", 0.08], ["Faixa de depilação (pacote)", 0.08], ["Espátula de madeira (pacote)", 0.08], ["Óleo pós-depilação (120 ml)", 0.03], ["Luvas descartáveis", 1]]],
  ["Depilação", "Depilação com cera - buço", 15, 20, [["Cera quente (kg)", 0.01], ["Faixa de depilação (pacote)", 0.01], ["Luvas descartáveis", 1]]],

  ["Sobrancelhas e cílios", "Design de sobrancelhas", 30, 60, [["Luvas descartáveis", 1], ["Algodão (rolo 500 g)", 0.01]]],
  ["Sobrancelhas e cílios", "Design com henna", 45, 80, [["Henna para sobrancelha", 0.2], ["Luvas descartáveis", 1], ["Algodão (rolo 500 g)", 0.01]]],
  ["Sobrancelhas e cílios", "Micropigmentação de sobrancelhas", 120, 700, [["Pigmento para micropigmentação", 0.1], ["Cartucho de micropigmentação", 1], ["Anestésico tópico (pomada 30 g)", 0.3], ["Luvas descartáveis", 2], ["Gaze estéril (pacote)", 1]]],
  ["Sobrancelhas e cílios", "Brow lamination", 60, 150, [["Kit lash lifting / brow lamination", 0.1], ["Luvas descartáveis", 1]]],
  ["Sobrancelhas e cílios", "Lash lifting", 60, 170, [["Kit lash lifting / brow lamination", 0.1], ["Luvas descartáveis", 1]]],
  ["Sobrancelhas e cílios", "Extensão de cílios fio a fio", 120, 190, [["Cílios fio a fio (bandeja)", 0.5], ["Cola para cílios (5 ml)", 0.1], ["Fita microporosa", 0.1], ["Luvas descartáveis", 1]]],
  ["Sobrancelhas e cílios", "Manutenção de cílios", 75, 120, [["Cílios fio a fio (bandeja)", 0.25], ["Cola para cílios (5 ml)", 0.05], ["Fita microporosa", 0.05], ["Luvas descartáveis", 1]]],
];

export const CATALOG_PRODUCTS: CatalogProduct[] = PRODUCTS.map(([category, name, unit, min, cost, packLabel, packSize]) => ({
  category,
  name,
  unit,
  min,
  // Custo por ml ou U pode ter fracao de centavo (ex.: R$ 6,50 = 650); arredonda a 4 casas.
  cost: Math.round(cost * 100 * 10000) / 10000,
  ...(packLabel && packSize ? { packLabel, packSize } : {}),
}));

export const CATALOG_PROCEDURES: CatalogProcedure[] = PROCEDURES.map(([category, name, durationMin, price, materials]) => ({
  category,
  name,
  durationMin,
  price: cents(price),
  materials,
}));

export const PRODUCT_CATEGORIES: string[] = [...new Set(CATALOG_PRODUCTS.map((item) => item.category))];
export const PROCEDURE_CATEGORIES: string[] = [...new Set(CATALOG_PROCEDURES.map((item) => item.category))];

/** Chave de comparacao de nomes: sem acento, sem maiusculas e com espacos normalizados. */
export const catalogKey = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export interface RemovalPlan {
  productIds: string[];
  procedureIds: string[];
  /** O que fica e por que (em uso). */
  kept: { name: string; reason: string }[];
}

/**
 * O que sai e o que fica ao remover itens do catalogo. So entram nomes do catalogo (cadastro manual nunca sai).
 * Fica: procedimento com atendimento marcado; produto usado na ficha de um procedimento que continua; produto com saldo
 * em estoque, a menos que `includeStock` (o saldo e perdido).
 */
export function planCatalogRemoval(input: {
  productKeys: string[];
  procedureKeys: string[];
  products: { id: string; name: string; quantity: number }[];
  procedures: { id: string; name: string; materials?: Record<string, number> }[];
  bookedProcedureIds: Set<string>;
  includeStock: boolean;
}): RemovalPlan {
  const only = (catalog: { name: string }[], keys: string[]) => new Set(catalog.map((item) => catalogKey(item.name)).filter((key) => keys.includes(key)));
  const procedureKeys = only(CATALOG_PROCEDURES, input.procedureKeys);
  const productKeys = only(CATALOG_PRODUCTS, input.productKeys);
  const plan: RemovalPlan = { productIds: [], procedureIds: [], kept: [] };
  for (const item of input.procedures) {
    if (!procedureKeys.has(catalogKey(item.name))) continue;
    if (input.bookedProcedureIds.has(item.id)) plan.kept.push({ name: item.name, reason: "tem atendimento marcado" });
    else plan.procedureIds.push(item.id);
  }
  const remaining = input.procedures.filter((item) => !plan.procedureIds.includes(item.id));
  for (const item of input.products) {
    if (!productKeys.has(catalogKey(item.name))) continue;
    const usedBy = remaining.find((procedure) => procedure.materials?.[item.id] !== undefined);
    if (usedBy) plan.kept.push({ name: item.name, reason: `usado em “${usedBy.name}”` });
    else if (item.quantity > 0 && !input.includeStock) plan.kept.push({ name: item.name, reason: `tem saldo (${item.quantity})` });
    else plan.productIds.push(item.id);
  }
  return plan;
}
