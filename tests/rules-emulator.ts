/**
 * Mesma interface do RulesSimulator (write / canRead), mas quem decide e o emulador REAL do Realtime Database: o mesmo
 * compilador e o mesmo motor de regras do Firebase. Serve para conferir que o simulador (JavaScript) nao esta mais permissivo
 * ou mais restritivo do que o servidor de verdade.
 *
 * Como usar (o emulador precisa estar de pe; ele roda em Java):
 *   java -jar ~/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar --host 127.0.0.1 --port 9000
 *   RTDB_EMULATOR=http://127.0.0.1:9000 npm test        (PowerShell: $env:RTDB_EMULATOR="http://127.0.0.1:9000"; npm test)
 *
 * Diferencas propositais: `now` (relogio do servidor) e trocado pelo mesmo numero fixo que o simulador usa, para os testes
 * continuarem deterministas; cada instancia usa um "namespace" proprio do emulador, entao os testes nao se misturam.
 */
import { execFileSync } from "node:child_process";
import type { Auth, Json, Query } from "./rules-simulator.ts";

const curl = process.platform === "win32" ? "curl.exe" : "curl";
let counter = 0;

function http(method: string, url: string, body?: string, headers: Record<string, string> = {}): { status: number; body: string } {
  const args = ["-sS", "-X", method, "-w", "\n%{http_code}"];
  for (const [name, value] of Object.entries(headers)) args.push("-H", `${name}: ${value}`);
  if (body !== undefined) args.push("--data-binary", "@-");
  args.push(url);
  const out = execFileSync(curl, args, { input: body, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const cut = out.lastIndexOf("\n");
  return { status: Number(out.slice(cut + 1)), body: out.slice(0, cut) };
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Token sem assinatura, como o emulador aceita: uid + as reivindicacoes que as regras leem (auth.token.firebase...). */
function token(auth: NonNullable<Auth>, project: string): string {
  const issued = Math.floor(Date.now() / 1000);
  const second = auth.token?.firebase?.sign_in_second_factor;
  return `${b64({ alg: "none", kid: "fake" })}.${b64({
    iat: issued,
    exp: issued + 3600,
    auth_time: issued,
    iss: `https://securetoken.google.com/${project}`,
    aud: project,
    sub: auth.uid,
    user_id: auth.uid,
    firebase: { sign_in_provider: "password", identities: {}, ...(second ? { sign_in_second_factor: second } : {}) },
  })}.`;
}

export const emulatorHost = (): string | null => process.env.RTDB_EMULATOR ?? null;

/** Troca a variavel `now` das regras pelo valor fixo dos testes (nao toca em 'textos' nem em nomes como `know` ou `.now`). */
function pinNow(rules: unknown, now: number): string {
  return JSON.stringify(rules).replace(/(?<![\w$.'])now(?![\w$'])/g, String(now));
}

export class EmulatorRules {
  private readonly namespace: string;
  private readonly host: string;
  /** Respostas inesperadas (nem 200 nem "permissao negada"): aparecem no fim para alguem olhar. */
  static unexpected: string[] = [];

  constructor(rules: { rules: unknown }, data: Json = null, now = Date.now()) {
    this.host = emulatorHost() ?? "http://127.0.0.1:9000";
    this.namespace = `fm${process.pid}n${++counter}`;
    const loaded = http("PUT", `${this.host}/.settings/rules.json?ns=${this.namespace}`, pinNow(rules, now), { Authorization: "Bearer owner", "Content-Type": "application/json" });
    if (loaded.status !== 200) throw new Error(`o emulador recusou as regras: ${loaded.body}`);
    if (data !== null) {
      const seeded = http("PUT", `${this.host}/.json?ns=${this.namespace}`, JSON.stringify(data), { Authorization: "Bearer owner", "Content-Type": "application/json" });
      if (seeded.status !== 200) throw new Error(`nao consegui gravar os dados iniciais: ${seeded.body}`);
    }
  }

  /** Todos os dados do namespace (para copiar o estado para outra instancia com outro "agora"). */
  get data(): Json {
    const all = http("GET", `${this.host}/.json?ns=${this.namespace}`, undefined, { Authorization: "Bearer owner" });
    return all.status === 200 ? (JSON.parse(all.body) as Json) : null;
  }

  private url(path: string, auth: Auth, extra = ""): string {
    const base = `${this.host}/${path}.json?ns=${this.namespace}${extra}`;
    return auth ? `${base}&auth=${token(auth, this.namespace)}` : base;
  }

  private verdict(label: string, response: { status: number; body: string }): boolean {
    if (response.status === 200) return true;
    if (response.status !== 401 && response.status !== 403) EmulatorRules.unexpected.push(`${label} -> HTTP ${response.status} ${response.body.slice(0, 160)}`);
    return false;
  }

  canRead(auth: Auth, path: string, query?: Query): boolean {
    let extra = "";
    if (query?.orderByChild) extra += `&orderBy=${encodeURIComponent(JSON.stringify(query.orderByChild))}`;
    if (query?.equalTo !== undefined) extra += `&equalTo=${encodeURIComponent(JSON.stringify(query.equalTo))}`;
    return this.verdict(`GET ${path}`, http("GET", this.url(path, auth, extra)));
  }

  write(auth: Auth, updates: Record<string, Json>): boolean {
    return this.verdict(`PATCH ${Object.keys(updates).slice(0, 3).join(", ")}`, http("PATCH", this.url("", auth), JSON.stringify(updates), { "Content-Type": "application/json" }));
  }
}
