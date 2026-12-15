/**
 * Simulador simplificado das regras do Realtime Database, para testar database.rules.json em Node
 * (sem emulador). Cobre o que as regras deste projeto usam: cascata de .read/.write, .validate,
 * variaveis $curinga, root/data/newData/now e gravacoes multi-caminho atomicas.
 * Nao substitui a avaliacao do proprio Firebase: e uma rede de seguranca para a logica das regras.
 */
export type Json = null | boolean | number | string | { [key: string]: Json };
type RuleNode = { [key: string]: RuleNode | string | string[] };
/** `token.firebase.sign_in_second_factor` ("totp"/"phone") existe so quando a pessoa entrou com a verificacao em duas etapas. */
export type Auth = { uid: string; token?: { firebase?: { sign_in_second_factor?: string } } } | null;
/** Consulta feita pelo cliente (`orderByChild`/`equalTo`), usada nas regras de leitura que olham `query.*`. */
export type Query = { orderByChild?: string; equalTo?: string | number | boolean | null };

function getAt(root: Json, path: string[]): Json {
  let current = root;
  for (const key of path) {
    if (current === null || typeof current !== "object") return null;
    current = current[key] ?? null;
  }
  return current;
}

/** O banco nao guarda null nem objetos vazios. */
function prune(value: Json): Json {
  if (value === null || typeof value !== "object") return value;
  const out: { [key: string]: Json } = {};
  for (const [key, child] of Object.entries(value)) {
    const pruned = prune(child);
    if (pruned !== null) out[key] = pruned;
  }
  return Object.keys(out).length ? out : null;
}

function setAt(root: Json, path: string[], value: Json): Json {
  if (path.length === 0) return prune(value);
  const base: { [key: string]: Json } = root !== null && typeof root === "object" ? { ...root } : {};
  const [head, ...rest] = path;
  const child = setAt(base[head] ?? null, rest, value);
  if (child === null) delete base[head];
  else base[head] = child;
  return Object.keys(base).length ? base : null;
}

class Snapshot {
  root: Json;
  path: string[];
  constructor(root: Json, path: string[]) {
    this.root = root;
    this.path = path;
  }
  val(): Json {
    return getAt(this.root, this.path);
  }
  child(key: unknown): Snapshot {
    if (typeof key !== "string") throw new TypeError("child() exige string");
    return new Snapshot(this.root, [...this.path, ...key.split("/")]);
  }
  parent(): Snapshot {
    return new Snapshot(this.root, this.path.slice(0, -1));
  }
  exists(): boolean {
    return this.val() !== null;
  }
  hasChild(key: string): boolean {
    return this.child(key).exists();
  }
  hasChildren(keys?: string[]): boolean {
    const value = this.val();
    if (value === null || typeof value !== "object") return false;
    return keys ? keys.every((key) => this.hasChild(key)) : true;
  }
  isString(): boolean {
    return typeof this.val() === "string";
  }
  isNumber(): boolean {
    return typeof this.val() === "number";
  }
  isBoolean(): boolean {
    return typeof this.val() === "boolean";
  }
}

interface Context {
  auth: Auth;
  root: Json;
  newRoot: Json;
  now: number;
  query?: Query;
}

/** Como no Firebase, um erro durante a avaliacao (ex.: child(null)) nega o acesso. */
function evaluate(expression: string, ctx: Context, path: string[], vars: Record<string, string>): boolean {
  const names = Object.keys(vars);
  // Metodos de texto das regras do Firebase com o nome equivalente em JavaScript.
  const body = `return (${expression.replace(/\.matches\(/g, ".match(").replace(/\.beginsWith\(/g, ".startsWith(").replace(/\.contains\(/g, ".includes(")});`;
  try {
    const fn = new Function("auth", "root", "data", "newData", "now", "query", ...names, body);
    const args = names.map((name) => vars[name]);
    // No Firebase `auth.token.firebase` sempre existe; aqui completamos o que o teste nao informou.
    const auth = ctx.auth && { ...ctx.auth, token: { ...ctx.auth.token, firebase: { sign_in_provider: "password", ...ctx.auth.token?.firebase } } };
    return Boolean(fn(auth, new Snapshot(ctx.root, []), new Snapshot(ctx.root, path), new Snapshot(ctx.newRoot, path), ctx.now, ctx.query ?? {}, ...args));
  } catch {
    return false;
  }
}

