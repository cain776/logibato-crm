import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
/** 원시 색·그림자·모서리·z-index 값은 이 파일에만 둠. */
const tokenFile = 'design-system/styles/tokens.css';
/** 규칙 블록 안에 이 표시와 이유를 적은 주석이 있으면 해당 블록만 예외로 둠. */
const exceptionMarker = 'style-exception:';
const rawColor = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|\b(?:white|black)\b/i;
const radiusValue =
  /^(?:0|inherit|var\(--lb-radius(?:-lg|-full)?\))(?:\s+(?:0|var\(--lb-radius(?:-lg|-full)?\)))*$/;
// 반응형 분기점은 tokens.css의 표준 값만 씀. CSS 변수를 @media에 쓸 수 없어 값으로 검사하며 min-width는 +1px임.
const breakpoints = { max: [600, 900, 1200, 1400], min: [601, 901, 1201, 1401] };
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

const files = await sourceFiles(sourceRoot);
const read = (filename) =>
  readFile(filename, 'utf8').then((text) => ({
    relative: path.relative(sourceRoot, filename).replaceAll('\\', '/'),
    text,
  }));
const sources = await Promise.all(files.filter((file) => file.endsWith('.css')).map(read));
const scripts = await Promise.all(files.filter((file) => /\.tsx?$/.test(file)).map(read));
// 정의되지 않은 --lb-* 변수를 참조하면 브라우저가 조용히 무시하므로 막음.
// CSS 정의와 컴포넌트가 인라인 스타일로 넣는 정의('--lb-grid-header-height': ...)를 함께 인정함.
// Radix 등 라이브러리가 실행 중에 넣는 변수는 앱 토큰이 아니므로 검사하지 않음.
const defined = new Set([
  ...sources.flatMap(({ text }) => [...text.matchAll(/(--lb-[\w-]+)\s*:/g)].map((m) => m[1])),
  ...scripts.flatMap(({ text }) =>
    [...text.matchAll(/['"](--lb-[\w-]+)['"]\s*:/g)].map((m) => m[1]),
  ),
]);

for (const { relative, text } of sources) {
  const isTokenFile = relative === tokenFile;
  let block = '';
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.includes('{')) block = '';
    block += `${line}\n`;
    if (/^\s*@media\b/.test(line)) {
      const widths = [...line.matchAll(/\((min|max)-width:\s*(\d+)px\)/g)];
      const offList = widths.some(([, kind, px]) => !breakpoints[kind].includes(Number(px)));
      // 블록 첫 줄의 style-exception 주석으로만 예외를 둠.
      if (offList && !(lines[index + 1] ?? '').includes(exceptionMarker))
        violations.push(
          `${relative}:${index + 1} — ${line.trim()} 대신 표준 분기점(max-width 600·900·1200·1400px, min-width는 +1px)을 써야 함. 불가피하면 블록 첫 줄에 style-exception: 이유를 남김.`,
        );
      return;
    }
    const declaration = line.match(/^\s*(--[\w-]+|[a-z-]+)\s*:\s*(.+?);?\s*$/);
    if (!declaration) return;
    const [, property, value] = declaration;
    const report = (expected) =>
      violations.push(
        `${relative}:${index + 1} — ${property}: ${value} 대신 ${expected}를 사용해야 함.`,
      );
    for (const [, name] of value.matchAll(/var\((--lb-[\w-]+)/g)) {
      if (!defined.has(name)) report(`정의된 변수(${name}는 어디에도 정의되지 않음)`);
    }
    if (isTokenFile || block.includes(exceptionMarker)) return;
    if (rawColor.test(value)) return report('tokens.css의 색 토큰');
    if (
      property === 'box-shadow' &&
      !/^(?:none|var\(--lb-shadow-(?:card|overlay)\))$/.test(value) &&
      !value.includes('var(--')
    ) {
      return report('var(--lb-shadow-*)');
    }
    if (/radius$/.test(property) && !radiusValue.test(value)) return report('var(--lb-radius-*)');
    if (property === 'z-index' && !/^(?:auto|0|var\(--lb-z-[a-z-]+\))$/.test(value))
      return report('var(--lb-z-*)');
    if (
      /^(?:padding|margin|gap|row-gap|column-gap|scroll-margin)/.test(property) &&
      /(?<![\w-])\d*\.?\d+(?:px|rem|em)\b/.test(value)
    ) {
      return report('var(--lb-space-*)');
    }
  });
}

// 화면·기능 CSS는 공통 컴포넌트의 배치(margin·flex·grid·width·position 등)만 정하고 모양은 바꾸지 않음.
// 모양이 달라야 하면 컴포넌트 prop(size·variant)이나 공통 변형 클래스를 씀. 규칙 원문은 frontend/AGENTS.md 공통 UI임.
const sharedComponent =
  /\.lb-(?:button[\w-]*|field[\w-]*|select[\w-]*|card|badge[\w-]*|icon-button|tabs[\w-]*|modal[\w-]*|table[\w-]*|simple-table[\w-]*|pagination[\w-]*|help-text[\w-]*|inline-message[\w-]*)(?![\w-])/;
const appearanceProperty =
  /^(?:height|min-height|padding(?:-[a-z-]+)?|color|background(?:-[a-z-]+)?|border(?:-[a-z-]+)?|outline(?:-[a-z-]+)?|font(?:-[a-z-]+)?|line-height|letter-spacing|box-shadow|gap|row-gap|column-gap|white-space|text-align|text-decoration|text-transform)$/;
// 기존 모바일 보존 2건과 도움말 배치 1건만 정확한 선언으로 유지함. 주석만으로 새 예외를 허용하지 않음.
const preservedLayoutDeclarations = new Set([
  'pages/auth/signup.css|.signup-header > .lb-button|font-size: var(--lb-font-size-caption)',
  'pages/auth/signup.css|.signup-header > .lb-button|padding-inline: var(--lb-space-1-5)',
  'pages/settings/permissions.css|.permission-settings > .lb-help-text|min-height: var(--lb-control-height)',
]);

/** 주석을 뺀 선택자와 선언(줄 번호 포함)을 규칙 블록 단위로 돌려줌. @media 등 중첩 블록 안도 읽음. */
function cssRulesOf(text) {
  const rules = [];
  const stack = [];
  let buffer = '';
  let line = 1;
  let bufferLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const comment = text.slice(i, end + 2);
      if (stack.length) stack[stack.length - 1].body += comment;
      line += comment.split('\n').length - 1;
      i = end + 1;
      continue;
    }
    if (char === '\n') line += 1;
    if (char === '{') {
      stack.push({ selector: buffer.trim(), body: '', declarations: [] });
      buffer = '';
      bufferLine = line;
    } else if (char === '}') {
      const rule = stack.pop();
      if (rule && buffer.trim()) rule.declarations.push({ text: buffer.trim(), line: bufferLine });
      if (rule && !rule.selector.startsWith('@')) rules.push(rule);
      buffer = '';
      bufferLine = line;
    } else if (char === ';') {
      if (stack.length) {
        stack[stack.length - 1].declarations.push({ text: buffer.trim(), line: bufferLine });
        stack[stack.length - 1].body += `${buffer};`;
      }
      buffer = '';
      bufferLine = line;
    } else {
      if (!buffer.trim() && !/\s/.test(char)) bufferLine = line;
      buffer += char;
    }
  }
  return rules;
}

