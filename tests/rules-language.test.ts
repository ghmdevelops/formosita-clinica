/**
 * O simulador de regras roda as expressoes como JavaScript, que aceita muito mais do que a linguagem de regras do Realtime
 * Database (ex.: String.substring nao existe la e o Firebase recusou a publicacao). Este teste confere TODAS as expressoes de
 * database.rules.json contra o que a linguagem de regras de fato oferece:
 *   https://firebase.google.com/docs/reference/security/database
 *   https://firebase.google.com/docs/reference/security/database/regex
 */
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const RULES_URL = new URL("../database.rules.json", import.meta.url);
const rules = JSON.parse(readFileSync(RULES_URL, "utf8")) as { rules: Node };

type Node = { [key: string]: unknown };
type Kind = "snapshot" | "any" | "string" | "boolean" | "number";

/** RuleDataSnapshot: o que cada metodo devolve. */
const SNAPSHOT: Record<string, Kind> = { child: "snapshot", parent: "snapshot", val: "any", exists: "boolean", hasChild: "boolean", hasChildren: "boolean", getPriority: "any", isNumber: "boolean", isString: "boolean", isBoolean: "boolean" };
/** String: so estes metodos (e a propriedade length). */
const STRING: Record<string, Kind> = { contains: "boolean", beginsWith: "boolean", endsWith: "boolean", replace: "string", toLowerCase: "string", toUpperCase: "string", matches: "boolean" };
const ROOTS: Record<string, Kind> = { data: "snapshot", newData: "snapshot", root: "snapshot", auth: "any", query: "any", now: "number" };
const QUERY_PROPS = new Set(["orderByChild", "orderByKey", "orderByValue", "orderByPriority", "equalTo", "startAt", "endAt", "limitToFirst", "limitToLast"]);
const LITERALS = new Set(["true", "false", "null"]);

interface Masked {
  /** A expressao com o miolo dos textos e das expressoes regulares trocado por "#" (as posicoes se mantem). */
  text: string;
  regexes: { pattern: string; flags: string }[];
}

/** Troca o conteudo de 'textos' e /regex/ por "#" para nao confundir parenteses e pontos de dentro deles com codigo. */
function mask(expression: string): Masked {
  let out = "";
  const regexes: Masked["regexes"] = [];
  for (let index = 0; index < expression.length; index++) {
    const char = expression[index];
    if (char === "'") {
      const end = expression.indexOf("'", index + 1);
      if (end < 0) throw new Error(`texto sem fechar: ${expression}`);
      out += `'${"#".repeat(end - index - 1)}'`;
      index = end;
    } else if (char === "/" && /matches\($/.test(expression.slice(0, index))) {
      let end = index + 1;
      let inClass = false;
      while (end < expression.length && (inClass || expression[end] !== "/")) {
        if (expression[end] === "\\") end++;
        else if (expression[end] === "[") inClass = true;
        else if (expression[end] === "]") inClass = false;
        end++;
      }
      let flagsEnd = end + 1;
      while (/[a-z]/.test(expression[flagsEnd] ?? "")) flagsEnd++;
      regexes.push({ pattern: expression.slice(index + 1, end), flags: expression.slice(end + 1, flagsEnd) });
      out += `/${"#".repeat(end - index - 1)}/${expression.slice(end + 1, flagsEnd)}`;
      index = flagsEnd - 1;
    } else out += char;
  }
  return { text: out, regexes };
}

function closing(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === "(") depth++;
    else if (text[index] === ")" && --depth === 0) return index;
  }
  return -1;
}