const isNode = (value: unknown): value is RuleNode => typeof value === "object" && value !== null && !Array.isArray(value);

function childRule(node: RuleNode, key: string, vars: Record<string, string>): [RuleNode, Record<string, string>] | null {
  const exact = node[key];
  if (isNode(exact)) return [exact, vars];
  const wildcard = Object.keys(node).find((name) => name.startsWith("$"));
  const next = wildcard ? node[wildcard] : undefined;
  return wildcard && isNode(next) ? [next, { ...vars, [wildcard]: key }] : null;
}

/** Nos de regra da raiz ate `path`, cada um com o caminho e as variaveis $ ja resolvidas. */
function walk(rules: RuleNode, path: string[]) {
  const steps: { node: RuleNode; path: string[]; vars: Record<string, string> }[] = [{ node: rules, path: [], vars: {} }];
  let node = rules;
  let vars: Record<string, string> = {};
  for (let i = 0; i < path.length; i++) {
    const next = childRule(node, path[i], vars);
    if (!next) break;
    [node, vars] = next;
    steps.push({ node, path: path.slice(0, i + 1), vars });
  }
  return steps;
}

function validateBelow(node: RuleNode, path: string[], vars: Record<string, string>, ctx: Context): boolean {
  const value = getAt(ctx.newRoot, path);
  if (value === null) return true;
  const rule = node[".validate"];
  if (typeof rule === "string" && !evaluate(rule, ctx, path, vars)) return false;
  if (typeof value !== "object") return true;
  return Object.keys(value).every((key) => {
    const next = childRule(node, key, vars);
    return !next || validateBelow(next[0], [...path, key], next[1], ctx);
  });
}

export class RulesSimulator {
  rules: RuleNode;
  data: Json;
  now: number;

  constructor(rules: { rules: unknown }, data: Json = null, now = Date.now()) {
    this.rules = rules.rules as RuleNode;
    this.data = prune(data);
    this.now = now;
  }

  canRead(auth: Auth, path: string, query?: Query): boolean {
    const ctx: Context = { auth, root: this.data, newRoot: this.data, now: this.now, query };
    return walk(this.rules, path.split("/")).some(({ node, path: at, vars }) => {
      const rule = node[".read"];
      return typeof rule === "string" && evaluate(rule, ctx, at, vars);
    });
  }

  /** Gravacao multi-caminho: todas as regras sao avaliadas contra o estado final; se uma falhar, nada e gravado. */
  write(auth: Auth, updates: Record<string, Json>): boolean {
    let newRoot = this.data;
    for (const [path, value] of Object.entries(updates)) newRoot = setAt(newRoot, path.split("/"), value);
    const ctx: Context = { auth, root: this.data, newRoot, now: this.now };

    const allowed = Object.keys(updates).every((target) => {
      const path = target.split("/");
      const steps = walk(this.rules, path);
      const granted = steps.some(({ node, path: at, vars }) => {
        const rule = node[".write"];
        return typeof rule === "string" && evaluate(rule, ctx, at, vars);
      });
      if (!granted) return false;
      // .validate vale para os ancestrais (com o no ja mesclado) e para tudo abaixo do caminho gravado.
      // Com RULES_SEM_VALIDATE_NOS_ANCESTRAIS=1 so vale o que esta abaixo: confere que as travas nao dependem desse detalhe do Firebase.
      const ancestorsValid = process.env.RULES_SEM_VALIDATE_NOS_ANCESTRAIS === "1" || steps
        .filter((step) => step.path.length < path.length)
        .every(({ node, path: at, vars }) => {
          const rule = node[".validate"];
          return typeof rule !== "string" || getAt(newRoot, at) === null || evaluate(rule, ctx, at, vars);
        });
      const exact = steps.find((step) => step.path.length === path.length);
      return ancestorsValid && (!exact || validateBelow(exact.node, exact.path, exact.vars, ctx));
    });

    if (allowed) this.data = newRoot;
    return allowed;
  }
}
