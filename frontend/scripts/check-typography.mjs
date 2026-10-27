import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
/** 규칙 블록 안에 이 표시와 이유를 적은 주석이 있으면 해당 블록만 예외로 둠. */
const exceptionMarker = 'typography-exception:';
const cssRules = {
  'font-size': [/^var\(--lb-font-size-[a-z-]+\)$|^inherit$/, 'var(--lb-font-size-*)'],
  'font-weight': [/^var\(--lb-font-weight-[a-z]+\)$|^inherit$/, 'var(--lb-font-weight-*)'],
  'line-height': [/^var\(--lb-line-height-[a-z]+\)$|^inherit$/, 'var(--lb-line-height-*)'],
  'letter-spacing': [/^var\(--lb-letter-spacing-[a-z]+\)$|^normal$/, 'var(--lb-letter-spacing-*)'],
  'font-family': [/^inherit$/, 'base.css 폰트 스택 상속'],
  font: [/^inherit$/, 'font: inherit'],
};
const tailwindTypography =
  /^(?:text-(?:xs|sm|base|lg|[2-9]?xl|\[.+\])|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)|leading-.+)$/;
const styleProperties = new Set(['font', 'fontSize', 'fontWeight', 'lineHeight', 'fontFamily']);
const violations = [];

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const filename = path.join(directory, entry.name);
      return entry.isDirectory() ? sourceFiles(filename) : [filename];
    }),
  );
  return nested.flat();
}

function report(filename, line, message) {
  violations.push(`${path.relative(sourceRoot, filename)}:${line} — ${message}`);
}

function checkCss(filename, source) {
  // base.css의 :root·@font-face가 토큰과 폰트 스택의 원문임.
  const isBase =
    path.relative(sourceRoot, filename).replaceAll('\\', '/') === 'design-system/styles/base.css';
  let selector = '';
  let block = '';
  source.split(/\r?\n/).forEach((line, index) => {
    if (line.includes('{')) {
      selector = line.slice(0, line.indexOf('{')).trim();
      block = '';
    }
    block += `${line}\n`;
    const declaration = line.match(
      /^\s*(font-size|font-weight|line-height|letter-spacing|font-family|font)\s*:\s*(.*?);?\s*$/,
    );
    if (!declaration) return;
    const [, property, value] = declaration;
    if (isBase && (selector === ':root' || selector === '@font-face')) return;
    if (block.includes(exceptionMarker)) return;
    const [allowed, expected] = cssRules[property];
    if (!allowed.test(value))
      report(
        filename,
        index + 1,
        `${property}: ${value || '(여러 줄 값)'} 대신 ${expected}를 사용해야 함.`,
      );
  });
}

function checkScript(filename, source) {
  const ast = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const lineOf = (node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(ast);
      if (name === 'className') {
        const texts = [];
        const collect = (child) => {
          if (ts.isStringLiteral(child) || ts.isNoSubstitutionTemplateLiteral(child))
            texts.push(child.text);
          if (ts.isTemplateExpression(child)) {
            texts.push(child.head.text, ...child.templateSpans.map((span) => span.literal.text));
          }
          ts.forEachChild(child, collect);
        };
        collect(node.initializer);
        for (const token of texts.join(' ').split(/\s+/)) {
          if (tailwindTypography.test(token)) {
            report(
              filename,
              lineOf(node),
              `Tailwind 글자 클래스 ${token} 대신 CSS 역할 토큰을 사용해야 함.`,
            );
          }
        }
      }
      if (name === 'style') {
        const visitStyle = (child) => {
          if (
            ts.isPropertyAssignment(child) &&
            styleProperties.has(child.name.getText(ast).replace(/['"]/g, ''))
          ) {
            report(
              filename,
              lineOf(child),
              `인라인 ${child.name.getText(ast)} 대신 CSS 역할 토큰을 사용해야 함.`,
            );
          }
          ts.forEachChild(child, visitStyle);
        };
        visitStyle(node.initializer);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
}

for (const filename of await sourceFiles(sourceRoot)) {
  if (filename.endsWith('.css')) checkCss(filename, await readFile(filename, 'utf8'));
  else if (/\.[jt]sx$/.test(filename)) checkScript(filename, await readFile(filename, 'utf8'));
}
if (violations.length) {
  console.error(violations.join('\n'));
  process.exitCode = 1;
} else console.log('글자 규칙 검사 통과: 크기·굵기·줄높이·서체가 base.css 역할 토큰만 사용함.');