/** Problemas de uma expressao de regra (lista vazia = ok). */
function lint(expression: string, variables: Set<string>): string[] {
  const problems: string[] = [];
  let masked: Masked;
  try {
    masked = mask(expression);
  } catch (error) {
    return [(error as Error).message];
  }

  for (const token of ["=>", "`", ";", "${"]) if (masked.text.includes(token)) problems.push(`construcao fora da linguagem de regras: ${token}`);
  for (const word of masked.text.matchAll(/(?<![\w$.])(function|typeof|new|Math|Number|parseInt|JSON|Date|String|Object|Array)(?![\w$])/g)) problems.push(`construcao fora da linguagem de regras: ${word[1]}`);

  for (const { pattern, flags } of masked.regexes) {
    if (flags.replace("i", "")) problems.push(`flag de regex nao suportada: /${pattern}/${flags}`);
    if (/\(\?/.test(pattern)) problems.push(`grupo especial nao suportado: /${pattern}/`);
    if (/\\[bB1-9]/.test(pattern)) problems.push(`\\b e retrovisor nao sao suportados: /${pattern}/`);
    if (/[*+?}]\?/.test(pattern.replace(/\\./g, ""))) problems.push(`quantificador "preguicoso" nao suportado: /${pattern}/`);
    const flat = pattern.replace(/\[(?:\\.|[^\]])*\]/g, "[]").replace(/\\./g, "x");
    if (flat.indexOf("^") > 0 || flat.includes("^", 1)) problems.push(`"^" so pode ser a primeira letra do padrao: /${pattern}/`);
    if (flat.slice(0, -1).includes("$")) problems.push(`"$" so pode ser a ultima letra do padrao: /${pattern}/`);
  }

  const text = masked.text;
  for (const match of text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)/g)) {
    const name = match[1];
    if (LITERALS.has(name)) continue;
    let kind: Kind;
    if (name in ROOTS) kind = ROOTS[name];
    else if (name.startsWith("$")) {
      if (!variables.has(name)) problems.push(`variavel ${name} nao existe neste caminho`);
      kind = "string";
    } else {
      problems.push(`identificador desconhecido: ${name}`);
      continue;
    }
    let position = (match.index ?? 0) + name.length;
    while (text[position] === ".") {
      const property = /^\.([A-Za-z_][\w]*)/.exec(text.slice(position));
      if (!property) break;
      const member = property[1];
      position += property[0].length;
      if (text[position] === "(") {
        const table = kind === "snapshot" ? SNAPSHOT : kind === "any" || kind === "string" ? STRING : {};
        if (!(member in table)) problems.push(`No such method/property '${member}' (em ${kind === "snapshot" ? "RuleDataSnapshot" : kind})`);
        kind = table[member] ?? "any";
        const end = closing(text, position);
        if (end < 0) {
          problems.push("parenteses sem fechar");
          break;
        }
        position = end + 1;
      } else if (member === "length" && (kind === "any" || kind === "string")) kind = "number";
      else if (name === "query" && QUERY_PROPS.has(member)) kind = "any";
      else if (name === "auth" && kind === "any") kind = "any";
      else problems.push(`No such method/property '${member}' (em ${kind})`);
    }
    if (text[position] === "(" && position === (match.index ?? 0) + name.length) problems.push(`${name}(...) nao e uma funcao das regras`);
  }

  // Sintaxe: compila (sem executar) como expressao JavaScript.
  try {
    new Function("data", "newData", "root", "auth", "query", "now", ...variables, `return (${expression});`);
  } catch (error) {
    problems.push(`sintaxe invalida: ${(error as Error).message}`);
  }
  return problems;
}

function walk(node: Node, path: string[], variables: Set<string>, visit: (where: string, key: string, expression: string, variables: Set<string>) => void) {
  const own = new Set(variables);
  for (const key of Object.keys(node)) if (key.startsWith("$")) own.add(key);
  for (const [key, value] of Object.entries(node)) {
    if (key === ".read" || key === ".write" || key === ".validate") {
      if (typeof value === "string") visit(path.join("/"), key, value, own);
      else assert.equal(typeof value, "boolean", `${path.join("/")}/${key} precisa ser texto ou booleano`);
    } else if (key === ".indexOn") {
      assert.ok(Array.isArray(value) && value.every((item) => typeof item === "string"), `${path.join("/")}/.indexOn precisa ser lista de textos`);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = new Set(own);
      if (key.startsWith("$")) child.add(key);
      walk(value as Node, path.concat(key), child, visit);
    }
  }
}

test("regras: toda expressao usa so o que a linguagem de regras do Realtime Database oferece", () => {
  const problems: string[] = [];
  let count = 0;
  walk(rules.rules, ["rules"], new Set(), (where, key, expression, variables) => {
    count++;
    for (const problem of lint(expression, variables)) problems.push(`${where}/${key}: ${problem}`);
  });
  assert.ok(count > 200, `esperava varias expressoes, achei ${count}`);
  assert.deepEqual(problems, []);
});

test("regras: o verificador pega o que o Firebase recusa (ex.: substring)", () => {
  const vars = new Set(["$clinicId"]);
  assert.match(lint("newData.child('date').val().substring(0, 7).length > 1", vars).join(), /No such method\/property 'substring'/);
  assert.match(lint("newData.child('x').matches(/^a$/)", vars).join(), /No such method\/property 'matches'/, "matches e de texto, nao do no");
  assert.match(lint("newData.child('x').val().startsWith('a')", vars).join(), /startsWith/, "o nome certo e beginsWith");
  assert.match(lint("newData.val() === $outro", vars).join(), /\$outro/);
  assert.match(lint("Math.abs(newData.val()) > 1", vars).join(), /Math/);
  assert.match(lint("newData.val().matches(/(?:a)/)", vars).join(), /grupo especial/);
  assert.match(lint("newData.val().matches(/a^b/)", vars).join(), /\^/);
  assert.match(lint("newData.val().matches(/^a$/g)", vars).join(), /flag/);
  assert.match(lint("newData.hasChildren(['a'] && )", vars).join(), /sintaxe/);
  assert.deepEqual(lint("newData.child('d').val().matches(/^\\d{4}-\\d{2}$/) && $clinicId.length > 1 && auth.token.firebase.sign_in_second_factor != null && newData.val() % 1 === 0 && -newData.val() < now", vars), []);
  assert.deepEqual(lint("query.orderByChild === 'memberId' && query.equalTo === auth.uid", vars), []);
});

test("regras: tamanho do arquivo cabe no limite do Firebase (256 KB)", () => {
  assert.ok(statSync(RULES_URL).size < 250_000, `database.rules.json tem ${statSync(RULES_URL).size} bytes`);
});
