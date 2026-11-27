import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";
import { CLIENT_MESSAGE_SCOPES, clientMessages, type ClientMessageScope } from "@/lib/i18n/client-messages";

describe("client translation payloads", () => {
  for (const locale of routing.locales) {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    it(`${locale} keeps shell and interactive detail copy without unrelated catalogs`, () => {
      const shell = clientMessages(messages, "shell");
      const champion = clientMessages(messages, "champion");
      const augment = clientMessages(messages, "augment");
      for (const scoped of [shell, champion, augment]) {
        expect(scoped.nav).toEqual(messages.nav);
        expect(scoped.auth).toEqual(messages.auth);
        expect(scoped.bc).toEqual(messages.bc);
        expect(scoped).not.toHaveProperty("damageSim");
        expect(scoped).not.toHaveProperty("privacy");
        expect(scoped).not.toHaveProperty("metadata");
        expect(scoped.patchNotes).toEqual({ patchLabel: messages.patchNotes.patchLabel, sections: messages.patchNotes.sections });
        expect(JSON.stringify(scoped)).not.toContain("undefined");
      }
      expect(champion.champion).toEqual(messages.champion);
      expect(champion.planMeter).toHaveProperty("tabLocked", messages.planMeter.tabLocked);
      expect(champion.member).toHaveProperty("follow", messages.member.follow);
      expect(augment.augments).toEqual(Object.fromEntries(
        ["whoStrong", "whoWeak", "whoNone", "whoMoreLead", "whoMoreCta"].map((key) => [key, messages.augments[key]]),
      ));
      expect(augment.augList).toHaveProperty("synVsAll", messages.augList.synVsAll);
      expect(augment).not.toHaveProperty("champion");
    });
  }
});

// Inspect source rather than rendered states: this includes closed dialogs,
// empty results, failed requests and signed-in branches without mocking them.
const root = path.resolve("src");
const compilerOptions: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  baseUrl: process.cwd(),
  paths: { "@/*": ["src/*"] },
};
const sourceCache = new Map<string, ts.SourceFile>();
function source(file: string): ts.SourceFile {
  if (!sourceCache.has(file)) sourceCache.set(file, ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true));
  return sourceCache.get(file)!;
}
function visit(node: ts.Node, fn: (node: ts.Node) => void): void {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}
function unwrap(node: ts.Expression): ts.Expression {
  return ts.isAsExpression(node) || ts.isTypeAssertionExpression(node) || ts.isParenthesizedExpression(node)
    ? unwrap(node.expression) : node;
}
function routes(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? routes(file) : /^(page|layout|loading|error|not-found)\.tsx$/.test(entry.name) ? [file] : [];
  });
}
function routeScope(file: string): ClientMessageScope | "full" {
  const tree = source(file);
  const page = tree.statements.find((node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && !!node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword));
  const scopes = new Set<ClientMessageScope | "full">();
  if (page?.body) {
    const returns = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) return;
      if (ts.isReturnStatement(node) && node.expression) {
        const expression = unwrap(node.expression);
        if (ts.isJsxElement(expression) && expression.openingElement.tagName.getText() === "ClientMessages") {
          const scope = expression.openingElement.attributes.properties.find((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === "scope");
          if (!scope) scopes.add("full");
          else {
            if (!ts.isJsxAttribute(scope) || !scope.initializer || !ts.isStringLiteral(scope.initializer)) throw new Error(`Nonliteral ClientMessages scope: ${file}`);
            const value = scope.initializer.text;
            if (!(CLIENT_MESSAGE_SCOPES as readonly string[]).includes(value)) throw new Error(`Unknown scope: ${value}`);
            scopes.add(value as ClientMessageScope);
          }
        } else scopes.add("shell");
      }
      ts.forEachChild(node, returns);
    };
    returns(page.body);
  }
  if (scopes.size > 1) throw new Error(`Mixed provider coverage needs review: ${file}`);
  return [...scopes][0] ?? "shell";
}
type Requirement = { file: string; key: string };
function requirements(entry: string): Requirement[] {
  const result: Requirement[] = [];
  const seen = new Set<string>();
  function walk(file: string, inheritedClient: boolean): void {
    const tree = source(file);
    const client = inheritedClient || tree.statements.some((node) => ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression) && node.expression.text === "use client");
    const identity = `${file}:${client}`;
    if (seen.has(identity)) return;
    seen.add(identity);
    const hooks = new Set<string>();
    for (const node of tree.statements) {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === "next-intl") {
        const bindings = node.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const binding of bindings.elements) {
            const imported = (binding.propertyName ?? binding.name).text;
            if (imported === "useTranslations") hooks.add(binding.name.text);
            if (client && ["useMessages", "createTranslator"].includes(imported)) throw new Error(`Unbounded client messages require review: ${file}`);
          }
        } else if (client) throw new Error(`Unrecognized next-intl import: ${file}`);
      }
    }
    if (client) visit(tree, (node) => {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !hooks.has(node.expression.text)) return;
      const namespace = node.arguments[0];
      if (!namespace || !ts.isStringLiteral(namespace) || !ts.isVariableDeclaration(node.parent) || !ts.isIdentifier(node.parent.name)) throw new Error(`Unbounded translation hook: ${file}`);
      const binding = node.parent.name;
      const name = binding.text;
      let scope: ts.Node = node.parent;
      while (scope.parent && !ts.isBlock(scope)) scope = scope.parent;
      visit(scope, (reference) => {
        if (!ts.isIdentifier(reference) || reference.text !== name || reference === binding) return;
        const parent = reference.parent;
        if (ts.isArrayLiteralExpression(parent) && ts.isCallExpression(parent.parent)
          && parent.parent.arguments[1] === parent && ts.isIdentifier(parent.parent.expression)
          && ["useEffect", "useMemo", "useCallback"].includes(parent.parent.expression.text)) return;
        let call: ts.Node = reference.parent;
        if (ts.isPropertyAccessExpression(call) && call.expression === reference) call = call.parent;
        if (ts.isCallExpression(call) && (call.expression === reference || (ts.isPropertyAccessExpression(call.expression) && call.expression.expression === reference))) {
          const argument = call.arguments[0];
          const key = argument && unwrap(argument);
          const suffix = key && (ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key))
            ? key.text
            : key && ts.isTemplateExpression(key) ? key.head.text.slice(0, Math.max(0, key.head.text.lastIndexOf("."))) : "";
          result.push({ file, key: [namespace.text, suffix].filter(Boolean).join(".") });
        } else {
          // Passing a translator to a helper, or an arbitrary dynamic key,
          // requires the whole namespace; never guess its possible values.
          result.push({ file, key: namespace.text });
        }
      });
    });
    visit(tree, (node) => {
      let specifier: string | undefined;
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        if ((ts.isExportDeclaration(node) && node.isTypeOnly) || (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly)) return;
        specifier = node.moduleSpecifier.text;
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (!node.arguments[0] || !ts.isStringLiteral(node.arguments[0])) throw new Error(`Dynamic import needs coverage review: ${file}`);
        specifier = node.arguments[0].text;
      }
      if (!specifier || (!specifier.startsWith("@/") && !specifier.startsWith("."))) return;
      if (/\.(css|json|svg|png|woff2?)$/.test(specifier)) return;
      const resolved = ts.resolveModuleName(specifier, file, compilerOptions, ts.sys).resolvedModule?.resolvedFileName;
      if (!resolved) throw new Error(`Unresolved local dependency: ${file}: ${specifier}`);
      if (resolved.startsWith(`${root}${path.sep}`) && /\.tsx?$/.test(resolved)) walk(resolved, client);
    });
  }
  walk(entry, false);
  return result;
}
function valueAt(messages: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined, messages);
}

