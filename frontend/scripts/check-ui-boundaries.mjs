import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));

/** 디자인 시스템은 업무 계층·API를 가져오지 않으며 과거 UI 경로를 다시 만들지 않음. */
export function inspectModule(root, filename, source) {
  const relative = path.relative(root, filename).replaceAll('\\', '/');
  const designSystem = relative.startsWith('design-system/');
  const violations = [];
  const report = (node, message) => {
    const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast));
    violations.push(`${relative}:${line + 1} — ${message}`);
  };
  const ast = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const visit = (node) => {
    let specifier;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
      specifier = node.moduleSpecifier;
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(ast) === 'require')
    )
      specifier = node.arguments[0];
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const name = specifier.text;
      if (/(?:^|\/)shared\/(?:ui|styles|layout)(?:\/|$)/.test(name))
        report(node, '과거 shared/ui·styles·layout 대신 design-system을 사용해야 함.');
      if (designSystem) {
        const resolved = name.startsWith('.')
          ? path.resolve(path.dirname(filename), name)
          : ts.resolveModuleName(
              name,
              filename,
              { moduleResolution: ts.ModuleResolutionKind.Bundler },
              ts.sys,
            ).resolvedModule?.resolvedFileName;
        const target = resolved && path.relative(root, resolved).replaceAll('\\', '/');
        if (
          target &&
          (name.startsWith('.') || !target.startsWith('../')) &&
          target !== 'design-system' &&
          !target.startsWith('design-system/')
        )
          report(node, `디자인 시스템은 앱·업무·shared 코드에 의존할 수 없음: ${name}`);
        if (/^[@~]?\/?(?:app|pages|features|entities|shared)\//.test(name))
          report(node, `디자인 시스템에서 업무 별칭을 가져올 수 없음: ${name}`);
      }
    }
    const nativeJsx =
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(ast) === 'select';
    const nativeFactory =
      ts.isCallExpression(node) &&
      ['createElement', 'React.createElement'].includes(node.expression.getText(ast)) &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === 'select';
    if (nativeJsx || nativeFactory)
      report(node, '기본 select 대신 design-system의 Select를 사용해야 함.');
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return violations;
}

async function checkDirectory(directory) {
  const violations = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (
        /^shared\/(ui|layout|styles)$/.test(
          path.relative(sourceRoot, filename).replaceAll('\\', '/'),
        )
      )
        violations.push(`${filename} — 폐기한 공통 UI 폴더를 다시 만들 수 없음.`);
      violations.push(...(await checkDirectory(filename)));
    } else if (/\.[jt]sx?$/.test(entry.name)) {
      violations.push(...inspectModule(sourceRoot, filename, await readFile(filename, 'utf8')));
    } else if (
      entry.name.endsWith('.css') &&
      filename.startsWith(path.join(sourceRoot, 'design-system'))
    ) {
      const source = await readFile(filename, 'utf8');
      for (const [, imported] of source.matchAll(/@import\s+['"](\.[^'"]+)['"]/g)) {
        const target = path
          .relative(sourceRoot, path.resolve(path.dirname(filename), imported))
          .replaceAll('\\', '/');
        if (!target.startsWith('design-system/'))
          violations.push(`${filename} — 디자인 시스템 CSS는 외부 화면 CSS를 가져올 수 없음.`);
      }
    }
  }
  return violations;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = await checkDirectory(sourceRoot);
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  } else console.log('UI 경계 검사 통과: 디자인 시스템 독립성·과거 경로·기본 select 검사 완료.');
}
