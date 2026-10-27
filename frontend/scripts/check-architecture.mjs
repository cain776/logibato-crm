import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
const ranks = { app: 5, pages: 4, features: 3, entities: 2, shared: 1, 'design-system': 1 };
const domainLayers = new Set(['pages', 'features', 'entities']);
const relative = (root, filename) => path.relative(root, filename).replaceAll('\\', '/');

function resolveTarget(root, filename, specifier) {
  if (specifier.startsWith('.')) {
    const resolved = ts.resolveModuleName(
      specifier,
      filename,
      { moduleResolution: ts.ModuleResolutionKind.Bundler, resolveJsonModule: true },
      ts.sys,
    ).resolvedModule;
    return resolved?.resolvedFileName ?? path.resolve(path.dirname(filename), specifier);
  }
  // 현재 별칭은 없지만 별칭으로 계층 검사를 우회할 수 없게 함.
  if (/^[@~]\//.test(specifier)) return path.join(root, specifier.slice(2));
  return undefined;
}

/** 정적으로 해석 가능한 import·export·import()·require·import type·CSS @import를 검사함. */
export function inspectArchitecture(root, filename, source) {
  const from = relative(root, filename);
  const [layer, domain] = from.split('/');
  const violations = [];
  const dependencies = [];
  // 실행 진입점 외 코드는 소유 계층에 둠. 루트 barrel로 계층 검사를 우회하지 못하게 함.
  if (ranks[layer] === undefined && from !== 'main.tsx')
    violations.push(
      `${from}:1 — 소스는 App·Pages·Features·Entities·Shared·design-system 중 소유 계층에 있어야 함`,
    );
  function inspect(specifier, line, typeOnly = false, sessionOnly = false) {
    const target = resolveTarget(root, filename, specifier);
    if (!target) return;
    const to = relative(root, target);
    const [targetLayer, targetDomain] = to.split('/');
    dependencies.push({ from: filename, to: target, typeOnly });
    const report = (message) => violations.push(`${from}:${line} — ${message}: ${specifier}`);
    if (ranks[layer] !== undefined && ranks[targetLayer] === undefined && !to.startsWith('../'))
      report('계층 밖 소스는 내부 공개 진입점으로 참조할 수 없음');
    if (
      ranks[layer] !== undefined &&
      ranks[targetLayer] !== undefined &&
      ranks[layer] < ranks[targetLayer]
    )
      report('하위 계층은 상위 계층에 의존할 수 없음');
    const accessSession =
      layer === 'entities' && sessionOnly && to.replace(/\.tsx?$/, '') === 'entities/access/model';
    if (
      domainLayers.has(layer) &&
      layer === targetLayer &&
      domain !== targetDomain &&
      !accessSession
    )
      report('같은 계층의 다른 도메인은 상위 계층에서 조합해야 함');
    if (layer === 'app' && /^entities\/(?:admin|navigation)\/demo(?:\/|$)/.test(to))
      report('App은 메뉴 정의만 등록하고 샘플 행은 화면에서 읽어야 함');
  }
  if (filename.endsWith('.css')) {
    for (const match of source.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g))
      inspect(match[1], source.slice(0, match.index).split('\n').length);
    return { violations, dependencies };
  }
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  function visit(node) {
    let specifier;
    let typeOnly = false;
    let sessionOnly = false;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      specifier = node.moduleSpecifier;
      const clause = ts.isImportDeclaration(node) ? node.importClause : node;
      const bindings = ts.isImportDeclaration(node) ? clause?.namedBindings : node.exportClause;
      typeOnly = !!clause?.isTypeOnly;
      if (bindings && (ts.isNamedImports(bindings) || ts.isNamedExports(bindings))) {
        if (
          !clause?.name &&
          bindings.elements.length &&
          bindings.elements.every((item) => item.isTypeOnly)
        )
          typeOnly = true;
        // Session은 업무 Entity 조회의 인가 입력 계약임. 값·별표 재노출·다른 IAM 타입은 예외가 아님.
        sessionOnly =
          ts.isImportDeclaration(node) &&
          typeOnly &&
          !clause?.name &&
          bindings.elements.length === 1 &&
          (bindings.elements[0].propertyName ?? bindings.elements[0].name).text === 'Session';
      }
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
      typeOnly = true;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(ast) === 'require')
    ) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier))
      inspect(
        specifier.text,
        ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
        typeOnly,
        sessionOnly,
      );
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return { violations, dependencies };
}

/** 타입 전용 관계는 실행 코드 순환 검사에서 제외함. */
export function findRuntimeCycles(dependencies) {
  const graph = new Map();
  for (const { from, to, typeOnly } of dependencies) {
    if (typeOnly) continue;
    if (!graph.has(from)) graph.set(from, new Set());
    graph.get(from).add(to);
  }
  const finished = new Set();
  const active = new Set();
  const chain = [];
  const cycles = [];
  function visit(filename) {
    if (active.has(filename)) {
      cycles.push([...chain.slice(chain.indexOf(filename)), filename]);
      return;
    }
    if (finished.has(filename)) return;
    active.add(filename);
    chain.push(filename);
    for (const target of graph.get(filename) ?? []) visit(target);
    chain.pop();
    active.delete(filename);
    finished.add(filename);
  }
  for (const filename of graph.keys()) visit(filename);
  return cycles;
}

async function inspectDirectory(directory) {
  const violations = [];
  const dependencies = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    const result = entry.isDirectory()
      ? await inspectDirectory(filename)
      : /\.(?:[jt]sx?|css)$/.test(entry.name)
        ? inspectArchitecture(sourceRoot, filename, await readFile(filename, 'utf8'))
        : undefined;
    if (result) {
      violations.push(...result.violations);
      dependencies.push(...result.dependencies);
    }
  }
  return { violations, dependencies };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { violations, dependencies } = await inspectDirectory(sourceRoot);
  for (const cycle of findRuntimeCycles(dependencies))
    violations.push(
      `실행 코드 순환 의존: ${cycle.map((filename) => relative(sourceRoot, filename)).join(' → ')}`,
    );
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  } else
    console.log('구조 검사 통과: 계층 방향·도메인 경계·메뉴 샘플 분리·실행 코드 순환 검사 완료.');
}