// The whole catalog is about 34 KB gzipped in every page's Flight data (en,
// 2026-11-27 build). Every page, crawled or not, gets a scoped copy.
describe("no page sends the whole catalog", () => {
  for (const route of routes(path.join(root, "app/[locale]")).map((file) => path.relative(path.join(root, "app/[locale]"), file))) {
    it(route, () => {
      expect(routeScope(path.join(root, "app/[locale]", route))).not.toBe("full");
    });
  }
  it("each scoped catalog leaves out unrelated namespaces", () => {
    const messages = JSON.parse(readFileSync("messages/en.json", "utf8"));
    for (const scope of CLIENT_MESSAGE_SCOPES) {
      const scoped = clientMessages(messages, scope);
      for (const unrelated of ["metadata", "privacy", "damageSim"]) {
        if (scope === unrelated) continue;
        expect(scoped, `${scope}: ${unrelated}`).not.toHaveProperty(unrelated);
      }
      expect(JSON.stringify(scoped).length, scope).toBeLessThan(JSON.stringify(messages).length / 2);
    }
  });
});

describe("reachable client translation coverage", () => {
  const entries = routes(path.join(root, "app/[locale]"))
    .map((file) => ({ file, scope: routeScope(file) }))
    .filter((entry): entry is { file: string; scope: ClientMessageScope } => entry.scope !== "full")
    .map((entry) => ({ ...entry, required: requirements(entry.file) }));
  for (const locale of routing.locales) {
    it(`${locale} supplies every reachable client key, including unrendered states`, () => {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
      for (const { file, scope, required } of entries) {
        const selected = clientMessages(messages, scope);
        for (const requirement of required) {
          const label = `${locale}: ${path.relative(root, file)} -> ${path.relative(root, requirement.file)}: ${requirement.key}`;
          expect(valueAt(messages, requirement.key), label).toBeDefined();
          expect(valueAt(selected, requirement.key), label).toEqual(valueAt(messages, requirement.key));
        }
      }
    });
  }
  it("detects an omitted interaction-only search error message", () => {
    const messages = JSON.parse(readFileSync("messages/en.json", "utf8"));
    const selected = clientMessages(messages, "shell");
    delete (selected.dashboard as Record<string, unknown>).searchFailed;
    const required = requirements(path.join(root, "app/[locale]/layout.tsx"));
    expect(required.filter(({ key }) => valueAt(selected, key) === undefined).map(({ key }) => key)).toContain("dashboard.searchFailed");
  });
});