for (const { relative, text } of sources) {
  if (relative.startsWith('design-system/')) continue;
  for (const rule of cssRulesOf(text)) {
    // :not()·:has() 안의 공통 클래스는 대상이 아니라 조건이므로 제외함.
    const target = rule.selector.replace(/:(?:not|has)\([^)]*\)/g, '');
    if (!sharedComponent.test(target)) continue;
    for (const declaration of rule.declarations) {
      const property = declaration.text.split(':')[0].trim();
      const preserved = preservedLayoutDeclarations.has(
        `${relative}|${rule.selector}|${declaration.text}`,
      );
      if (appearanceProperty.test(property) && !preserved)
        violations.push(
          `${relative}:${declaration.line} — ${rule.selector.replace(/\s+/g, ' ')} { ${property} } 화면 CSS는 공통 컴포넌트의 배치(margin·flex·grid·width·position)만 정함. design-system의 prop·공통 변형으로 옮겨야 하며 style-exception 주석으로 우회할 수 없음.`,
        );
    }
  }
}

// 컨트롤 높이는 base.css의 사다리(--lb-control-height-xs·-sm·기본·-lg)만 씀.
// 공통 컨트롤 클래스가 든 선택자와 design-system/의 input·button·textarea 요소 선택자만 검사함(체크박스·라디오 제외).
// 메뉴 행·표 행·썸네일 같은 비컨트롤 높이는 대상이 아님.
const controlClass =
  /\.lb-(?:button[\w-]*|field|field--inline-label|select-trigger|icon-button|search-input|file-picker)(?![\w-])/;
const controlElement =
  /(?:^|[\s>+~])(?:input|button|textarea)(?![\w-])(?!\[type=['"](?:checkbox|radio)['"]\])/;
for (const { relative, text } of sources) {
  for (const rule of cssRulesOf(text)) {
    const target = rule.selector.replace(/:(?:not|has)\([^)]*\)/g, '');
    const isControl =
      controlClass.test(target) ||
      (relative.startsWith('design-system/') && controlElement.test(target));
    if (!isControl || rule.body.includes(exceptionMarker)) continue;
    for (const declaration of rule.declarations) {
      const [property, value = ''] = declaration.text.split(':').map((part) => part.trim());
      if (/^(?:min-)?height$/.test(property) && /\d+px\b/.test(value) && !value.includes('var(--'))
        violations.push(
          `${relative}:${declaration.line} — ${rule.selector.replace(/\s+/g, ' ')} { ${property}: ${value} } 컨트롤 높이는 var(--lb-control-height-xs|-sm|기본|-lg)를 써야 함. 불가피하면 규칙 블록에 style-exception: 이유를 남김.`,
        );
    }
  }
}

if (violations.length) {
  console.error(violations.join('\n'));
  process.exitCode = 1;
} else
  console.log(
    '스타일 토큰 검사 통과: 색·간격·그림자·모서리·z-index가 tokens.css 토큰만 쓰고, 정의되지 않은 변수 참조·비표준 분기점·컨트롤 높이 px·화면 CSS의 공통 컴포넌트 모양 덮어쓰기가 없음.',
  );
